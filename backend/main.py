"""Room's server. Optional: the site reads agreements in the browser without it.

It keeps nothing. Each request carries the agreement it is about, and the
answer is the only thing that leaves.
"""

from __future__ import annotations

import os
import time
from collections import deque
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from room_engine import move_in_cost, read_text
from room_engine.files import CannotRead, read_file
from room_rag import Answerer, CannotAnswer

MAX_TEXT = 200_000
MAX_FILE = 10 * 1024 * 1024
ASKS_PER_HOUR = int(os.getenv("ROOM_ASKS_PER_HOUR") or 200)

app = FastAPI(title="Room", summary="Reads a rental agreement clause by clause.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in (os.getenv("ROOM_ALLOWED_ORIGINS") or "http://localhost:5173,http://localhost:3000").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

_answerer = Answerer.from_env()
_asked: deque[float] = deque()


def answerer() -> Answerer | None:
    return _answerer


def allow_one_more() -> None:
    """One hourly limit for the whole server, so a busy day cannot run up the key's bill. No visitor is tracked."""
    now = time.monotonic()
    while _asked and now - _asked[0] > 3600:
        _asked.popleft()
    if len(_asked) >= ASKS_PER_HOUR:
        raise HTTPException(429, "Too many questions this hour. Reading the plan still works.")
    _asked.append(now)


class ClauseIn(BaseModel):
    id: str = Field(max_length=40)
    number: str = Field(max_length=40)
    heading: str = Field(max_length=400)
    text: str = Field(max_length=20_000)
    kind: Literal["preamble", "clause", "signature"]


class ReadIn(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT)


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=400)
    clauses: list[ClauseIn] = Field(min_length=1, max_length=300)
    language: Literal["en", "hi"] = "en"


def _reading(text: str) -> dict:
    result = read_text(text)
    return {**result, "moveIn": move_in_cost(result["reading"]["numbers"])}


@app.get("/health")
def health(answers: Annotated[Answerer | None, Depends(answerer)]) -> dict:
    return {"ok": True, "ask": answers is not None}


@app.post("/read")
def read(body: ReadIn) -> dict:
    return _reading(body.text)


@app.post("/read/file")
def read_upload(file: UploadFile) -> dict:
    data = file.file.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise HTTPException(413, "This file is over 10 MB.")
    try:
        text = read_file(file.filename or "", data)
    except CannotRead as e:
        raise HTTPException(422, str(e)) from e
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "This agreement is too long to read in one go.")
    return _reading(text)


@app.post("/ask")
async def ask(body: AskIn, answers: Annotated[Answerer | None, Depends(answerer)]) -> dict:
    if answers is None:
        raise HTTPException(503, "This server has no model key, so it cannot answer questions.")
    if sum(len(c.text) for c in body.clauses) > MAX_TEXT:
        raise HTTPException(413, "This agreement is too long to read in one go.")
    allow_one_more()
    try:
        return await answers.answer(body.question, [c.model_dump() for c in body.clauses], body.language)
    except CannotAnswer as e:
        raise HTTPException(502, str(e)) from e
