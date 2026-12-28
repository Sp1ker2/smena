import random
from datetime import date, timedelta

import pytest

from planner.rules import (
    DAY,
    NIGHT,
    OFF,
    days_of,
    first_state,
    machine,
    new_week,
    norm,
    problems,
    step,
    weekends,
)


def allowed(row: list[int], first: date, before: list[int] | None = None) -> bool:
    s = first_state(first, before)
    for d, shift in enumerate(row):
        s = step(s, shift)
        if s is not None and (first.weekday() + d) % 7 == 6:
            s = new_week(s)
        if s is None:
            return False
    return True


@pytest.mark.parametrize("month", [1, 2, 3, 6, 9, 12])
def test_machine_and_words_agree(month):
    first = date(2027, month, 1)
    r = random.Random(month)
    good = 0
    for _ in range(12_000):
        row = r.choices([OFF, DAY, NIGHT], [5, 2, 2], k=days_of(first))
        good += allowed(row, first)
        assert allowed(row, first) == (not problems(row, first)), (row, problems(row, first))
    assert good > 300


@pytest.mark.parametrize("month", [2, 3, 5, 6, 7, 8, 9, 10])  # begin on every day of the week
def test_the_previous_month_is_remembered(month):
    first = date(2027, month, 1)
    r = random.Random(month)
    good = seen = 0
    while seen < 3000:
        before = r.choices([OFF, DAY, NIGHT], [5, 2, 2], k=14)
        if not allowed(before, first - timedelta(days=14)):
            continue
        seen += 1
        # Mostly rest after the first days: we look at the border.
        row = r.choices([OFF, DAY, NIGHT], [3, 2, 2], k=8) + [OFF] * (days_of(first) - 8)
        good += allowed(row, first, before)
        assert allowed(row, first, before) == (not problems(row, first, before)), (before, row)
    assert good > 200


def test_the_border_of_months():
    first = date(2027, 3, 1)
    rest = [OFF] * 30
    calm = [OFF] * 13
    assert problems([DAY, *rest], first, [*calm, NIGHT])[0].day == 0
    assert not problems([DAY, *rest], first)  # nothing is known: nothing to say
    assert problems([DAY, DAY, *rest[1:]], first, [*calm[3:], DAY, DAY, DAY, OFF][-14:]) == []
    assert problems([DAY, DAY, *rest[1:]], first, [*calm[2:], DAY, DAY, DAY])[0].day == 1
    # What was broken before is not our problem, but the person must rest now.
    assert not problems([OFF, *rest], first, [DAY] * 14)
    assert problems([DAY, *rest], first, [DAY] * 14) and not allowed([DAY, *rest], first, [DAY] * 14)


def test_everybody_can_start_a_month():
    """Whatever a person did before, there is a way to go on."""
    states = machine()[0]
    r = random.Random(5)
    for _ in range(3000):
        first = date(2027, r.randint(1, 12), 1)
        before = r.choices([OFF, DAY, NIGHT], [1, 2, 2], k=14)
        assert allowed([OFF] * days_of(first), first, before)
        assert not problems([OFF] * days_of(first), first, before)
        assert first_state(first, before) in states


def test_words():
    first = date(2027, 3, 1)  # Monday
    rest = [OFF] * 24
    assert [p.text for p in problems([NIGHT, DAY, OFF, OFF, OFF, OFF, OFF] + rest, first)] == [
        "дневная смена сразу после ночной"
    ]
    assert problems([DAY] * 5 + [OFF, OFF] + rest, first)[0].day == 4
    # Never two days off in a row, but 48 hours between Thursday and Saturday.
    assert not problems([DAY, OFF, DAY, DAY, OFF, NIGHT, OFF] + rest, first)
    assert problems([DAY, OFF, DAY, OFF, DAY, OFF, DAY] + rest, first)[0].text.startswith("за неделю")


def test_numbers():
    assert norm(date(2027, 3, 1)) == 15 and days_of(date(2028, 2, 1)) == 29
    row = [OFF] * 31
    row[5] = row[6] = row[13] = DAY  # Saturday and Sunday are one weekend
    assert weekends(row, date(2027, 3, 1)) == 2
    assert len(machine()[0]) < 40
