import io
import json

import pytest
from docx import Document
from fastapi.testclient import TestClient

import main
from room_engine.engine import SHARED
from room_rag import Answerer

TEXT = (SHARED / "sample-rough.txt").read_text(encoding="utf-8")


@pytest.fixture
def client(monkeypatch):
    main._asked.clear()
    main.app.dependency_overrides[main.answerer] = lambda: None
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def with_model():
    async def complete(_instructions, _message):
        return json.dumps({"found": True, "answer": "You do.", "quotes": [{"clause": "", "text": "The Tenant shall bear the cost of all repairs"}]})

    main.app.dependency_overrides[main.answerer] = lambda: Answerer(complete)


def test_health_says_whether_it_can_answer(client):
    assert client.get("/health").json() == {"ok": True, "ask": False}
    with_model()
    assert client.get("/health").json()["ask"] is True


def test_reads_text(client):
    body = client.post("/read", json={"text": TEXT}).json()
    assert body["reading"]["numbers"]["rent"] == 32000
    assert body["moveIn"]["total"] == 352000


def test_reads_a_word_file(client):
    doc = Document()
    for line in TEXT.split("\n"):
        doc.add_paragraph(line)
    out = io.BytesIO()
    doc.save(out)
    body = client.post("/read/file", files={"file": ("lease.docx", out.getvalue())}).json()
    assert body["reading"]["numbers"]["depositMonths"] == 10


@pytest.mark.parametrize(
    ("name", "data", "says"),
    [
        ("photo.jpg", b"\xff\xd8\xff", "PDF, Word"),
        ("empty.txt", b"hi", "no text"),
        ("broken.pdf", b"%PDF-1.7 nothing here", "could not be opened"),
        ("broken.docx", b"not a zip", "could not be opened"),
    ],
)
def test_says_why_a_file_cannot_be_read(client, name, data, says):
    r = client.post("/read/file", files={"file": (name, data)})
    assert r.status_code == 422
    assert says in r.json()["detail"]


def test_ask_needs_a_key(client):
    clauses = client.post("/read", json={"text": TEXT}).json()["clauses"]
    assert client.post("/ask", json={"question": "Who pays for repairs?", "clauses": clauses}).status_code == 503
    with_model()
    body = client.post("/ask", json={"question": "Who pays for repairs?", "clauses": clauses}).json()
    assert body["answer"] == "You do."
    assert body["quotes"][0]["clause"] == next(c["id"] for c in clauses if c["number"] == "6")


def test_stops_at_the_hourly_limit(client, monkeypatch):
    with_model()
    monkeypatch.setattr(main, "ASKS_PER_HOUR", 1)
    clauses = client.post("/read", json={"text": TEXT}).json()["clauses"]
    ask = {"question": "Who pays for repairs?", "clauses": clauses}
    assert client.post("/ask", json=ask).status_code == 200
    assert client.post("/ask", json=ask).status_code == 429


def test_only_listed_sites_may_call(client):
    stranger = client.get("/health", headers={"Origin": "https://elsewhere.example"})
    assert "access-control-allow-origin" not in stranger.headers
    ours = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert ours.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "access-control-allow-credentials" not in ours.headers


def test_there_is_no_way_to_set_a_key(client):
    paths = set(client.get("/openapi.json").json()["paths"])
    assert paths == {"/health", "/read", "/read/file", "/ask"}


def test_each_visitor_has_a_limit(client, monkeypatch):
    with_model()
    monkeypatch.setattr(main, "ASKS_PER_VISITOR", 1)
    monkeypatch.setenv("VERCEL", "1")
    clauses = client.post("/read", json={"text": TEXT}).json()["clauses"]
    ask = {"question": "Who pays for repairs?", "clauses": clauses}
    statuses = [client.post("/ask", json=ask, headers={"X-Vercel-Forwarded-For": ip}).status_code for ip in ("1.1.1.1", "1.1.1.1", "2.2.2.2")]
    assert statuses == [200, 429, 200]


def test_a_made_up_address_does_not_help_outside_vercel(client, monkeypatch):
    with_model()
    monkeypatch.setattr(main, "ASKS_PER_VISITOR", 1)
    monkeypatch.delenv("VERCEL", raising=False)
    clauses = client.post("/read", json={"text": TEXT}).json()["clauses"]
    ask = {"question": "Who pays for repairs?", "clauses": clauses}
    assert [client.post("/ask", json=ask, headers={"X-Vercel-Forwarded-For": ip}).status_code for ip in ("1.1.1.1", "2.2.2.2")] == [200, 429]


def test_the_same_routes_answer_under_api(client):
    assert client.get("/api/health").json() == {"ok": True, "ask": False}
    assert client.post("/api/read", json={"text": TEXT}).json()["moveIn"]["total"] == 352000


def test_a_crash_is_plain_and_the_log_does_not_quote(client, caplog):
    async def complete(_instructions, message):
        raise RuntimeError(message)

    main.app.dependency_overrides[main.answerer] = lambda: Answerer(complete)
    clauses = client.post("/read", json={"text": TEXT}).json()["clauses"]
    r = client.post("/ask", json={"question": "Who pays for repairs?", "clauses": clauses})
    assert r.status_code == 500 and "went wrong" in r.json()["detail"]
    assert "RuntimeError" in caplog.text and "Tenant" not in caplog.text
