"""Collects what the version inside a page needs: Python for the browser, numpy, scipy, the planner.

Run by page.sh. Pyodide itself comes with npm; its list of packages has their
hashes, and nothing with another hash is taken.
"""

import gzip
import hashlib
import io
import json
import re
import shutil
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "planner"))

from planner import office  # noqa: E402
from planner.rules import month_after  # noqa: E402
from planner.store import Store  # noqa: E402

PYODIDE = HERE / "node_modules/pyodide"
OUT = HERE / "src/page/built"
CACHE = HERE / "node_modules/.cache/pyodide"
CDN = "https://cdn.jsdelivr.net/pyodide/v{version}/full/{file}"
MONTHS = 48  # the first screen is ready for so long; later it only waits for Python
# Nothing here is needed by the calculation; without it scipy is almost twice as small.
SPARE = r"^scipy/(stats|io|interpolate|signal|integrate|ndimage|cluster|odr|fftpack|differentiate|datasets)/"


def download(package: dict, version: str) -> bytes:
    kept = CACHE / package["sha256"]
    if not kept.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(CDN.format(version=version, file=package["file_name"]), timeout=60) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != package["sha256"]:
            raise SystemExit(f"{package['file_name']} is not what it should be")
        kept.write_bytes(data)
    return kept.read_bytes()


def lighter(wheel: bytes) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(wheel)) as old, zipfile.ZipFile(out, "w") as new:
        for item in old.infolist():
            if not re.search(SPARE + r"|/tests/|/RECORD$|\.(pyi|pxd|h)$", item.filename):
                new.writestr(item, old.read(item), zipfile.ZIP_DEFLATED, 9)
    return out.getvalue()


def main() -> None:
    version = json.loads((PYODIDE / "package.json").read_text())["version"]
    lock = json.loads((PYODIDE / "pyodide-lock.json").read_text())
    shutil.rmtree(OUT, ignore_errors=True)
    python = OUT / "site" / f"python-{version}"
    python.mkdir(parents=True)

    # Packed here: then the size is known, and it is small on any hosting.
    packed = gzip.compress((PYODIDE / "pyodide.asm.wasm").read_bytes(), 9, mtime=0)
    (python / "pyodide.asm.wasm.bin").write_bytes(packed)
    for name in ("pyodide.mjs", "pyodide.asm.mjs", "python_stdlib.zip"):
        shutil.copy(PYODIDE / name, python / name)
    packages = {}
    for name in ("numpy", "scipy"):
        package = lock["packages"][name]
        data = lighter(download(package, version))
        (python / package["file_name"]).write_bytes(data)
        packages[name] = package | {"sha256": hashlib.sha256(data).hexdigest()}
    lock["packages"] = packages
    (python / "pyodide-lock.json").write_text(json.dumps(lock, separators=(",", ":")))

    start = OUT / "site/start"
    start.mkdir()
    today = date.today()
    for _ in range(MONTHS):
        view = office.create(Store(":memory:"), today) | {"id": ""}
        text = json.dumps(view, ensure_ascii=False, separators=(",", ":"))
        (start / f"{view['doc']['first'][:7]}.json").write_text(text)
        today = month_after(today)

    about = {
        "folder": f"python-{version}",
        # Of what is asked for with fetch: scripts are loaded in another way, and nobody can count them.
        "sizes": {f.name: f.stat().st_size for f in sorted(python.iterdir()) if f.suffix != ".mjs"},
        "sources": {
            f.name: f.read_text()
            for f in sorted((HERE.parent / "planner/planner").glob("*.py"))
            if f.name != "app.py"
        },
    }
    (OUT / "about.json").write_text(json.dumps(about, ensure_ascii=False))
    print({k: round(v / 1e6, 2) for k, v in about["sizes"].items()})


main()
