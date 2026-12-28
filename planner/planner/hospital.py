"""A made-up department to look at. People here are not real."""

import random
from datetime import date

from .rules import DAY, NIGHT, OFF, days_of, weekend

DOCTORS = [
    ("Вера Климова", 1.0, True), ("Тимур Асланов", 1.0, True), ("Ольга Ветрова", 1.0, False),
    ("Игорь Сомов", 1.0, False), ("Нина Лапина", 0.5, False), ("Павел Гущин", 1.0, False),
    ("Алия Юсупова", 1.0, False), ("Роман Дягилев", 1.0, False),
]  # fmt: skip
NURSES = [
    ("Мария Кольцова", 1.0, True), ("Анна Рябова", 1.0, True), ("Лейла Мамедова", 1.0, True),
    ("Ирина Жукова", 1.0, True), ("Светлана Попова", 1.0, True), ("Дарья Белова", 1.0, False),
    ("Катя Норкина", 1.0, False), ("Юлия Седова", 1.0, False), ("Максим Орешкин", 1.0, False),
    ("Елена Тихая", 0.5, False), ("Гульнара Ахметова", 1.0, False), ("Оксана Мороз", 1.0, False),
    ("Полина Чижова", 1.0, False), ("Артём Лисин", 1.0, False), ("Зоя Крылова", 1.0, False),
    ("Настя Воробьёва", 1.0, False),
]  # fmt: skip


def department(first: date) -> dict:
    """The whole document of a department: people, needs, wishes, an empty roster."""
    r = random.Random(7)
    days = days_of(first)
    people = []
    for group, names in (("doctors", DOCTORS), ("nurses", NURSES)):
        for name, share, senior in names:
            people.append(
                {
                    "id": f"{group[0]}{len(people) + 1}",
                    "name": name,
                    "group": group,
                    "share": share,
                    "senior": senior,
                }
            )
    absences = [
        {"person": "d4", "from": 0, "to": 9, "kind": "vacation"},
        {"person": "n12", "from": 11, "to": days - 1, "kind": "vacation"},
        {"person": "n17", "from": 3, "to": 12, "kind": "vacation"},
    ]
    away = {(a["person"], d) for a in absences for d in range(a["from"], a["to"] + 1)}
    wishes = []
    for p in people:
        for d in sorted(r.sample(range(days), r.choice([0, 1, 2, 3]))):
            if (p["id"], d) not in away:
                wishes.append({"person": p["id"], "day": d, "want": r.choice([OFF, OFF, OFF, DAY, NIGHT])})
    return {
        "name": "Кардиология",
        "first": first.isoformat(),
        "people": people,
        "need": {
            "doctors": [[1 if weekend(first, d) else 2, 1] for d in range(days)],
            "nurses": [[3 if weekend(first, d) else 4, 2] for d in range(days)],
        },
        "seniors": {"doctors": 0, "nurses": 1},
        "absences": absences,
        "wishes": wishes,
        "roster": {p["id"]: [OFF] * days for p in people},
        "pins": [],
        "published": None,
        "result": None,
    }
