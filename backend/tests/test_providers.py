"""Both providers are called with the right shape, against a local stand-in server."""

import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from room_engine import read_text
from room_engine.engine import SHARED
from room_rag import Answerer, CannotAnswer

ROUGH = read_text((SHARED / "sample-rough.txt").read_text(encoding="utf-8"))["clauses"]
SAID = json.dumps({"found": True, "answer": "You need permission.", "quotes": [{"clause": "", "text": "No guest shall stay overnight"}]})


@pytest.fixture
def provider():
    seen = {}

    class Handler(BaseHTTPRequestHandler):
        status = 200
        embed_status = 200

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            seen.update(path=self.path, body=body, key=self.headers.get("Authorization"))
            if self.path.endswith("/messages"):
                said = {"id": "m", "type": "message", "role": "assistant", "model": "x", "stop_reason": seen.get("stop", "end_turn"), "stop_sequence": None}
                said |= {"content": [{"type": "text", "text": SAID}], "usage": {"input_tokens": 1, "output_tokens": 1}}
            elif self.path.endswith("/embeddings"):
                seen["embedded"] = len(body["input"])
                # Only the clause about guests points the same way as the question, which is the last text.
                texts = [[1.0, 0.0] if "guest" in t.lower() or t == body["input"][-1] else [0.0, 1.0] for t in body["input"]]
                said = {"object": "list", "model": "x", "data": [{"object": "embedding", "index": i, "embedding": v} for i, v in enumerate(texts)]}
            else:
                choice = {"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": SAID}}
                said = {"id": "c", "object": "chat.completion", "created": 1, "model": "x", "choices": [choice]}
            out = json.dumps(said).encode()
            self.send_response(Handler.embed_status if self.path.endswith("/embeddings") else Handler.status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}", seen, Handler
    server.shutdown()
    server.server_close()


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    for service in ("GEMINI", "OPENAI", "ANTHROPIC"):
        for what in ("API_KEY", "AUTH_TOKEN", "BASE_URL", "MODEL", "EMBED_MODEL"):
            monkeypatch.delenv(f"{service}_{what}", raising=False)


def ask():
    return asyncio.run(Answerer.from_env().answer("Can my parents stay?", ROUGH))


def test_no_key_means_no_answers():
    assert Answerer.from_env() is None


def test_openai_style(provider, monkeypatch):
    url, seen, _ = provider
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setenv("OPENAI_BASE_URL", f"{url}/v1")
    assert ask()["quotes"][0]["text"] == "No guest shall stay overnight"
    assert seen["path"] == "/v1/chat/completions"
    assert seen["body"]["response_format"]["type"] == "json_schema"


def test_anthropic_style(provider, monkeypatch):
    url, seen, _ = provider
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", url)
    assert ask()["answer"] == "You need permission."
    assert seen["path"] == "/v1/messages"
    assert seen["body"]["output_config"]["format"]["type"] == "json_schema"


def test_a_refusal_is_explained(provider, monkeypatch):
    url, seen, _ = provider
    seen["stop"] = "refusal"
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", url)
    with pytest.raises(CannotAnswer, match="declined"):
        ask()


def test_a_provider_error_is_explained(provider, monkeypatch):
    url, _, handler = provider
    handler.status = 400
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setenv("OPENAI_BASE_URL", f"{url}/v1")
    with pytest.raises(CannotAnswer, match="could not be reached"):
        ask()


def test_gemini_comes_first(provider, monkeypatch):
    url, seen, _ = provider
    monkeypatch.setenv("GEMINI_API_KEY", "gemini-stand-in")
    monkeypatch.setenv("OPENAI_API_KEY", "other")
    monkeypatch.setenv("GEMINI_BASE_URL", f"{url}/v1beta/openai/")
    assert ask()["quotes"][0]["text"] == "No guest shall stay overnight"
    assert seen["path"] == "/v1beta/openai/chat/completions"
    assert seen["key"] == "Bearer gemini-stand-in"
    assert seen["body"]["model"] == "gemini-3.5-flash-lite"
    assert "embedded" not in seen


@pytest.mark.parametrize("status", [200, 429])
def test_gemini_embeddings_are_a_choice_and_may_fail(provider, monkeypatch, status):
    url, seen, handler = provider
    handler.embed_status = status
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_BASE_URL", url)
    monkeypatch.setenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
    assert ask()["answer"] == "You need permission."
    assert seen["embedded"] > 5


@pytest.mark.parametrize(("status", "says"), [(429, "free allowance"), (401, "did not accept"), (404, "not available"), (500, "could not be reached")])
def test_each_kind_of_trouble_is_explained(provider, monkeypatch, status, says):
    url, _, handler = provider
    handler.status = status
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_BASE_URL", url)
    with pytest.raises(CannotAnswer, match=says):
        ask()
