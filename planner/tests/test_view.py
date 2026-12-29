import json
import re

import pytest
from fastapi.testclient import TestClient

from planner import app as web
from planner.rules import DAY, NIGHT, OFF


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    with TestClient(web.app) as c:
        yield c


class Head:
    """The head nurse: has the link that can change everything."""

    def __init__(self, client):
        self.client = client
        self.id = client.post("/api/departments").json()["id"]
        self.version = 1

    def edit(self, **change):
        r = self.client.post(
            f"/api/departments/{self.id}/edit", json={"version": self.version, "change": change}
        )
        assert r.status_code == 200, r.text
        self.version = r.json()["version"]

    def key(self, fresh=False):
        return self.client.post(f"/api/departments/{self.id}/view", json={"fresh": fresh}).json()["key"]


def test_the_staff_see_only_what_is_published(client):
    head = Head(client)
    url = f"/api/views/{head.key()}"
    early = client.get(url)
    assert early.status_code == 422 and "не опубликовала" in early.json()["error"]
    head.edit(kind="shift", person="n9", day=3, shift=DAY)
    head.edit(kind="publish")
    head.edit(kind="shift", person="n9", day=3, shift=NIGHT)  # a draft
    seen = client.get(url).json()
    assert seen["doc"]["roster"]["n9"][3] == DAY
    assert next(p for p in seen["review"]["people"] if p["id"] == "n9")["hours"] == 12
    head.edit(kind="publish")
    assert client.get(url).json()["doc"]["roster"]["n9"][3] == NIGHT
    assert client.get(f"{url}/people/n9.ics").text.count("BEGIN:VEVENT") == 1
    assert client.get(f"{url}/people/x.ics").status_code == 404


def test_the_key_gives_no_right_to_edit_and_no_secrets(client):
    head = Head(client)
    head.edit(kind="absence", person="n9", day=2, to=6, why="ill")
    head.edit(kind="wish", person="n10", day=5, want=OFF)
    head.edit(kind="shift", person="n10", day=5, shift=DAY)
    head.edit(kind="publish")
    key = head.key()
    seen = client.get(f"/api/views/{key}")
    assert head.id not in seen.text and not re.search(r"\bill\b|vacation|shown", seen.text)
    doc, people = seen.json()["doc"], seen.json()["review"]["people"]
    assert doc["wishes"] == doc["absences"] == doc["pins"] == []
    assert not any(p["wishes"] or p["granted"] or p["changed"] for p in people)
    change = {"version": 5, "change": {"kind": "clear"}}
    assert client.post(f"/api/departments/{key}/edit", json=change).status_code == 404
    assert client.post(f"/api/departments/{key}/view", json={"fresh": True}).status_code == 404
    for path in ("", "/plan", "/swaps?person=n9&day=1"):
        assert client.get(f"/api/departments/{key}{path}").status_code == 404
    assert client.post(f"/api/views/{key}/edit", json=change).status_code in (404, 405)
    assert client.get(f"/api/views/{head.id}").status_code == 404


def test_a_new_key_closes_the_old_one(client):
    head = Head(client)
    head.edit(kind="publish")
    old = head.key()
    assert head.key() == old
    new = head.key(fresh=True)
    assert new != old and head.key() == new
    assert client.get(f"/api/views/{old}").status_code == 404
    assert client.get(f"/api/views/{new}").status_code == 200


def test_a_draft_of_the_next_month_does_not_hide_this_one(client):
    head = Head(client)
    head.edit(kind="shift", person="n9", day=3, shift=DAY)
    head.edit(kind="publish")
    url = f"/api/views/{head.key()}"
    this = client.get(url).json()
    head.edit(kind="next")
    assert client.get(url).json() == this
    head.edit(kind="publish")
    after = client.get(url).json()
    assert after["doc"]["first"] > this["doc"]["first"] and after["doc"]["before"]
    head.edit(kind="undo")  # published by mistake
    assert client.get(url).json() == this


def test_an_old_department_without_a_snapshot(client):
    head = Head(client)
    head.edit(kind="shift", person="n9", day=3, shift=DAY)
    head.edit(kind="publish")
    db = web.app.state.store.db
    (text,) = db.execute("SELECT doc FROM versions ORDER BY version DESC LIMIT 1").fetchone()
    doc = json.loads(text)
    del doc["shown"]
    db.execute("UPDATE versions SET doc = ? WHERE version = ?", (json.dumps(doc), head.version))
    db.commit()
    assert client.get(f"/api/views/{head.key()}").json()["doc"]["roster"]["n9"][3] == DAY
