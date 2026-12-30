import json
from pathlib import Path

from planner.app import app

DOC = Path(__file__).parents[2] / "web/public/docs/openapi.json"


def test_every_address_is_described():
    """Documentation that lies is worse than none."""
    served = {(m, r.path) for r in app.routes for m in r.methods}
    paths = json.loads(DOC.read_text())["paths"]
    assert served == {(verb.upper(), path) for path, verbs in paths.items() for verb in verbs}
