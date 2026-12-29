from datetime import date

import numpy as np
import pytest

from planner import desk
from planner.goals import BIG, Person, targets
from planner.hospital import department
from planner.rules import DAY, NIGHT, OFF, days_of, problems
from planner.solve import Group, Impossible, Months, solve

MARCH = date(2027, 3, 1)


def random_people(r: np.random.Generator) -> list[Person]:
    people = []
    for i in range(3):
        cost = np.round(r.uniform(-20, 20, (31, 3)), 1)
        cost[r.random((31, 3)) < 0.1] = BIG
        cost[:, OFF] = 0
        people.append(Person(str(i), "g", cost=cost))
    return people


def test_the_cheapest_month_follows_the_rules_and_costs_what_it_says():
    r = np.random.default_rng(3)
    for _ in range(6):
        people = random_people(r)
        need = np.array([[0, 1, 1]] * 31)
        months = Months(MARCH, people, targets(people, need, MARCH))
        costs, found = months.best(np.array([p.cost for p in people]))
        for p, month in enumerate(found):
            assert not problems(list(month), MARCH)
            assert months.cost(p, month) == pytest.approx(costs[p], abs=0.05)
            # No small change makes it better.
            for d in range(31):
                for shift in (OFF, DAY, NIGHT):
                    other = month.copy()
                    other[d] = shift
                    if not problems(list(other), MARCH) and (other == NIGHT).sum() < 10:
                        assert months.cost(p, other) >= costs[p] - 0.05


@pytest.fixture(scope="module")
def ready():
    doc = department(MARCH)
    news = list(solve(desk.task(doc), 8))
    doc["roster"] = news[-1].roster
    return doc, news


def test_a_good_roster(ready):
    doc, news = ready
    review = desk.review(doc)
    assert review["broken"] == []
    for rows in review["cover"].values():
        for day in rows:
            for x in day:
                assert x["have"] >= x["need"] and x["senior"]
    last = news[-1]
    assert last.stage == "done" and last.bound <= last.cost + 0.01
    assert last.cost < 250  # one missing person costs 100
    assert sum(p["granted"] for p in review["people"]) >= 0.8 * sum(p["wishes"] for p in review["people"])


def test_the_cost_is_counted_honestly(ready):
    doc, news = ready
    task = desk.task(doc)
    total = 0
    for name in task.need:
        g = Group(task, name)
        total += g.value({i: np.array(doc["roster"][p.id], np.int8) for i, p in enumerate(g.people)})
    assert total == pytest.approx(news[-1].cost, abs=0.5)


def test_illness_changes_little(ready):
    doc, _ = ready
    doc = desk.edit(doc, {"kind": "publish"})
    doc = desk.edit(doc, {"kind": "absence", "person": "n11", "day": 9, "to": 20, "why": "ill"})
    pinned = desk.edit(doc, {"kind": "shift", "person": "n13", "day": 0, "shift": doc["roster"]["n13"][0]})
    new = {**pinned, "roster": list(solve(desk.task(pinned, repair=True), 30))[-1].roster}
    review = desk.review(new)
    assert review["broken"] == [] and new["roster"]["n13"][0] == doc["roster"]["n13"][0]
    assert all(x["have"] >= x["need"] for day in review["cover"]["nurses"] for x in day)
    others = sum(len(p["changed"]) for p in review["people"] if p["id"] != "n11")
    assert others <= 16  # of 700 cells


@pytest.mark.parametrize(("person", "day", "to"), [("n9", 3, 12), ("d4", 10, 25)])
def test_after_an_illness_nothing_better_is_possible(ready, person, day, to):
    doc = desk.edit(ready[0], {"kind": "publish"})
    doc = desk.edit(doc, {"kind": "absence", "person": person, "day": day, "to": to, "why": "ill"})
    # It stops when the best is found, so there is much time only for a slow computer.
    last = list(solve(desk.task(doc, repair=True), 30))[-1]
    assert last.bound <= last.cost + 0.01 and last.cost - last.bound <= 0.02 * last.cost
    assert desk.review({**doc, "roster": last.roster})["broken"] == []


def test_impossible_pins_are_named():
    doc = department(MARCH)
    for d in range(6):
        doc = desk.edit(doc, {"kind": "shift", "person": "n10", "day": d, "shift": DAY})
    with pytest.raises(Impossible, match="n10"):
        list(solve(desk.task(doc), 5))


def test_the_next_month_goes_on_from_the_last_one(ready):
    doc, _ = ready
    new = desk.edit(doc, {"kind": "next"})
    assert new["first"] == "2027-04-01" and len(new["roster"]["d1"]) == 30
    assert new["before"]["n9"] == doc["roster"]["n9"][-14:]
    assert new["need"]["nurses"][2] == [3, 2] and new["need"]["nurses"][0] == [4, 2]  # Saturday, Thursday
    new["roster"] = list(solve(desk.task(new), 8))[-1].roster
    assert desk.review(new)["broken"] == []
    late = [p for p, row in doc["roster"].items() if row[-1] == NIGHT]
    assert late and all(new["roster"][p][0] != DAY for p in late)
    # The same is known to those who look for a substitute.
    empty = desk.edit(new, {"kind": "clear"})
    nurse = next(p for p in late if p.startswith("n"))
    why = {x["person"]: x["why"] for x in desk.substitutes(empty, "nurses", 0, DAY)}
    assert why[nurse] == "дневная смена сразу после ночной"


def test_there_is_nothing_to_go_on_from():
    with pytest.raises(desk.Refused, match="Сначала"):
        desk.edit(department(MARCH), {"kind": "next"})


def test_february_has_its_own_length():
    assert days_of(date(2027, 2, 1)) == 28 and len(department(date(2027, 2, 1))["roster"]["d1"]) == 28
