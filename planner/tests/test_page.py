"""The version inside a page must answer like the server."""

import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from planner import app as web
from planner import office
from planner.page import Page
from planner.rules import DAY, NIGHT


@pytest.fixture
def both(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    with TestClient(web.app) as client:
        yield Both(client)


class Both:
    """Asks the server and the page the same. Ids and keys are random, so they get common names."""

    def __init__(self, client):
        self.client, self.page = client, Page()
        self.names = [{}, {}]  # common name → the real one

    def ask(self, path, body=None):
        answers = []
        for n, names in enumerate(self.names):
            real = path
            for common, own in names.items():
                real = real.replace(common, own)
            if n == 0:
                url = f"/api/{real}"
                r = self.client.get(url) if body is None else self.client.post(url, json=body)
                answers.append((200 if r.is_success else r.status_code, r.text))
            else:
                r = self.page.ask(real, None if body is None else json.dumps(body))
                answers.append((r["status"], r["text"]))
        (status, theirs), (own_status, ours) = answers
        assert own_status == status, (path, theirs, ours)
        if status == 200 and path.endswith((".csv", ".ics")):
            assert ours == theirs
            return ours
        theirs, ours = json.loads(theirs), json.loads(ours)
        if isinstance(ours, dict):
            for field, common in (("id", "ID"), ("key", "KEY")):
                if ours.get(field):
                    self.names[0][common], self.names[1][common] = theirs.pop(field), ours.pop(field)
        if status in (200, 409) or status == 422 and "error" in theirs:  # others are not shown to people
            assert ours == theirs, path
        return ours


def test_the_same_answers(both):
    both.ask("departments", {})

    def edit(version, **change):
        return both.ask("departments/ID/edit", {"version": version, "change": change})

    edit(1, kind="shift", person="n9", day=3, shift=NIGHT)
    edit(2, kind="shift", person="n10", day=9, shift=NIGHT)
    assert "изменили" in edit(1, kind="clear")["error"]
    assert both.ask("departments/ID/swaps?person=n9&day=3")
    assert both.ask("departments/ID/substitutes?group=nurses&day=4&shift=1")
    both.ask("departments/ID/swaps?person=x&day=3")
    both.ask("departments/ID/swaps?person=n9&day=x")
    both.ask("departments/ID/substitutes?group=nurses&day=99&shift=1")
    edit(3, kind="swap", person="n9", day=3, other="n10", to=9)
    edit(4, kind="wish", person="n9", day=3, want=DAY)
    edit(5, kind="undo")
    edit(6, kind="absence", person="n9", day=2, to=6, why="ill")
    both.ask("departments/ID/view", {"fresh": False})
    assert "не опубликовала" in both.ask("views/KEY")["error"]
    edit(7, kind="publish")
    assert both.ask("views/KEY")["doc"]["absences"] == []
    for where in ("departments/ID", "views/KEY"):
        assert "Климова" in both.ask(f"{where}/table.csv")
        assert "VEVENT" in both.ask(f"{where}/people/n10.ics")
        both.ask(f"{where}/people/x.ics")
    both.ask("departments/nothing")
    both.ask("views/nothing")


def test_the_page_plans_step_by_step_and_keeps_everything():
    page = Page()
    id = json.loads(page.ask("departments", "{}")["text"])["id"]
    plan = page.plan(id, "new", 2)
    news = []
    while not news or news[-1]["stage"] in ("search", "choose"):
        news.append(json.loads(plan.step()))
    assert news[-1]["stage"] == "done" and plan.finish()
    assert not plan.finish()  # somebody has changed it: this very plan

    other = Page()
    other.load(page.save())
    seen = json.loads(other.ask(f"departments/{id}")["text"])
    assert seen["version"] == 2 and seen["doc"]["roster"] == news[-1]["roster"] and seen["undo"]


def test_impossible_pins_are_named():
    page = Page()
    id = json.loads(page.ask("departments", "{}")["text"])["id"]
    for d in range(6):
        change = {"kind": "shift", "person": "n10", "day": d, "shift": DAY}
        page.ask(f"departments/{id}/edit", json.dumps({"version": d + 1, "change": change}))
    assert json.loads(page.plan(id, "new", 2).step()) == {"stage": "impossible", "person": "n10"}


def test_a_department_shown_before_python_was_ready():
    first = office.create(Page().store, date(2027, 3, 5))
    assert first["doc"]["first"] == "2027-04-01"
    page = Page()
    for _ in range(2):  # the second time it is there already
        page.adopt("mine", 1, json.dumps(first["doc"]))
    seen = json.loads(page.ask("departments/mine")["text"])
    assert seen == {**first, "id": "mine"}
