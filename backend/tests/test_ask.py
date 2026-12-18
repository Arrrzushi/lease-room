"""Retrieval and answers, with a stand-in for the model."""

import asyncio
import json

import pytest

from room_engine import read_text
from room_engine.engine import SHARED
from room_rag import Answerer, CannotAnswer, ClauseIndex
from room_rag import index as index_module

ROUGH = read_text((SHARED / "sample-rough.txt").read_text(encoding="utf-8"))["clauses"]


def model(**said):
    async def complete(_instructions, message):
        complete.message = message
        return json.dumps({"found": True, "answer": "", "quotes": [], **said})

    return complete


@pytest.mark.parametrize("engine", ["faiss", "numpy"])
@pytest.mark.parametrize(
    ("question", "number"),
    [
        ("Can my parents stay for a week?", "7"),
        ("Who pays if the geyser breaks?", "6"),
        ("What if I have to leave early?", "4"),
        ("When do I get my deposit back?", "3"),
        ("Can the landlord walk in without telling me?", "8"),
        ("Do I pay for painting when I move out?", "9"),
    ],
)
def test_finds_the_right_clause(question, number, engine, monkeypatch):
    if engine == "numpy":
        monkeypatch.setattr(index_module, "faiss", None)
    elif index_module.faiss is None:
        pytest.skip("faiss has no wheel here")
    near = asyncio.run(ClauseIndex(ROUGH).find(question))
    assert near[0]["number"] == number


def test_uses_an_embedding_model_when_given_one():
    async def embed(texts):
        return [[1.0, 0.0] if "guest" in t.lower() else [0.0, 1.0] for t in texts]

    near = asyncio.run(ClauseIndex(ROUGH, embed).find("a guest"))
    assert near[0]["number"] == "7"


def test_quotes_are_copied_from_the_clause():
    clause = next(c for c in ROUGH if c["number"] == "7")
    complete = model(answer="Ask first.", quotes=[{"clause": clause["id"], "text": "no guest  shall stay overnight"}])
    said = asyncio.run(Answerer(complete).answer("Can my parents stay?", ROUGH))
    assert said["quotes"] == [{"clause": clause["id"], "text": "No guest shall stay overnight"}]
    assert clause["text"] in complete.message


def test_a_quote_under_the_wrong_clause_is_refiled():
    clause = next(c for c in ROUGH if c["number"] == "7")
    complete = model(answer="Ask first.", quotes=[{"clause": "nope", "text": "No guest shall stay overnight"}])
    assert asyncio.run(Answerer(complete).answer("Can my parents stay?", ROUGH))["quotes"][0]["clause"] == clause["id"]


def test_an_invented_quote_is_not_shown():
    complete = model(answer="Guests are welcome.", quotes=[{"clause": "7", "text": "Guests are always welcome"}])
    with pytest.raises(CannotAnswer):
        asyncio.run(Answerer(complete).answer("Can my parents stay?", ROUGH))


def test_says_so_when_the_agreement_is_silent():
    said = asyncio.run(Answerer(model(found=False)).answer("Is there a parking space?", ROUGH))
    assert said["quotes"] == []
    assert "does not say" in said["answer"]


def test_unreadable_model_output_is_an_error_not_an_answer():
    async def complete(_a, _b):
        return "Sure! Here is what I think"

    with pytest.raises(CannotAnswer):
        asyncio.run(Answerer(complete).answer("Who pays for repairs?", ROUGH))
