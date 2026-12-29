"""The planner inside a page: the same answers as in app.py, without a server.

The page runs it with Pyodide in a worker. The database lives in memory, and
the worker keeps a copy of it in the browser.
"""

import json
import time
from dataclasses import asdict
from datetime import date
from urllib.parse import parse_qs, urlsplit

from . import desk, office
from .store import Conflict, Store

NOTHING = (
    "Такого отделения нет в этом браузере или ссылку сменили. "
    "Сервера здесь нет, поэтому график есть только там, где его составили."
)


class Page:
    def __init__(self) -> None:
        self.store = Store(":memory:")

    def save(self) -> bytes:
        return self.store.db.serialize()

    def load(self, data: bytes) -> None:
        self.store.db.deserialize(data)

    def adopt(self, id: str, version: int, doc: str) -> None:
        """Takes a department that the page has shown before Python was ready."""
        with self.store.db as db:
            if not db.execute("SELECT 1 FROM versions WHERE department = ?", (id,)).fetchone():
                self.store._add(id, version, json.loads(doc))

    def ask(self, path: str, body: str | None = None) -> dict:
        """Status, text, and a name when the answer is a file."""
        url = urlsplit(path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            answer = self._answer(url.path.split("/"), query, json.loads(body) if body else {})
        except Conflict:
            return _json({"error": office.CONFLICT}, 409)
        except desk.Refused as e:
            return _json({"error": str(e)}, 422)
        except (office.Nonsense, ValueError):
            return _json({"detail": "Unprocessable Content"}, 422)
        except KeyError:
            return _json({"error": NOTHING}, 404)
        if isinstance(answer, tuple):
            name, text = answer
            return {"status": 200, "text": text, "name": name}
        return _json(answer, 200)

    def _answer(self, path: list[str], query: dict[str, str], body: dict) -> dict | list | tuple[str, str]:
        store = self.store
        match path:
            case ["departments"]:
                return office.create(store, date.today())
            case ["departments", id]:
                return office.view(store, id)
            case ["departments", id, "edit"]:
                return office.edit(store, id, body["version"], body["change"])
            case ["departments", id, "substitutes"]:
                return office.substitutes(store, id, query["group"], int(query["day"]), int(query["shift"]))
            case ["departments", id, "swaps"]:
                return office.swaps(store, id, query["person"], int(query["day"]))
            case ["departments", id, "view"]:
                return {"key": store.view_key(id, body["fresh"])}
            case ["departments", id, "table.csv"]:
                return office.table(store.read(id)[1])
            case ["departments", id, "people", file]:
                return office.calendar(store.read(id)[1], file.removesuffix(".ics"))
            case ["views", key]:
                return office.look(store, key)
            case ["views", key, "table.csv"]:
                return office.table(desk.for_staff(store.by_key(key))["doc"])
            case ["views", key, "people", file]:
                return office.calendar(desk.for_staff(store.by_key(key))["doc"], file.removesuffix(".ics"))
        raise KeyError(path)

    def plan(self, id: str, mode: str, seconds: float) -> "Plan":
        return Plan(self.store, id, mode, seconds)


class Plan:
    """A calculation that is done step by step: between the steps the worker can hear the page."""

    def __init__(self, store: Store, id: str, mode: str, seconds: float):
        from .solve import solve  # it brings scipy, which comes later than the page

        self.store, self.id, self.mode = store, id, mode
        self.version, self.doc, _ = store.read(id)
        self.started = time.monotonic()
        self.steps = solve(desk.task(self.doc, mode == "repair"), seconds)
        self.last: dict = {}

    def step(self) -> str:
        """The next news. After "done" the roster is to be saved with `finish`."""
        from .solve import Impossible

        try:
            news = asdict(next(self.steps))
        except Impossible as e:
            return json.dumps({"stage": "impossible", "person": str(e)})
        self.last = news | {"seconds": round(time.monotonic() - self.started, 1)}
        return json.dumps(self.last)

    def finish(self) -> bool:
        return office.finish(self.store, self.id, self.version, self.doc, self.last, self.mode)


def _json(data: dict | list, status: int) -> dict:
    return {"status": status, "text": json.dumps(data, ensure_ascii=False), "name": ""}
