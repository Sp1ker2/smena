"""Everything about a department except making the roster: checks, edits, advice."""

import csv
import io
from collections import Counter
from datetime import date, datetime, timedelta

import numpy as np

from .goals import BIG, CHANGED, WISH, Person, Task, targets
from .rules import DAY, HOURS, MEMORY, NIGHT, OFF, days_of, month_after, problems, weekends

NAMES = {OFF: "вихідний", DAY: "день", NIGHT: "ніч"}


class Refused(Exception):
    """The edit makes no sense, the text is for the user."""


def first_of(doc: dict) -> date:
    return date.fromisoformat(doc["first"])


def _away(doc: dict) -> dict[tuple[str, int], str]:
    return {(a["person"], d): a["kind"] for a in doc["absences"] for d in range(a["from"], a["to"] + 1)}


def _before(doc: dict, person: str) -> list[int]:
    return doc.get("before", {}).get(person, [])


def task(doc: dict, repair: bool = False) -> Task:
    """Tells the solver what we want. A repair changes as little as it can."""
    first = first_of(doc)
    days = days_of(first)
    away, pins = _away(doc), {tuple(p) for p in doc["pins"]}
    people = []
    for p in doc["people"]:
        cost = np.zeros((days, 3))
        for w in doc["wishes"]:
            if w["person"] == p["id"]:
                cost[w["day"]] += WISH
                cost[w["day"], w["want"]] -= WISH
        known = (doc["published"] or doc["roster"])[p["id"]]
        for d in range(days):
            if repair:
                cost[d] += 2 * CHANGED
                cost[d, known[d]] -= 2 * CHANGED
            if (p["id"], d) in pins:
                keep = cost[d, doc["roster"][p["id"]][d]]
                cost[d] = BIG
                cost[d, doc["roster"][p["id"]][d]] = keep
            if (p["id"], d) in away:
                cost[d] = [0, BIG, BIG]
        people.append(Person(p["id"], p["group"], p["senior"], p["share"], cost, _before(doc, p["id"])))
    need = {g: np.array([[0, *n] for n in rows]) for g, rows in doc["need"].items()}
    return Task(first, people, need, doc["seniors"])


def review(doc: dict) -> dict:
    """What the roster looks like now: broken rules, holes, and whether it is fair."""
    first = first_of(doc)
    days = days_of(first)
    away = _away(doc)
    plan = task(doc)
    goals = {}
    for group in doc["need"]:
        some = [p for p in plan.people if p.group == group]
        goals |= dict(zip((p.id for p in some), targets(some, plan.need[group], first), strict=True))
    broken, people = [], []
    for p in doc["people"]:
        row = doc["roster"][p["id"]]
        broken += [
            {"person": p["id"], "day": x.day, "text": x.text}
            for x in problems(row, first, _before(doc, p["id"]))
        ]
        broken += [
            {"person": p["id"], "day": d, "text": "зміна під час відсутності"}
            for d in range(days)
            if row[d] != OFF and (p["id"], d) in away
        ]
        mine = [w for w in doc["wishes"] if w["person"] == p["id"]]
        shifts, nights, rest = goals[p["id"]]
        old = doc["published"] and doc["published"][p["id"]]
        people.append(
            {
                "id": p["id"],
                "hours": sum(s != OFF for s in row) * HOURS,
                "norm": int(shifts * HOURS),
                "nights": row.count(NIGHT),
                "fair_nights": round(float(nights), 1),
                "weekends": weekends(row, first),
                "fair_weekends": round(float(rest), 1),
                "wishes": len(mine),
                "granted": sum(row[w["day"]] == w["want"] for w in mine),
                "changed": [d for d in range(days) if old and old[d] != row[d]],
            }
        )
    cover = {}
    for group, need in doc["need"].items():
        rows = [(p["senior"], doc["roster"][p["id"]]) for p in doc["people"] if p["group"] == group]
        cover[group] = [
            [
                {
                    "have": sum(row[d] == s for _, row in rows),
                    "need": need[d][s - 1],
                    "senior": sum(row[d] == s and senior for senior, row in rows)
                    >= doc["seniors"].get(group, 0),
                }
                for s in (DAY, NIGHT)
            ]
            for d in range(days)
        ]
    return {"broken": broken, "people": people, "cover": cover}


def substitutes(doc: dict, group: str, day: int, shift: int) -> list[dict]:
    """Who can take a shift, the best first. Others come with the reason why not."""
    first = first_of(doc)
    away = _away(doc)
    about = {p["id"]: p for p in review(doc)["people"]}
    there = [
        p["senior"] for p in doc["people"] if p["group"] == group and doc["roster"][p["id"]][day] == shift
    ]
    led = sum(there) >= doc["seniors"].get(group, 0)
    out = []
    for p in doc["people"]:
        if p["group"] != group:
            continue
        row = doc["roster"][p["id"]]
        me = about[p["id"]]
        why = ""
        if (p["id"], day) in away:
            why = "хворіє" if away[p["id"], day] == "ill" else "у відпустці"
        elif row[day] == shift:
            why = "уже в цій зміні"
        elif row[day] != OFF:
            why = f"цього дня працює в іншу зміну ({NAMES[row[day]]})"
        else:
            new = [*row[:day], shift, *row[day + 1 :]]
            before = _before(doc, p["id"])
            old = {x.text for x in problems(row, first, before)}
            fresh = [x.text for x in problems(new, first, before) if x.text not in old]
            why = fresh[0] if fresh else ""
        wish = next((w["want"] for w in doc["wishes"] if w["person"] == p["id"] and w["day"] == day), None)
        over = me["hours"] + HOURS - me["norm"]
        notes = []
        if wish is not None:
            notes.append("просили саме цю зміну" if wish == shift else f"прохання: {NAMES[wish]}")
        notes.append(f"буде {over:+d} год проти норми" if over else "якраз за нормою")
        # Fewer hours than the norm: this person should be asked earlier.
        score = over + (24 if wish not in (None, shift) else 0) - (24 if wish == shift else 0)
        leads = p["senior"] and not led
        if leads:
            notes.insert(0, "старша зміни, її там бракує")
        if shift == NIGHT:
            score += 6 * (me["nights"] - me["fair_nights"])
        out.append(
            {"person": p["id"], "ok": not why, "why": why, "notes": notes, "score": score, "leads": leads}
        )
    return sorted(out, key=lambda x: (not x["ok"], not x["leads"], x["score"]))


def published(doc: dict) -> dict:
    """The document as it was published last: a draft of the next month does not hide this month."""
    if "shown" in doc:
        return {k: v for k, v in doc.items() if k not in ("before", "shown")} | doc["shown"]
    if doc["published"]:  # published before the snapshots were kept
        return {**doc, "roster": doc["published"]}
    raise Refused("Старша ще не опублікувала графік. Зазирніть пізніше.")


def for_staff(doc: dict) -> dict:
    """What everybody in the department may see: who works when. Not who is ill and who asked for what."""
    doc = published(doc)
    about = review(doc)
    private = {"wishes": 0, "granted": 0, "changed": []}
    return {
        "doc": {
            **{k: doc[k] for k in ("name", "first", "people", "need", "seniors", "roster")},
            **{k: doc[k] for k in ("before",) if k in doc},
            **{"absences": [], "wishes": [], "pins": [], "published": doc["roster"], "result": None},
        },
        "review": {**about, "broken": [], "people": [{**p, **private} for p in about["people"]]},
    }


def exchange(doc: dict, person: str, day: int, other: str, to: int) -> dict[str, list[int]]:
    """Two people give each other a shift. Returns their new rows or says why it is not allowed."""
    who = {p["id"]: p for p in doc["people"]}
    group = who[person]["group"]
    if person == other or who[other]["group"] != group:
        raise Refused("Мінятися можна лише з колегою зі своєї групи")
    mine, theirs = doc["roster"][person], doc["roster"][other]
    gives, takes = mine[day], theirs[to]
    if OFF in (gives, takes):
        raise Refused("Цієї зміни вже немає, обмінювати нічого")
    if day == to:
        if gives == takes:
            raise Refused("Це одна й та сама зміна")
    elif mine[to] != OFF or theirs[day] != OFF:
        raise Refused("Хтось із двох цього дня вже працює")
    away = _away(doc)
    if (person, to) in away or (other, day) in away:
        raise Refused("Хтось із двох цього дня відсутній")

    first = first_of(doc)
    new = {person: list(mine), other: list(theirs)}
    new[person][day] = new[other][to] = OFF
    new[person][to], new[other][day] = takes, gives
    for id, row in new.items():
        before = _before(doc, id)
        fresh = set(problems(row, first, before)) - set(problems(doc["roster"][id], first, before))
        if fresh:
            raise Refused(f"{who[id]['name']}: {min(fresh, key=lambda x: x.day).text}")

    def seniors(roster: dict, d: int, shift: int) -> int:
        return sum(p["senior"] and roster[p["id"]][d] == shift for p in who.values() if p["group"] == group)

    after = {**doc["roster"], **new}
    for d, shift in ((day, gives), (to, takes)):
        left = seniors(after, d, shift)
        if left < doc["seniors"].get(group, 0) and left < seniors(doc["roster"], d, shift):
            raise Refused("Зміна залишиться без старшої")
    return new


def swaps(doc: dict, person: str, day: int) -> list[dict]:
    """With whom a shift can be exchanged, the best first. Hours of both stay as they are."""
    first = first_of(doc)
    about = {p["id"]: p for p in review(doc)["people"]}
    wishes = {(w["person"], w["day"]): w["want"] for w in doc["wishes"]}

    def unfair(who: str, row: list[int]) -> float:
        me = about[who]
        return 6 * abs(row.count(NIGHT) - me["fair_nights"]) + 4 * abs(
            weekends(row, first) - me["fair_weekends"]
        )

    found = []
    for other, theirs in doc["roster"].items():
        some = []
        for to, takes in enumerate(theirs):
            try:
                new = exchange(doc, person, day, other, to)
            except Refused:
                continue
            granted = [
                (new[w][d] == wishes[w, d]) - (doc["roster"][w][d] == wishes[w, d])
                for w in new
                for d in {day, to}
                if (w, d) in wishes
            ]
            notes = ["виконається прохання"] * (1 in granted) + ["порушиться прохання"] * (-1 in granted)
            score = sum(unfair(w, row) - unfair(w, doc["roster"][w]) for w, row in new.items())
            score += abs(to - day) / 2 - 24 * sum(granted)
            some.append({"person": other, "day": to, "shift": takes, "notes": notes, "score": score})
        found += sorted(some, key=lambda x: x["score"])[:2]  # a choice of people, not of days of one
    return sorted(found, key=lambda x: x["score"])[:10]


def edit(doc: dict, change: dict) -> dict:
    """Returns a changed copy of the document."""
    first = first_of(doc)
    days = days_of(first)
    doc = {**doc}
    kind = change["kind"]
    person, day = change.get("person"), change.get("day", 0)
    if person is not None and person not in doc["roster"]:
        raise Refused("Такого працівника немає")
    if not 0 <= day < days:
        raise Refused("Такого дня в цьому місяці немає")

    def put(who: str, d: int, shift: int) -> None:
        row = list(doc["roster"][who])
        row[d] = shift
        doc["roster"] = {**doc["roster"], who: row}

    if kind == "shift":
        put(person, day, change["shift"])
        doc["pins"] = [p for p in doc["pins"] if p != [person, day]] + [[person, day]]
    elif kind == "swap":
        other, to = change["other"], change["to"]
        if other not in doc["roster"]:
            raise Refused("Такого працівника немає")
        if not 0 <= to < days:
            raise Refused("Такого дня в цьому місяці немає")
        doc["roster"] = {**doc["roster"], **exchange(doc, person, day, other, to)}
        # They have agreed: the calculation must not change it.
        agreed = [[w, d] for w in (person, other) for d in sorted({day, to})]
        doc["pins"] = [p for p in doc["pins"] if p not in agreed] + agreed
    elif kind == "unpin":
        doc["pins"] = [p for p in doc["pins"] if p != [person, day]]
    elif kind == "absence":
        last = change["to"]
        if not day <= last < days:
            raise Refused("Кінець відсутності раніше за початок або в іншому місяці")
        doc["absences"] = [
            *doc["absences"],
            {"person": person, "from": day, "to": last, "kind": change["why"]},
        ]
        for d in range(day, last + 1):
            put(person, d, OFF)
        doc["pins"] = [p for p in doc["pins"] if not (p[0] == person and day <= p[1] <= last)]
    elif kind == "return":
        doc["absences"] = [
            a for a in doc["absences"] if not (a["person"] == person and a["from"] <= day <= a["to"])
        ]
    elif kind == "wish":
        doc["wishes"] = [w for w in doc["wishes"] if (w["person"], w["day"]) != (person, day)]
        if change["want"] is not None:
            doc["wishes"] = [*doc["wishes"], {"person": person, "day": day, "want": change["want"]}]
    elif kind == "need":
        if change["group"] not in doc["need"]:
            raise Refused("Такої групи немає")
        rows = [list(r) for r in doc["need"][change["group"]]]
        rows[day][change["shift"] - 1] = change["count"]
        doc["need"] = {**doc["need"], change["group"]: rows}
    elif kind == "publish":
        doc["published"] = {k: list(v) for k, v in doc["roster"].items()}
        doc["pins"] = []
        doc["shown"] = {k: doc[k] for k in ("first", "roster", "before", "absences", "need") if k in doc}
    elif kind == "clear":
        doc["roster"] = {k: [OFF] * days for k in doc["roster"]}
        doc["pins"], doc["published"], doc["result"] = [], None, None
    elif kind == "next":
        return next_month(doc)
    if kind in ("shift", "swap", "absence"):
        doc["result"] = None  # the proof was about another roster
    return doc


def next_month(doc: dict) -> dict:
    """The same people a month later. How they worked in the last days is remembered."""
    old, first = first_of(doc), month_after(first_of(doc))
    done = doc["published"] or doc["roster"]
    if not any(any(row) for row in done.values()):
        raise Refused("Спершу складіть графік на цей місяць")
    days = days_of(first)

    def usual(rows: list, day: int) -> list:
        """Most often on this day of the week."""
        same = (first + timedelta(days=day)).weekday()
        return list(
            Counter(
                tuple(r) for d, r in enumerate(rows) if (old + timedelta(days=d)).weekday() == same
            ).most_common(1)[0][0]
        )

    return {
        **doc,
        "first": first.isoformat(),
        "before": {who: row[-MEMORY:] for who, row in done.items()},
        "need": {g: [usual(rows, d) for d in range(days)] for g, rows in doc["need"].items()},
        "roster": {who: [OFF] * days for who in doc["roster"]},
        "absences": [],
        "wishes": [],
        "pins": [],
        "published": None,
        "result": None,
    }


def table(doc: dict) -> str:
    """The roster for Excel. It needs these separators and the mark at the start."""
    first = first_of(doc)
    about = {p["id"]: p for p in review(doc)["people"]}
    away = _away(doc)
    letters = {OFF: "", DAY: "Д", NIGHT: "Н"}

    def cell(text: str) -> str:
        # A name that begins like a formula would be calculated by Excel.
        return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text

    out = io.StringIO()
    rows = csv.writer(out, delimiter=";", lineterminator="\r\n")
    rows.writerow([cell(doc["name"]), f"{first:%m.%Y}"])
    rows.writerow(["Працівник", *range(1, days_of(first) + 1), "Години", "Норма", "Ночі"])
    for p in doc["people"]:
        me = about[p["id"]]
        shifts = ["В" if (p["id"], d) in away else letters[s] for d, s in enumerate(doc["roster"][p["id"]])]
        rows.writerow([cell(p["name"]), *shifts, me["hours"], me["norm"], me["nights"]])
    return "\ufeff" + out.getvalue()


def calendar(doc: dict, person: str) -> str:
    """Shifts of one person for a phone calendar. Hours are local, without a time zone."""
    first = first_of(doc)
    published = doc["published"] or doc["roster"]
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//smena//uk", "X-WR-CALNAME:Зміни"]
    for d, shift in enumerate(published[person]):
        if shift == OFF:
            continue
        start = datetime(first.year, first.month, 1, 8 if shift == DAY else 20) + timedelta(days=d)
        lines += [
            "BEGIN:VEVENT",
            f"UID:{person}-{doc['first']}-{d}@smena",
            f"DTSTAMP:{first:%Y%m%d}T000000Z",
            f"DTSTART:{start:%Y%m%dT%H%M%S}",
            f"DTEND:{start + timedelta(hours=HOURS):%Y%m%dT%H%M%S}",
            f"SUMMARY:{'Денна' if shift == DAY else 'Нічна'} зміна, {doc['name']}",
            "END:VEVENT",
        ]
    return "\r\n".join([*lines, "END:VCALENDAR", ""])
