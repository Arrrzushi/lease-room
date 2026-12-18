"""The Python engine must give the same answers as the browser's, field for field."""

import json
from pathlib import Path

import pytest

from room_engine import leave_cost, move_in_cost, read_text
from room_engine.engine import SHARED

FIXTURES = json.loads((SHARED / "fixtures.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((SHARED / "expected.json").read_text(encoding="utf-8"))
CASES = list(zip(FIXTURES, EXPECTED, strict=True))


def text_of(fixture: dict) -> str:
    if "sample" in fixture:
        return (SHARED / fixture["sample"]).read_text(encoding="utf-8")
    return fixture["text"]


@pytest.mark.parametrize(("fixture", "expected"), CASES, ids=[f["name"] for f in FIXTURES])
def test_same_answer_as_the_browser(fixture, expected):
    result = read_text(text_of(fixture))
    assert result["clauses"] == expected["clauses"]
    reading, wanted = result["reading"], expected["reading"]
    assert reading["numbers"] == wanted["numbers"]
    assert reading["facts"] == wanted["facts"]
    for mine, theirs in zip(reading["rooms"], wanted["rooms"], strict=True):
        assert mine == theirs
    assert reading == wanted


@pytest.mark.parametrize(("fixture", "expected"), CASES, ids=[f["name"] for f in FIXTURES])
def test_same_costs_as_the_browser(fixture, expected):
    numbers = read_text(text_of(fixture))["reading"]["numbers"]
    assert move_in_cost(numbers) == expected["moveIn"]
    for case in expected["leave"]:
        mine = leave_cost(numbers, case["month"], case["notice"])
        assert {"month": case["month"], "notice": case["notice"], **mine} == case


@pytest.mark.parametrize("fixture", FIXTURES, ids=[f["name"] for f in FIXTURES])
def test_matches_what_a_person_reads(fixture):
    reading = read_text(text_of(fixture))["reading"]
    for key, value in fixture["truth"]["numbers"].items():
        assert reading["numbers"][key] == value, key
    for key in fixture["truth"].get("absent", []):
        assert key not in reading["numbers"]
    verdicts = {r["id"]: r["verdict"] for r in reading["rooms"]}
    for key, value in fixture["truth"]["verdicts"].items():
        assert verdicts[key] == value, key


def test_shared_files_have_not_drifted():
    original = Path(__file__).parents[2] / "frontend" / "src" / "shared"
    if not original.exists():
        pytest.skip("frontend is not next to this package")
    for path in original.iterdir():
        assert (SHARED / path.name).read_bytes() == path.read_bytes(), path.name
