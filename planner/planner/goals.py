"""What we want from a roster: who there is, what is needed, and how much every trouble costs.

It has no scipy: checks and edits do not need it, only the calculation does.
"""

from dataclasses import dataclass, field
from datetime import date

import numpy as np

from .rules import MAX_WEEKENDS, NIGHT, days_of, norm, weekend

# What is bad, and how much.
MISSING = 100.0  # a person missing in a shift
NO_SENIOR = 60.0  # a shift without a senior
EXTRA = 1.5  # an extra person
WISH = 8.0  # a wish that is not fulfilled
CHANGED = 6.0  # a change in a roster that people already know
HOURS_OFF = 9.0  # a shift more or less than the norm
NIGHTS_OFF = 1.2  # (nights - fair share) squared
WEEKENDS_OFF = 1.6
LONELY = 1.0  # a single working day or a single day off
BIG = 1e6


@dataclass
class Person:
    id: str
    group: str  # people of one group replace each other
    senior: bool = False
    share: float = 1.0  # part of the full time
    # (days, 3): what each shift costs for this person, BIG when it is impossible
    cost: np.ndarray = field(default_factory=lambda: np.zeros((31, 3)))
    before: list[int] = field(default_factory=list)  # shifts at the end of the previous month


@dataclass
class Task:
    first: date
    people: list[Person]
    need: dict[str, np.ndarray]  # group → (days, 3) people needed
    seniors: dict[str, int]  # group → seniors in every shift


def targets(people: list[Person], need: np.ndarray, first: date) -> list[tuple[float, float, float]]:
    """A fair number of shifts, nights and weekends for everybody."""
    days = days_of(first)
    shares = np.array([p.share for p in people])
    free = np.array([np.mean(p.cost[:days, 1:].min(axis=1) < BIG) for p in people])
    # Days of vacation and illness make the norm smaller, like the law says.
    part = shares * free
    total = max(part.sum(), 1e-9)
    nights = need[:days, NIGHT].sum() * part / total
    week = np.array([need[d, 1:].sum() for d in range(days) if weekend(first, d)]).sum() / 1.7 * part / total
    return [
        (round(norm(first) * p), n, min(w, MAX_WEEKENDS)) for p, n, w in zip(part, nights, week, strict=True)
    ]
