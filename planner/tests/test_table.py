import csv
import io
from datetime import date

from planner import desk
from planner.hospital import department
from planner.rules import DAY, NIGHT


def rows(doc):
    text = desk.table(doc)
    assert text.startswith("\ufeff")
    return list(csv.reader(io.StringIO(text[1:]), delimiter=";"))


def test_the_table_is_the_roster():
    doc = {**department(date(2027, 2, 1)), "absences": []}
    for day, shift in ((0, DAY), (4, NIGHT)):
        doc = desk.edit(doc, {"kind": "shift", "person": "n9", "day": day, "shift": shift})
    doc = desk.edit(doc, {"kind": "absence", "person": "n9", "day": 9, "to": 10, "why": "ill"})
    title, head, *people = rows(doc)
    assert (
        title[1] == "02.2027"
        and head[1] == "1"
        and head[28] == "28"
        and head[29:] == ["Години", "Норма", "Ночі"]
    )
    assert len(people) == len(doc["people"]) and {len(r) for r in people} == {32}
    name = next(p["name"] for p in doc["people"] if p["id"] == "n9")
    me = next(r for r in people if r[0] == name)
    assert (
        (me[1], me[5], me[10], me[11], me[12]) == ("Д", "Н", "В", "В", "")
        and me[29] == "24"
        and me[31] == "1"
    )


def test_a_name_is_never_a_formula():
    doc = department(date(2027, 2, 1))
    doc["people"][0]["name"] = '=HYPERLINK("http://x";"y")'
    assert rows(doc)[2][0].startswith("'=")
