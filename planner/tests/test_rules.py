import random
from datetime import date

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


def allowed(row: list[int], first: date) -> bool:
    s = first_state(first)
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
