"""HTTP side of the planner."""

import asyncio
import json
import multiprocessing
import os
import queue
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import desk
from .hospital import department
from .rules import month_after
from .solve import Impossible, solve
from .store import Conflict, Store

SECONDS = float(os.environ.get("SOLVE_SECONDS", 25))
WORKERS = 2
processes = multiprocessing.get_context("spawn")
turn = asyncio.Semaphore(WORKERS)


@asynccontextmanager
async def life(app: FastAPI):
    app.state.store = Store(Path(os.environ.get("DATA_DIR", "/data")) / "smena.db")
    yield


app = FastAPI(lifespan=life, docs_url=None, redoc_url=None, openapi_url=None)

Shift = Annotated[int, Field(ge=0, le=2)]
Id = Annotated[str, Field(max_length=20)]


class SetShift(BaseModel):
    kind: Literal["shift"]
    person: Id
    day: int
    shift: Shift


class Swap(BaseModel):
    kind: Literal["swap"]
    person: Id
    day: int
    other: Id
    to: int


class Unpin(BaseModel):
    kind: Literal["unpin", "return"]
    person: Id
    day: int


class Absence(BaseModel):
    kind: Literal["absence"]
    person: Id
    day: int
    to: int
    why: Literal["ill", "vacation"]


class Wish(BaseModel):
    kind: Literal["wish"]
    person: Id
    day: int
    want: Shift | None


class Need(BaseModel):
    kind: Literal["need"]
    group: Id
    day: int
    shift: Annotated[int, Field(ge=1, le=2)]
    count: Annotated[int, Field(ge=0, le=9)]


class Whole(BaseModel):
    kind: Literal["publish", "clear", "undo", "next"]


class Edit(BaseModel):
    version: int
    change: Annotated[SetShift | Swap | Unpin | Absence | Wish | Need | Whole, Field(discriminator="kind")]


@app.exception_handler(Conflict)
async def conflict(_: Request, __: Conflict):
    return JSONResponse({"error": "График уже изменили в другом окне. Показываем новый."}, 409)


@app.exception_handler(desk.Refused)
async def refused(_: Request, e: desk.Refused):
    return JSONResponse({"error": str(e)}, 422)


@app.exception_handler(KeyError)
async def nothing(_: Request, __: KeyError):
    return JSONResponse({"error": "Такого отделения нет или ссылку сменили"}, 404)


def view(store: Store, id: str) -> dict:
    version, doc, undo = store.read(id)
    return {"id": id, "version": version, "undo": undo, "doc": doc, "review": desk.review(doc)}


@app.get("/healthz")
def healthz():
    return PlainTextResponse("ok")


@app.post("/api/departments", status_code=201)
def create(request: Request):
    """A new copy of the example department, for one visitor."""
    after = month_after(date.today())
    store = request.app.state.store
    return view(store, store.create(department(after)))


@app.get("/api/departments/{id}")
def read(id: str, request: Request):
    return view(request.app.state.store, id)


@app.post("/api/departments/{id}/edit")
def edit(id: str, body: Edit, request: Request):
    store: Store = request.app.state.store
    if body.change.kind == "undo":
        store.undo(id, body.version)
    else:
        _, doc, _ = store.read(id)
        store.write(id, body.version, desk.edit(doc, body.change.model_dump()))
    return view(store, id)


@app.get("/api/departments/{id}/substitutes")
def substitutes(id: str, group: str, day: int, shift: int, request: Request):
    _, doc, _ = request.app.state.store.read(id)
    if group not in doc["need"] or shift not in (1, 2) or not 0 <= day < len(doc["need"][group]):
        raise HTTPException(422)
    return desk.substitutes(doc, group, day, shift)


@app.get("/api/departments/{id}/swaps")
def swaps(id: str, person: str, day: int, request: Request):
    _, doc, _ = request.app.state.store.read(id)
    if person not in doc["roster"] or not 0 <= day < len(doc["roster"][person]):
        raise HTTPException(422)
    return desk.swaps(doc, person, day)


class Key(BaseModel):
    fresh: bool = False


@app.post("/api/departments/{id}/view")
def share(id: str, body: Key, request: Request):
    """A link for the staff: they see the published roster and cannot change anything."""
    return {"key": request.app.state.store.view_key(id, body.fresh)}


@app.get("/api/views/{key}")
def look(key: str, request: Request):
    # Without the id of the department: it is the right to edit.
    return {"id": "", "version": 0, "undo": False, **desk.for_staff(request.app.state.store.by_key(key))}


@app.get("/api/views/{key}/people/{person}.ics")
def staff_calendar(key: str, person: str, request: Request):
    return ics(desk.for_staff(request.app.state.store.by_key(key))["doc"], person)


@app.get("/api/departments/{id}/people/{person}.ics")
def calendar(id: str, person: str, request: Request):
    _, doc, _ = request.app.state.store.read(id)
    return ics(doc, person)


@app.get("/api/departments/{id}/table.csv")
def table(id: str, request: Request):
    _, doc, _ = request.app.state.store.read(id)
    return excel(doc)


@app.get("/api/views/{key}/table.csv")
def staff_table(key: str, request: Request):
    return excel(desk.for_staff(request.app.state.store.by_key(key))["doc"])


def excel(doc: dict) -> PlainTextResponse:
    name = {"Content-Disposition": f'attachment; filename="smena-{doc["first"][:7]}.csv"'}
    return PlainTextResponse(desk.table(doc), media_type="text/csv", headers=name)


def ics(doc: dict, person: str) -> PlainTextResponse:
    doc["roster"][person]  # KeyError: not found
    name = {"Content-Disposition": 'attachment; filename="smena.ics"'}
    return PlainTextResponse(desk.calendar(doc, person), media_type="text/calendar", headers=name)


def _work(task, seconds: float, out) -> None:
    """Runs in its own process: the calculation takes a whole processor."""
    os.nice(10)  # people who look and edit go before the calculation
    try:
        for news in solve(task, seconds):
            out.put(
                {
                    "stage": news.stage,
                    "roster": news.roster,
                    "cost": news.cost,
                    "bound": news.bound,
                    "columns": news.columns,
                }
            )
    except Impossible as e:
        out.put({"stage": "impossible", "person": str(e)})
    except Exception as e:  # the page must know that nothing will come
        out.put({"stage": "failed"})
        raise e


@app.get("/api/departments/{id}/plan")
async def plan(id: str, request: Request, mode: Literal["new", "repair"] = "new"):
    """Tells how the roster gets better, as server-sent events, and saves the last one."""
    store: Store = request.app.state.store
    version, doc, _ = await asyncio.to_thread(store.read, id)
    task = await asyncio.to_thread(desk.task, doc, mode == "repair")

    async def events() -> AsyncIterator[str]:
        def event(data: dict) -> str:
            return f"data: {json.dumps(data)}\n\n"

        yield event({"stage": "waiting"})
        async with turn:
            started = time.monotonic()
            out = processes.Queue()
            worker = processes.Process(target=_work, args=(task, SECONDS, out), daemon=True)
            worker.start()
            try:
                while True:
                    try:
                        news = await asyncio.to_thread(out.get, True, 1)
                    except queue.Empty:
                        if not worker.is_alive() or time.monotonic() - started > SECONDS * 4 + 20:
                            yield event({"stage": "failed"})
                            return
                        continue
                    news["seconds"] = round(time.monotonic() - started, 1)
                    if news["stage"] != "done":
                        yield event(news)
                        if news["stage"] in ("impossible", "failed"):
                            return
                        continue
                    done = {k: news[k] for k in ("cost", "bound", "columns", "seconds")}
                    new = {**doc, "roster": news["roster"], "result": {**done, "mode": mode}}
                    try:
                        await asyncio.to_thread(store.write, id, version, new)
                    except Conflict:
                        yield event({"stage": "conflict"})
                        return
                    yield event(news)
                    return
            finally:  # also when the page is closed
                worker.kill()

    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    return StreamingResponse(events(), media_type="text/event-stream", headers=headers)
