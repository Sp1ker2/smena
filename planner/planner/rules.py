"""Rules of work and rest.

They are written twice, on purpose. `step` is a machine that reads a roster day
by day: the solver walks over its states, so it cannot even build a bad roster.
`problems` looks at a ready roster from outside and explains in words. A test
compares the two on random rosters.
"""

from dataclasses import dataclass, replace
from datetime import date, timedelta
from functools import cache

OFF, DAY, NIGHT = 0, 1, 2
HOURS = 12  # day 8:00–20:00, night 20:00–8:00
MAX_RUN = 4  # working days in a row
MAX_NIGHTS_RUN = 2
MAX_NIGHTS = 9
MAX_WEEKENDS = 5
LONG_REST = 42  # hours without work, once a week
MEMORY = 14  # days of the previous month that still matter: its last week and what was before it


@dataclass(frozen=True)
class State:
    last: int = OFF
    run: int = 0  # working days in a row
    nights: int = 0  # nights in a row
    off: int = 2  # days off in a row, 2 means two or more
    after: int = OFF  # what was before the days off
    rested: bool = False  # the long rest of this week has been


def step(s: State, shift: int) -> State | None:
    """The next state, or None if the rules do not allow this shift."""
    if shift == OFF:
        if s.last != OFF:
            return State(OFF, 0, 0, 1, s.last, s.rested)
        return State(OFF, 0, 0, 2, OFF, True)
    if s.last == OFF:
        # Day, day off, night: 48 hours between the shifts.
        rested = s.rested or (s.off == 1 and s.after == DAY and shift == NIGHT)
        return State(shift, 1, int(shift == NIGHT), 0, OFF, rested)
    if s.run == MAX_RUN or (s.last == NIGHT and shift == DAY):
        return None
    if shift == NIGHT and s.nights == MAX_NIGHTS_RUN:
        return None
    return State(shift, s.run + 1, s.nights + 1 if shift == NIGHT else 0, 0, OFF, s.rested)


def new_week(s: State) -> State | None:
    """Between Sunday and Monday."""
    return State(s.last, s.run, s.nights, s.off, s.after, False) if s.rested else None


def first_state(first: date, before: list[int] | None = None) -> State:
    """How a person comes to the first day; `before` is the end of the previous month."""
    if not before:
        # Nothing is known. A week that is mostly in the previous month was checked there.
        return State(rested=first.weekday() > 2)
    s = _tired(first, before)
    return replace(s, rested=True) if too_late(first, s) else s


def _tired(first: date, before: list[int]) -> State:
    s = State()
    for d, shift in enumerate(before, -len(before)):
        # That roster may have been broken by hand. Then the person is as tired as can be.
        s = step(s, shift) or State(shift, MAX_RUN, MAX_NIGHTS_RUN * (shift == NIGHT), 0, OFF, s.rested)
        if (first.weekday() + d) % 7 == 6:
            s = replace(s, rested=False)
    return s


def too_late(first: date, s: State) -> bool:
    """No days off can save the week that the previous month has begun: it is not our mistake."""
    left = (7 - first.weekday()) % 7
    if not left:
        return False
    states = {s}
    for _ in range(left):
        states = {n for x in states for shift in (OFF, DAY, NIGHT) if (n := step(x, shift))}
    return not any(x.rested for x in states)


@cache
def machine() -> tuple[list[State], dict[tuple[int, int], int], dict[int, int]]:
    """All the states with numbers, the moves between them, and the moves to a new week."""
    states = [State(rested=False), State(rested=True)]
    number = {s: i for i, s in enumerate(states)}
    moves: dict[tuple[int, int], int] = {}
    weeks: dict[int, int] = {}

    def add(s: State) -> int:
        if s not in number:
            number[s] = len(states)
            states.append(s)
        return number[s]

    i = 0
    while i < len(states):
        for shift in (OFF, DAY, NIGHT):
            if (n := step(states[i], shift)) is not None:
                moves[i, shift] = add(n)
        if (n := new_week(states[i])) is not None:
            weeks[i] = add(n)
        i += 1
    return states, moves, weeks


@dataclass(frozen=True)
class Problem:
    day: int
    text: str


def problems(month: list[int], first: date, before: list[int] | None = None) -> list[Problem]:
    """What is wrong with the shifts of one person. Days of the previous month have numbers below zero."""
    before = before or []
    past = len(before)
    row = [*before, *month]
    out = []
    hour = [(24 * d + (8 if s == DAY else 20), d) for d, s in enumerate(row) if s != OFF]
    run = nights = 0
    for d, s in enumerate(row):
        run = run + 1 if s != OFF else 0
        nights = nights + 1 if s == NIGHT else 0
        if s == DAY and d and row[d - 1] == NIGHT:
            out.append(Problem(d, "денна зміна одразу після нічної"))
        if run > MAX_RUN:
            out.append(Problem(d, f"робочих днів поспіль: {run}, можна {MAX_RUN}"))
        if nights > MAX_NIGHTS_RUN:
            out.append(Problem(d, f"ночей поспіль: {nights}, можна {MAX_NIGHTS_RUN}"))
    # Rests between the shifts, in hours from the beginning of the month.
    rests = [(-1000, hour[0][0] if hour else 24 * len(row) + 1000)]
    rests += [(a + HOURS, b) for (a, _), (b, _) in zip(hour, hour[1:], strict=False)]
    if hour:
        rests.append((hour[-1][0] + HOURS, 24 * len(row) + 1000))
    # A rest counts from the day when it gets long, and for every whole day off after it.
    long = []
    for a, b in rests:
        if b - a >= LONG_REST:
            since = (a + LONG_REST - 3) // 24
            long.append((since, max(since, b // 24 - 1)))
    for monday in range(past - first.weekday(), len(row), 7):
        if monday + 7 > len(row):
            continue
        if monday < past and (too_late(first, _tired(first, before)) if before else first.weekday() > 2):
            continue
        if not any(a < monday + 7 and b >= max(0, monday) for a, b in long):
            out.append(Problem(monday + 6, f"за тиждень немає {LONG_REST} годин відпочинку поспіль"))
    return [Problem(p.day - past, p.text) for p in out if p.day >= past]


def month_after(first: date) -> date:
    return (first.replace(day=28) + timedelta(days=4)).replace(day=1)


def days_of(first: date) -> int:
    return (month_after(first) - first).days


def weekend(first: date, day: int) -> bool:
    return (first + timedelta(days=day)).weekday() >= 5


def norm(first: date) -> int:
    """Shifts in a month for a full-time person: 8 hours for every working day."""
    days = sum(not weekend(first, d) for d in range(days_of(first)))
    return round(days * 8 / HOURS)


def weekends(row: list[int], first: date) -> int:
    """In how many weekends a person works."""
    found = {
        (first + timedelta(days=d)).isocalendar()[:2] for d, s in enumerate(row) if s and weekend(first, d)
    }
    return len(found)
