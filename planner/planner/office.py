"""What one can ask about a department. The server and the version inside a page answer the same."""

from datetime import date

from . import desk
from .hospital import department
from .rules import month_after
from .store import Conflict, Store

CONFLICT = "График уже изменили в другом окне. Показываем новый."


class Nonsense(Exception):
    """There is no such group, person or day."""


def view(store: Store, id: str) -> dict:
    version, doc, undo = store.read(id)
    return {"id": id, "version": version, "undo": undo, "doc": doc, "review": desk.review(doc)}


def create(store: Store, today: date) -> dict:
    """A new copy of the example department, for one visitor."""
    return view(store, store.create(department(month_after(today))))


def edit(store: Store, id: str, version: int, change: dict) -> dict:
    if change["kind"] == "undo":
        store.undo(id, version)
    else:
        _, doc, _ = store.read(id)
        store.write(id, version, desk.edit(doc, change))
    return view(store, id)


def substitutes(store: Store, id: str, group: str, day: int, shift: int) -> list[dict]:
    _, doc, _ = store.read(id)
    if group not in doc["need"] or shift not in (1, 2) or not 0 <= day < len(doc["need"][group]):
        raise Nonsense
    return desk.substitutes(doc, group, day, shift)


def swaps(store: Store, id: str, person: str, day: int) -> list[dict]:
    _, doc, _ = store.read(id)
    if person not in doc["roster"] or not 0 <= day < len(doc["roster"][person]):
        raise Nonsense
    return desk.swaps(doc, person, day)


def look(store: Store, key: str) -> dict:
    """For the staff. Without the id of the department: it is the right to edit."""
    return {"id": "", "version": 0, "undo": False, **desk.for_staff(store.by_key(key))}


def table(doc: dict) -> tuple[str, str]:
    """The name of the file and what is in it."""
    return f"smena-{doc['first'][:7]}.csv", desk.table(doc)


def calendar(doc: dict, person: str) -> tuple[str, str]:
    doc["roster"][person]  # KeyError: not found
    return "smena.ics", desk.calendar(doc, person)


def finish(store: Store, id: str, version: int, doc: dict, news: dict, mode: str) -> bool:
    """Saves the calculated roster, unless somebody has changed the department meanwhile."""
    done = {k: news[k] for k in ("cost", "bound", "columns", "seconds")}
    try:
        store.write(id, version, {**doc, "roster": news["roster"], "result": {**done, "mode": mode}})
    except Conflict:
        return False
    return True
