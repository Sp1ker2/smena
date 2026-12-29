"""A made-up department to look at. People here are not real."""

import random
from datetime import date

from .rules import DAY, NIGHT, OFF, days_of, weekend

DOCTORS = [
    ("Віра Климчук", 1.0, True), ("Тарас Гнатюк", 1.0, True), ("Ольга Вітрук", 1.0, False),
    ("Ігор Сомко", 1.0, False), ("Ніна Лапко", 0.5, False), ("Павло Гущак", 1.0, False),
    ("Аліє Юсупова", 1.0, False), ("Роман Дяченко", 1.0, False),
]  # fmt: skip
NURSES = [
    ("Марія Коваленко", 1.0, True), ("Ганна Рябчук", 1.0, True), ("Соломія Мельник", 1.0, True),
    ("Ірина Жук", 1.0, True), ("Світлана Попович", 1.0, True), ("Дарина Білик", 1.0, False),
    ("Катря Нечай", 1.0, False), ("Юлія Седляр", 1.0, False), ("Максим Горішний", 1.0, False),
    ("Олена Тиха", 0.5, False), ("Зарема Ахметова", 1.0, False), ("Оксана Мороз", 1.0, False),
    ("Поліна Чижик", 1.0, False), ("Артем Лисенко", 1.0, False), ("Зоряна Крилюк", 1.0, False),
    ("Настя Горобець", 1.0, False),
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
        "name": "Кардіологія",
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
