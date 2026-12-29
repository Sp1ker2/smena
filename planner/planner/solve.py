"""Makes the best roster and proves how good it is.

Column generation. A "column" is a whole month of one person that follows the
rules. There are billions of them, so we never list them:

1. The master problem, a linear program, mixes the known columns to cover the
   needs of the department. It gives a price to every shift: how much one more
   person there is worth.
2. For these prices we look for a better month for every person. That is a
   shortest path over the days, and the states of `rules.machine` are its
   vertices. All the people are counted at the same time with numpy.
3. New months go to the master problem, and so on until nothing gets better.

The prices also give a bound: no roster at all can cost less. In the end whole
months are chosen from the known ones, and we know how far that is from the bound.
"""

import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, linprog, milp
from scipy.sparse import csc_matrix, csr_matrix, hstack, identity

from .rules import (
    DAY,
    MAX_NIGHTS,
    MAX_WEEKENDS,
    NIGHT,
    OFF,
    days_of,
    first_state,
    machine,
    norm,
    weekend,
)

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

KEEP = 0.5  # how much of the best prices stays in the next ones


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


@dataclass
class News:
    """What the solver tells while it works."""

    stage: str
    roster: dict[str, list[int]]
    cost: float
    bound: float
    columns: int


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


class Impossible(Exception):
    """What is fixed by hand for this person breaks the rules."""


class Months:
    """Finds the cheapest month for every person of a group at once."""

    def __init__(self, first: date, people: list[Person], goals: list[tuple[float, float, float]]):
        self.first, self.people, self.days = first, people, days_of(first)
        states, self.moves, self.weeks = machine()
        self.states = len(states)
        self.start = [states.index(first_state(first, p.before)) for p in people]
        self.lonely = np.zeros((self.states, 3), np.float32)
        for i, s in enumerate(states):
            if s.last != OFF and s.run == 1:
                self.lonely[i, OFF] = LONELY
            if s.last == OFF and s.off == 1:
                self.lonely[i, DAY] = self.lonely[i, NIGHT] = LONELY
        self.working = [s.last != OFF for s in states]
        most = int(max(g[0] for g in goals)) + 3
        self.shape = (len(people), most + 1, MAX_NIGHTS + 1, MAX_WEEKENDS + 1)
        n, k, w = np.arange(most + 1), np.arange(MAX_NIGHTS + 1), np.arange(MAX_WEEKENDS + 1)
        self.end = np.empty(self.shape, np.float32)
        self.sundays = {d for d in range(self.days) if (first.weekday() + d) % 7 == 6}
        self.mondays: dict[int, np.ndarray] = {}  # sums after the states changed between the weeks
        # The smallest sums before every day. People go last: numpy likes a long innermost loop.
        self.kept = np.empty((self.days + 1, self.states, *self.shape[1:], len(people)), np.float32)
        self.goals = goals
        for i, (shifts, nights, weekends) in enumerate(goals):
            over = np.abs(n - shifts)
            hours = np.where(over > 2, BIG, HOURS_OFF * over)
            hours = np.where((n < shifts) & (over > 2), HOURS_OFF * over, hours)  # too little is only sad
            self.end[i] = (
                hours[:, None, None]
                + (NIGHTS_OFF * (k - nights) ** 2)[None, :, None]
                + (WEEKENDS_OFF * (w - weekends) ** 2)[None, None, :]
            )

    def best(self, prices: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Prices are (people, days, 3). Returns costs with the prices, and the months."""
        # Going forward we only keep the smallest sums, which numpy does very quickly. Which way led to
        # them is found on the way back, for one state of a day and not for all.
        self.kept.fill(BIG)
        now = self.kept[0]
        now[self.start, 0, 0, 0, np.arange(len(self.people))] = 0
        full, nights, weekends = now.shape[1:4]
        room = np.empty(now.shape[1:], np.float32)
        live = set(self.start)
        for d in range(self.days):
            nxt = self.kept[d + 1]
            cost = prices[:, d].astype(np.float32)
            for (i, shift), to in self.moves.items():
                if i not in live:
                    continue
                n, k, week = self._counts(d, i, shift)
                most = min(d + 1, full - n)  # in d days there cannot be more than d shifts
                old = now[i, :most, : nights - k, : weekends - week]
                new = np.add(
                    old,
                    cost[:, shift] + self.lonely[i, shift],
                    out=room[:most, : nights - k, : weekends - week],
                )
                into = nxt[to, n : n + most, k:, week:]
                np.minimum(into, new, out=into)
            live = {to for (i, _), to in self.moves.items() if i in live}
            if d in self.sundays:
                now = np.full_like(nxt, BIG)
                for i, to in self.weeks.items():
                    np.minimum(now[to], nxt[i], out=now[to])
                self.mondays[d] = now
                live = {self.weeks[i] for i in live if i in self.weeks}
            else:
                now = nxt
        people = len(self.people)
        flat = (now.transpose(4, 0, 1, 2, 3) + self.end[:, None]).reshape(people, -1)
        where, least = flat.argmin(axis=1), flat.min(axis=1)
        months = np.zeros((people, self.days), np.int8)
        for p in np.flatnonzero(least < BIG / 2):  # others have no month at all
            i, *at = (int(x) for x in np.unravel_index(where[p], now.shape[:4]))
            months[p] = self._way(int(p), i, at, prices[p].astype(np.float32))
        return least.astype(float), months

    def _counts(self, d: int, i: int, shift: int) -> tuple[int, int, int]:
        """What this shift adds: shifts, nights, weekends."""
        day = self.first.weekday() + d
        # One weekend is counted once: Sunday after a working Saturday is free.
        week = day % 7 >= 5 and shift != OFF and not (day % 7 == 6 and d and self.working[i])
        return int(shift != OFF), int(shift == NIGHT), int(week)

    def _way(self, p: int, i: int, at: list[int], prices: np.ndarray) -> list[int]:
        """Goes back from the last state by the same sums."""
        month = []
        for d in range(self.days - 1, -1, -1):
            if d in self.sundays:
                sums = {x: self.kept[(d + 1, x, *at, p)] for x, to in self.weeks.items() if to == i}
                i = min(sums, key=sums.__getitem__)
            before = self.kept[d] if d - 1 not in self.sundays else self.mondays[d - 1]
            found = (np.inf, 0, 0, at)
            for (x, shift), to in self.moves.items():
                if to != i:
                    continue
                was = [a - c for a, c in zip(at, self._counts(d, x, shift), strict=True)]
                if min(was) < 0:
                    continue
                total = before[(x, *was, p)] + (prices[d, shift] + self.lonely[x, shift])
                if total < found[0]:
                    found = (total, x, shift, was)
            _, i, shift, at = found
            month.append(shift)
        return month[::-1]

    def cost(self, person: int, month: np.ndarray) -> float:
        """What a month costs without any prices."""
        states, moves, _ = machine()
        total, i = 0.0, self.start[person]
        weeks = set()
        for d, shift in enumerate(month):
            total += float(self.people[person].cost[d, shift] + self.lonely[i, shift])
            i = moves[i, int(shift)]
            day = self.first.weekday() + d
            if day % 7 >= 5 and shift != OFF:
                weeks.add(day // 7)
            if day % 7 == 6:
                i = self.weeks[i]
        n, k, w = int((month != OFF).sum()), int((month == NIGHT).sum()), len(weeks)
        return total + float(self.end[person, n, k, w])


class Group:
    """One group of people: doctors or nurses. Groups do not depend on each other."""

    def __init__(self, task: Task, group: str):
        self.people = [p for p in task.people if p.group == group]
        self.days = days_of(task.first)
        self.need = task.need[group][: self.days, 1:].ravel().astype(float)  # day, night, day, night…
        self.seniors = float(task.seniors.get(group, 0))
        self.goals = targets(self.people, task.need[group], task.first)
        self.months = Months(task.first, self.people, self.goals)
        self.base = np.array([p.cost[: self.days] for p in self.people])
        self.senior = np.array([p.senior for p in self.people])
        self.columns: list[tuple[int, np.ndarray, float]] = []
        self.known: set[tuple[int, bytes]] = set()
        self.bound = -np.inf
        self.best: tuple[np.ndarray, float] | None = None  # the prices that gave this bound

    def add(self, person: int, month: np.ndarray) -> bool:
        key = (person, month.tobytes())
        if key in self.known:
            return False
        self.known.add(key)
        self.columns.append((person, month.copy(), self.months.cost(person, month)))
        return True

    def _matrix(
        self, columns: list[tuple[int, np.ndarray, float]]
    ) -> tuple[csr_matrix, np.ndarray, np.ndarray]:
        """Rows: people in every shift, seniors in every shift, one month for each person."""
        shifts = len(self.need)
        rows, cols = [], []
        for c, (person, month, _) in enumerate(columns):
            for d in np.flatnonzero(month):
                row = 2 * int(d) + int(month[d]) - 1
                rows.append(row)
                cols.append(c)
                if self.senior[person]:
                    rows.append(shifts + row)
                    cols.append(c)
            rows.append(2 * shifts + person)
            cols.append(c)
        height = 2 * shifts + len(self.people)
        work = csc_matrix((np.ones(len(rows)), (rows, cols)), shape=(height, len(columns)))
        # Missing, extra, missing seniors.
        eye = identity(height, format="csc")
        extra = [eye[:, :shifts], -eye[:, :shifts], eye[:, shifts : 2 * shifts]]
        cost = np.concatenate(
            [
                [c[2] for c in columns],
                np.full(shifts, MISSING),
                np.full(shifts, EXTRA),
                np.full(shifts, NO_SENIOR),
            ]
        )
        right = np.concatenate([self.need, np.full(shifts, self.seniors), np.ones(len(self.people))])
        return hstack([work, *extra], format="csr"), cost, right

    def prices(self) -> tuple[float, np.ndarray, np.ndarray, np.ndarray]:
        """Solves the master problem: its value, prices of the shifts, of the people, parts of the columns."""
        a, cost, right = self._matrix(self.columns)
        shifts = len(self.need)
        same = np.r_[0:shifts, 2 * shifts : a.shape[0]]  # exactly
        least = np.r_[shifts : 2 * shifts]  # not less
        answer = linprog(
            cost, A_ub=-a[least], b_ub=-right[least], A_eq=a[same], b_eq=right[same], method="highs"
        )
        if answer.status != 0:
            raise RuntimeError(answer.message)
        exact, seniors = answer.eqlin.marginals, -answer.ineqlin.marginals
        value = np.zeros((len(self.people), self.days, 3))
        value[:, :, 1:] = exact[:shifts].reshape(self.days, 2)
        value[self.senior, :, 1:] += seniors.reshape(self.days, 2)
        return answer.fun, value, exact[shifts:], answer.x[: len(self.columns)]

    def start(self) -> None:
        zero = np.zeros_like(self.base)
        for push in (0.0, 40.0):
            costs, months = self.months.best(self.base + zero - push * (np.arange(3) > 0))
            if costs.max() > BIG / 2:
                raise Impossible(self.people[int(costs.argmax())].id)
            for p, month in enumerate(months):
                self.add(p, month)
        self.settle(self.alone())  # its steps are good months to begin with

    def improve(self) -> tuple[float, np.ndarray, bool]:
        """One turn: prices, new months, a new bound.

        While there are few months, the prices jump from one end to the other, and the months made
        for them are of no use. So we go only a part of the way from the best prices known.
        """
        value, worth, person, parts = self.prices()
        shifts = value - person.sum()  # what the shifts themselves are worth
        for keep in (KEEP, 0.0) if self.best else (0.0,):
            some, whole = worth, shifts
            if keep:
                some = keep * self.best[0] + (1 - keep) * worth
                whole = keep * self.best[1] + (1 - keep) * shifts
            costs, months = self.months.best(self.base - some)
            # If every person took the best month for these prices, it could not be cheaper than this.
            if whole + costs.sum() > self.bound:
                self.bound, self.best = whole + costs.sum(), (some, whole)
            days = np.arange(self.days)
            added = [
                self.add(p, m)
                for p, m in enumerate(months)
                if self.months.cost(p, m) - worth[p, days, m].sum() - person[p] < -1e-3
            ]
            if any(added):
                return value, parts, True
        return value, parts, False

    def dive(self, parts: np.ndarray) -> dict[int, np.ndarray]:
        """Makes more months around a nearly whole solution: gives months one by one, others adapt."""
        whole = self.columns
        fixed: dict[int, np.ndarray] = {}
        while len(fixed) < len(self.people):
            left = [(x, c) for x, c in zip(parts, self.columns, strict=False) if c[0] not in fixed]
            if not left:
                break
            for x, (p, month, _) in sorted(left, key=lambda v: -v[0])[
                : max(1, len(left) and len(self.people) // 5)
            ]:
                if x > 0.05:
                    fixed.setdefault(p, month)
            if not any(p in fixed for _, (p, _, _) in left):
                break
            self.columns = [c for c in whole if c[0] not in fixed or c[1] is fixed[c[0]]]
            for _ in range(3):
                _, worth, person, _ = self.prices()
                costs, months = self.months.best(self.base - worth)
                for p in range(len(self.people)):
                    if p not in fixed and costs[p] - person[p] < -1e-3 and self.add(p, months[p]):
                        whole.append(self.columns[-1])
            parts = self.prices()[3]
        self.columns = whole
        return self.rough(parts) | fixed

    def choose(self, seconds: float) -> tuple[float, dict[int, np.ndarray]]:
        """Takes one whole month for every person."""
        a, cost, right = self._matrix(self.columns)
        shifts, n = len(self.need), len(self.columns)
        upper = np.full(a.shape[0], np.inf)
        upper[:shifts], upper[2 * shifts :] = right[:shifts], 1
        whole = np.zeros(a.shape[1])
        whole[:n] = 1
        answer = milp(
            cost,
            constraints=LinearConstraint(a, right, upper),
            integrality=whole,
            bounds=Bounds(0, np.r_[np.ones(n), np.full(a.shape[1] - n, np.inf)]),
            options={"time_limit": seconds, "mip_rel_gap": 0.002},
        )
        if answer.x is None:
            return np.inf, self.rough(cost[:n] * 0)
        return answer.fun, {c[0]: c[1] for c, x in zip(self.columns, answer.x, strict=False) if x > 0.5}

    def value(self, months: dict[int, np.ndarray]) -> float:
        """What a whole roster costs."""
        have, senior = self._cover(months)
        missing = (
            np.maximum(self.need - have, 0).sum() * MISSING + np.maximum(have - self.need, 0).sum() * EXTRA
        )
        alone = np.maximum(self.seniors - senior, 0).sum() * NO_SENIOR
        return float(missing + alone + sum(self.months.cost(p, m) for p, m in months.items()))

    def _cover(self, months: dict[int, np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
        have, senior = np.zeros(len(self.need)), np.zeros(len(self.need))
        for p, m in months.items():
            days = np.flatnonzero(m)
            have[2 * days + m[days] - 1] += 1
            if self.senior[p]:
                senior[2 * days + m[days] - 1] += 1
        return have, senior

    def settle(self, months: dict[int, np.ndarray]) -> dict[int, np.ndarray]:
        """While somebody has a better month and the others stay as they are, takes it."""
        months = dict(months)
        for _ in range(40):
            have, senior = self._cover(months)
            now = np.zeros((len(self.people), self.days, 3))
            for p, m in months.items():
                mine = np.zeros(len(self.need))
                days = np.flatnonzero(m)
                mine[2 * days + m[days] - 1] = 1
                price = np.where(have - mine < self.need, -MISSING, EXTRA)
                if self.senior[p]:
                    price = price - np.where(senior - mine < self.seniors, NO_SENIOR, 0)
                now[p, :, 1:] = price.reshape(self.days, 2)
            costs, better = self.months.best(self.base + now)
            gain = [
                self.months.cost(p, m) + now[p, np.arange(self.days), m].sum() - costs[p]
                for p, m in sorted(months.items())
            ]
            best = int(np.argmax(gain))
            if gain[best] < 0.01:
                break
            months[best] = better[best]
            self.add(best, better[best])
        return months

    def again(self, months: dict[int, np.ndarray], free: list[int]) -> dict[int, np.ndarray]:
        """Makes new months for a few people together, the others stay."""
        whole = self.columns
        self.columns = [c for c in whole if c[0] in free] + [
            (p, m, self.months.cost(p, m)) for p, m in months.items() if p not in free
        ]
        # The months they have now must be there, so it cannot get worse.
        self.columns += [(p, months[p], self.months.cost(p, months[p])) for p in free]
        for _ in range(6):
            _, worth, person, _ = self.prices()
            costs, new = self.months.best(self.base - worth)
            fresh = [p for p in free if costs[p] - person[p] < -1e-3 and self.add(p, new[p])]
            whole += self.columns[len(self.columns) - len(fresh) :] if fresh else []
            if not fresh:
                break
        found = self.choose(0.8)[1]
        self.columns = whole
        return found if len(found) == len(months) else months

    def alone(self) -> dict[int, np.ndarray]:
        """The best month for each person, as if there were no others."""
        return dict(enumerate(self.months.best(self.base)[1]))

    def rough(self, parts: np.ndarray) -> dict[int, np.ndarray]:
        """The largest part for each person: only to show how it goes."""
        best: dict[int, tuple[float, np.ndarray]] = {}
        for x, (p, month, _) in zip(parts, self.columns, strict=False):
            if p not in best or x > best[p][0]:
                best[p] = (x, month)
        return {p: m for p, (_, m) in best.items()}


def solve(task: Task, seconds: float = 20) -> Iterator[News]:
    """Tells how it goes, the last piece of news is the answer."""
    started = time.monotonic()
    names = list(task.need)
    groups = [Group(task, g) for g in names]
    shown: dict[str, list[int]] = {}
    values = [np.inf] * len(groups)

    def news(stage: str) -> News:
        bound = sum(max(g.bound, 0) for g in groups)
        cost = sum(v for v in values if v < np.inf)
        return News(stage, dict(shown), cost, bound, sum(len(g.columns) for g in groups))

    def show(g: Group, months: dict[int, np.ndarray]) -> None:
        shown.update({g.people[p].id: [int(s) for s in m] for p, m in months.items()})

    parts = []
    for n, g in enumerate(groups):  # a draft for everybody, then the whole cost only goes down
        g.start()
        values[n], part, _ = g.improve()
        show(g, g.rough(part))
    yield news("search")
    for n, g in enumerate(groups):
        end = started + seconds * 0.55 * (n + 1) / len(groups)
        while True:
            values[n], part, better = g.improve()
            show(g, g.rough(part))
            yield news("search")
            if not better or values[n] - g.bound < 0.005 * max(1, values[n]) or time.monotonic() > end:
                break
        parts.append(g.prices()[3])
    r = np.random.default_rng(1)
    for n, g in enumerate(groups):
        end = time.monotonic() + max(2.0, (started + seconds - time.monotonic()) / (len(groups) - n))
        months = g.settle(g.dive(parts[n]))
        values[n] = g.value(months)
        show(g, months)
        yield news("choose")
        while values[n] - g.bound > 0.01 * values[n] and time.monotonic() < end:
            size = min(len(g.people), int(r.integers(4, 7)))
            free = {int(p) for p in r.choice(len(g.people), size, replace=False)}
            if g.seniors and r.random() < 0.4:  # there are few of them, so they depend on each other most
                free = {int(p) for p in np.flatnonzero(g.senior)[:7]} | set(list(free)[:1])
            new = g.again(months, sorted(free))
            if (cost := g.value(new)) < values[n] - 0.01:
                values[n], months = cost, new
                show(g, months)
                yield news("choose")
    yield news("done")
