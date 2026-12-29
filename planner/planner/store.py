"""Departments in SQLite. Every version is kept, so any edit can be undone."""

import json
import secrets
import sqlite3
import threading
from pathlib import Path

KEEP = 50  # versions
DAYS = 30  # a department nobody opens


class Conflict(Exception):
    """Somebody has changed the roster since it was read."""


class Store:
    def __init__(self, path: Path | str):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.Lock()
        self.db.executescript("""
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS versions (
                department TEXT NOT NULL, version INTEGER NOT NULL, doc TEXT NOT NULL,
                at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (department, version)
            ) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS views (
                department TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE
            ) WITHOUT ROWID;
        """)

    def create(self, doc: dict) -> str:
        id = secrets.token_urlsafe(9)
        with self.lock, self.db:
            self.db.execute(
                "DELETE FROM versions WHERE department IN (SELECT department FROM versions "
                "GROUP BY department HAVING max(at) < datetime('now', ?))",
                (f"-{DAYS} days",),
            )
            self.db.execute("DELETE FROM views WHERE department NOT IN (SELECT department FROM versions)")
            self._add(id, 1, doc)
        return id

    def view_key(self, id: str, fresh: bool = False) -> str:
        """The key for those who may only look. A fresh one makes the old one useless."""
        with self.lock, self.db:
            if not self.db.execute("SELECT 1 FROM versions WHERE department = ?", (id,)).fetchone():
                raise KeyError(id)
            if fresh:
                self.db.execute("DELETE FROM views WHERE department = ?", (id,))
            self.db.execute("INSERT OR IGNORE INTO views VALUES (?, ?)", (id, secrets.token_urlsafe(12)))
            return self.db.execute("SELECT key FROM views WHERE department = ?", (id,)).fetchone()[0]

    def by_key(self, key: str) -> dict:
        with self.lock:
            row = self.db.execute("SELECT department FROM views WHERE key = ?", (key,)).fetchone()
        if not row:
            raise KeyError(key)
        return self.read(row[0])[1]

    def _add(self, id: str, version: int, doc: dict) -> None:
        self.db.execute(
            "INSERT INTO versions (department, version, doc) VALUES (?, ?, ?)",
            (id, version, json.dumps(doc, ensure_ascii=False)),
        )
        self.db.execute("DELETE FROM versions WHERE department = ? AND version <= ?", (id, version - KEEP))

    def read(self, id: str) -> tuple[int, dict, bool]:
        """The version, the document, and whether there is something to undo."""
        with self.lock:
            rows = self.db.execute(
                "SELECT version, doc FROM versions WHERE department = ? ORDER BY version DESC LIMIT 2", (id,)
            ).fetchall()
        if not rows:
            raise KeyError(id)
        return rows[0][0], json.loads(rows[0][1]), len(rows) > 1

    def write(self, id: str, version: int, doc: dict) -> int:
        with self.lock, self.db:
            last = self.db.execute(
                "SELECT max(version) FROM versions WHERE department = ?", (id,)
            ).fetchone()[0]
            if last != version:
                raise Conflict
            self._add(id, version + 1, doc)
        return version + 1

    def undo(self, id: str, version: int) -> None:
        """Goes one version back. The number still grows: an old page must not look fresh."""
        with self.lock, self.db:
            rows = self.db.execute(
                "SELECT version, doc FROM versions WHERE department = ? ORDER BY version DESC LIMIT 2", (id,)
            ).fetchall()
            if len(rows) < 2 or rows[0][0] != version:
                raise Conflict
            self.db.execute("DELETE FROM versions WHERE department = ? AND version >= ?", (id, rows[1][0]))
            self.db.execute(
                "INSERT INTO versions (department, version, doc) VALUES (?, ?, ?)",
                (id, version + 1, rows[1][1]),
            )
