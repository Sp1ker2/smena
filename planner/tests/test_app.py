import json

import pytest
from fastapi.testclient import TestClient

from planner import app as web
from planner import desk
from planner.hospital import department
from planner.rules import DAY, NIGHT, OFF


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(web, "SECONDS", 3)
    with TestClient(web.app) as c:
        yield c


def test_edit_undo_and_conflict(client):
    d = client.post("/api/departments").json()
    url = f"/api/departments/{d['id']}"

    def edit(version, **change):
        return client.post(f"{url}/edit", json={"version": version, "change": change})

    new = edit(1, kind="shift", person="n9", day=3, shift=NIGHT).json()
    assert new["doc"]["roster"]["n9"][3] == NIGHT and new["doc"]["pins"] == [["n9", 3]] and new["undo"]
    assert edit(1, kind="shift", person="n9", day=4, shift=DAY).status_code == 409
    new = edit(2, kind="shift", person="n9", day=4, shift=DAY).json()
    assert new["review"]["broken"] == [{"person": "n9", "day": 4, "text": "денна зміна одразу після нічної"}]
    back = edit(3, kind="undo").json()
    assert back["version"] == 4 and back["doc"]["roster"]["n9"][4] == OFF
    assert edit(4, kind="shift", person="хто", day=4, shift=DAY).status_code == 422
    assert edit(4, kind="shift", person="n9", day=40, shift=DAY).status_code == 422
    assert edit(4, kind="shift", person="n9", day=4, shift=7).status_code == 422
    assert edit(4, kind="absence", person="n9", day=5, to=2, why="ill").status_code == 422
    assert client.get("/api/departments/нема").status_code == 404


def test_swap_over_http(client):
    d = client.post("/api/departments").json()
    url = f"/api/departments/{d['id']}"
    for version, person, day in ((1, "n9", 3), (2, "n10", 9)):
        change = {"kind": "shift", "person": person, "day": day, "shift": NIGHT}
        client.post(f"{url}/edit", json={"version": version, "change": change})
    advice = client.get(f"{url}/swaps?person=n9&day=3").json()
    assert [(x["person"], x["day"], x["shift"]) for x in advice] == [("n10", 9, NIGHT)]
    change = {"kind": "swap", "person": "n9", "day": 3, "other": "n10", "to": 9}
    assert client.post(f"{url}/edit", json={"version": 3, "change": change}).status_code == 200
    again = client.post(f"{url}/edit", json={"version": 4, "change": change})
    assert again.status_code == 422 and "вже немає" in again.json()["error"]
    assert client.get(f"{url}/swaps?person=x&day=3").status_code == 422
    assert client.get(f"{url}/swaps?person=n9&day=31000").status_code == 422


def test_the_plan_is_streamed_and_saved(client):
    d = client.post("/api/departments").json()
    url = f"/api/departments/{d['id']}"
    with client.stream("GET", f"{url}/plan") as r:
        news = [json.loads(x[6:]) for x in r.iter_lines() if x.startswith("data: ")]
    assert news[0]["stage"] == "waiting" and news[-1]["stage"] == "done" and len(news) > 5
    saved = client.get(url).json()
    assert saved["version"] == 2 and saved["doc"]["roster"] == news[-1]["roster"]
    assert saved["review"]["broken"] == [] and saved["doc"]["result"]["bound"] >= 0
    ics = client.get(f"{url}/people/n9.ics")
    assert ics.text.count("BEGIN:VEVENT") == sum(s != OFF for s in saved["doc"]["roster"]["n9"])
    assert client.get(f"{url}/people/x.ics").status_code == 404


def test_substitutes_come_with_reasons():
    doc = department(web.date(2027, 3, 1))
    doc = desk.edit(doc, {"kind": "shift", "person": "n10", "day": 14, "shift": NIGHT})
    doc = desk.edit(doc, {"kind": "shift", "person": "n11", "day": 15, "shift": NIGHT})
    found = {x["person"]: x for x in desk.substitutes(doc, "nurses", 15, DAY)}
    assert found["n10"]["why"] == "денна зміна одразу після нічної"
    assert "іншу зміну" in found["n11"]["why"] and found["n12"]["why"] == "у відпустці"
    assert found["n13"]["ok"] and "d1" not in found
    assert [x["ok"] for x in desk.substitutes(doc, "nurses", 15, DAY)][0] is True


def test_a_missing_senior_is_asked_first_then_those_with_few_hours():
    doc = department(web.date(2027, 3, 1))
    seniors = {p["id"] for p in doc["people"] if p["senior"]}
    free = [x for x in desk.substitutes(doc, "nurses", 15, DAY) if x["ok"]]
    count = sum(x["person"] in seniors for x in free)
    assert count and all(x["person"] in seniors for x in free[:count])

    # With a senior there, only hours and wishes matter.
    doc = desk.edit(doc, {"kind": "shift", "person": "n9", "day": 15, "shift": DAY})
    doc = desk.edit(doc, {"kind": "shift", "person": "n14", "day": 2, "shift": DAY})
    order = [x["person"] for x in desk.substitutes(doc, "nurses", 15, DAY) if x["ok"]]
    assert order.index("n15") < order.index("n14")
