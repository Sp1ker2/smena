import random
from datetime import date

import pytest

from planner import desk
from planner.hospital import department
from planner.rules import DAY, NIGHT, OFF


def put(doc, *shifts):
    for person, day, shift in shifts:
        doc = desk.edit(doc, {"kind": "shift", "person": person, "day": day, "shift": shift})
    return {**doc, "pins": []}


def swap(doc, person, day, other, to):
    return desk.edit(doc, {"kind": "swap", "person": person, "day": day, "other": other, "to": to})


@pytest.fixture
def empty():
    return {**department(date(2027, 3, 1)), "absences": [], "wishes": [], "seniors": {}}


def test_two_people_exchange_and_the_calculation_keeps_it(empty):
    doc = swap(put(empty, ("n9", 3, DAY), ("n10", 9, NIGHT)), "n9", 3, "n10", 9)
    a, b = doc["roster"]["n9"], doc["roster"]["n10"]
    assert (a[3], a[9], b[3], b[9]) == (OFF, NIGHT, DAY, OFF)
    assert sorted(doc["pins"]) == [["n10", 3], ["n10", 9], ["n9", 3], ["n9", 9]]


def test_day_for_night_of_the_same_date(empty):
    doc = swap(put(empty, ("n9", 3, DAY), ("n10", 3, NIGHT)), "n9", 3, "n10", 3)
    assert doc["roster"]["n9"][3] == NIGHT and doc["roster"]["n10"][3] == DAY
    assert sorted(doc["pins"]) == [["n10", 3], ["n9", 3]]


def test_what_is_refused(empty):
    doc = put(empty, ("n9", 3, DAY), ("n9", 8, NIGHT), ("n10", 9, DAY), ("n11", 3, DAY), ("d1", 9, DAY))
    for other, to, why in [
        ("n10", 9, "одразу після нічної"),
        ("n10", 12, "вже немає"),
        ("n11", 3, "одна й та сама"),
        ("d1", 9, "зі своєї групи"),
        ("n9", 8, "зі своєї групи"),
        ("хто", 9, "працівника немає"),
        ("n10", 99, "дня в цьому місяці"),
    ]:
        with pytest.raises(desk.Refused, match=why):
            swap(doc, "n9", 3, other, to)
    busy = put(empty, ("n9", 3, DAY), ("n10", 3, NIGHT), ("n10", 9, DAY))
    with pytest.raises(desk.Refused, match="вже працює"):
        swap(busy, "n9", 3, "n10", 9)
    ill = {"kind": "absence", "person": "n10", "day": 2, "to": 4, "why": "ill"}
    with pytest.raises(desk.Refused, match="відсутній"):
        swap(desk.edit(put(empty, ("n9", 3, DAY), ("n10", 9, DAY)), ill), "n9", 3, "n10", 9)


def test_a_shift_does_not_lose_its_only_senior(empty):
    nurses = [p for p in empty["people"] if p["group"] == "nurses"]
    senior = next(p["id"] for p in nurses if p["senior"])
    junior = next(p["id"] for p in nurses if not p["senior"])
    doc = put({**empty, "seniors": {"nurses": 1}}, (senior, 3, DAY), (junior, 9, DAY))
    with pytest.raises(desk.Refused, match="без старшої"):
        swap(doc, senior, 3, junior, 9)


def test_a_wish_goes_first(empty):
    doc = put(empty, ("n9", 3, DAY), ("n10", 4, DAY), ("n11", 20, DAY))
    assert desk.swaps(doc, "n9", 3)[0]["person"] == "n10"
    doc = desk.edit(doc, {"kind": "wish", "person": "n11", "day": 20, "want": OFF})
    best = desk.swaps(doc, "n9", 3)[0]
    assert best["person"] == "n11" and best["notes"] == ["виконається прохання"]
    assert desk.swaps(doc, "n9", 5) == []  # a day off cannot be given


def test_every_advice_can_be_done_and_makes_nothing_worse():
    r = random.Random(4)
    doc = department(date(2027, 3, 1))
    away = desk._away(doc)
    doc["roster"] = {
        who: [
            OFF if (who, d) in away else s
            for d, s in enumerate(r.choices([OFF, DAY, NIGHT], [6, 2, 2], k=31))
        ]
        for who in doc["roster"]
    }
    old = desk.review(doc)
    seen = 0
    for person, row in doc["roster"].items():
        for day in range(0, 31, 4):
            for x in desk.swaps(doc, person, day):
                seen += 1
                new = desk.review(swap(doc, person, day, x["person"], x["day"]))
                assert row[day] != OFF
                assert [p["hours"] for p in new["people"]] == [p["hours"] for p in old["people"]]
                assert all(b in old["broken"] for b in new["broken"])
                for group, days in new["cover"].items():
                    for d, pair in enumerate(days):
                        for s, c in enumerate(pair):
                            was = old["cover"][group][d][s]
                            assert c["have"] == was["have"] and c["senior"] >= was["senior"]
    assert seen > 50
