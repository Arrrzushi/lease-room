"""Room's server. Optional: the site reads agreements in the browser without it.

It keeps nothing. Each request carries the agreement it is about, so any copy of
the server can answer any request. The only thing in memory is a count of recent
questions, and that is lost when a copy stops.
"""

from __future__ import annotations

import hashlib
import logging
import os
import secrets
import time
import traceback
from collections import deque
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from room_engine import move_in_cost, read_text
from room_engine.files import CannotRead, read_file
from room_rag import Answerer, CannotAnswer

MAX_TEXT = 200_000
MAX_FILE = 4 * 1024 * 1024  # Vercel refuses a request over 4.5 MB before it gets here.
ASKS_PER_HOUR = int(os.getenv("ROOM_ASKS_PER_HOUR") or 100)
ASKS_PER_VISITOR = int(os.getenv("ROOM_ASKS_PER_VISITOR_HOUR") or 20)
ORIGINS = [o.strip() for o in (os.getenv("ROOM_ALLOWED_ORIGINS") or "http://localhost:5173,http://localhost:3000").split(",") if o.strip() not in ("", "*")]

log = logging.getLogger("room")

app = FastAPI(title="Room", summary="Reads a rental agreement clause by clause.")
api = APIRouter()


@app.middleware("http")
async def plain_errors(request: Request, call_next):
    """Turns a crash into a plain message. Only the place it happened is logged, because the error itself may quote the agreement."""
    try:
        return await call_next(request)
    except Exception as e:
        log.error("%s in %s\n%s", type(e).__name__, request.url.path, "".join(traceback.format_tb(e.__traceback__)[-4:]))
        return JSONResponse({"detail": "Something went wrong on the server. Reading the plan still works."}, 500)


app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

_answerer = Answerer.from_env()
_asked: deque[tuple[float, str]] = deque()
_salt = secrets.token_bytes(16)


def answerer() -> Answerer | None:
    return _answerer


def visitor(request: Request) -> str:
    """A hash of the address with a salt that only this copy of the server knows, kept in memory for an hour."""
    # Vercel writes this header itself and drops what a visitor sends. Anywhere else it could be made up.
    given = request.headers.get("x-vercel-forwarded-for") if os.getenv("VERCEL") else None
    address = (given or (request.client.host if request.client else "")).split(",")[0].strip()
    return hashlib.sha256(_salt + address.encode()).hexdigest()


def allow_one_more(request: Request) -> None:
    """An hourly limit for each visitor and for everybody. Each copy of the server counts for itself.

    Across copies, the limit for each visitor is a rule in the host's firewall, and the last word is the model key's own free allowance.
    """
    now, who = time.monotonic(), visitor(request)
    while _asked and now - _asked[0][0] > 3600:
        _asked.popleft()
    if sum(w == who for _, w in _asked) >= ASKS_PER_VISITOR:
        raise HTTPException(429, "You have asked a lot of questions this hour. Try again later. Reading the plan still works.")
    if len(_asked) >= ASKS_PER_HOUR:
        raise HTTPException(429, "Too many questions this hour. Reading the plan still works.")
    _asked.append((now, who))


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


@api.get("/health")
def health(answers: Annotated[Answerer | None, Depends(answerer)]) -> dict:
    return {"ok": True, "ask": answers is not None}


@api.post("/read")
def read(body: ReadIn) -> dict:
    return _reading(body.text)


@api.post("/read/file")
def read_upload(file: UploadFile) -> dict:
    data = file.file.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise HTTPException(413, "This file is over 4 MB.")
    try:
        text = read_file(file.filename or "", data)
    except CannotRead as e:
        raise HTTPException(422, str(e)) from e
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "This agreement is too long to read in one go.")
    return _reading(text)


@api.post("/ask")
async def ask(body: AskIn, request: Request, answers: Annotated[Answerer | None, Depends(answerer)]) -> dict:
    if answers is None:
        raise HTTPException(503, "This server has no model key, so it cannot answer questions.")
    if sum(len(c.text) for c in body.clauses) > MAX_TEXT:
        raise HTTPException(413, "This agreement is too long to read in one go.")
    allow_one_more(request)
    try:
        return await answers.answer(body.question, [c.model_dump() for c in body.clauses], body.language)
    except CannotAnswer as e:
        raise HTTPException(502, str(e)) from e


# On Vercel the site and the server share one address, and everything under /api comes here with its path unchanged.
app.include_router(api)
app.include_router(api, prefix="/api", include_in_schema=False)
