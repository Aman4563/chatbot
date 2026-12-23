import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import local
import main

client = TestClient(main.app)

MODELS = {
    "seer:4b": ["completion", "vision", "thinking"],
    "reader:1b": ["completion"],
    "embedder:1b": ["embedding"],
}


def request(text="Hello", files=(), history=(), model="local/seer:4b"):
    return {"message": {"text": text, "files": list(files)}, "history": list(history), "model_name": model}


def attachment(data, mime_type, filename):
    return {"data": base64.b64encode(data).decode(), "mime_type": mime_type, "filename": filename}


def events(response):
    return [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]


@pytest.fixture
def ollama(monkeypatch):
    """A stand-in for Ollama's HTTP API. Records the chat requests it receives."""
    sent = []
    reply = {"status": 200, "lines": [
        {"message": {"content": "Hi "}, "done": False},
        {"message": {"content": "there"}, "done": False},
        {"message": {"content": ""}, "done": True},
    ]}

    def handle(req):
        if req.url.path == "/api/tags":
            models = [{"name": name, "digest": name} for name in MODELS]
            models.append({"name": "big:cloud", "digest": "c", "remote_host": "https://ollama.com:443"})
            return httpx.Response(200, json={"models": models})
        body = json.loads(req.content)
        if req.url.path == "/api/show":
            if body["model"] not in MODELS:
                return httpx.Response(404, json={"error": "internal detail"})
            return httpx.Response(200, json={"capabilities": MODELS[body["model"]]})
        sent.append(body)
        return httpx.Response(reply["status"], text="\n".join(json.dumps(line) for line in reply["lines"]))

    monkeypatch.setattr(local, "transport", httpx.MockTransport(handle))
    return {"sent": sent, "reply": reply}


def test_models_lists_installed_models_without_a_key(ollama):
    models = client.get("/models").json()
    assert [(m["name"], m["supports_vision"]) for m in models] == [("local/seer:4b", True), ("local/reader:1b", False)]


def test_models_lists_both_kinds_with_a_key(ollama, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-placeholder")
    names = [m["name"] for m in client.get("/models").json()]
    assert len(names) == 5
    assert names[-1] == "local/reader:1b"


def test_models_without_ollama_or_key_still_lists_the_hosted_ones():
    names = [m["name"] for m in client.get("/models").json()]
    assert len(names) == 3
    assert not any(name.startswith("local/") for name in names)


def test_health_counts_local_models(ollama):
    assert client.get("/health").json()["local_models"] == 2


def test_health_without_ollama():
    assert client.get("/health").json()["local_models"] == 0


def test_chat_streams_without_a_key(ollama):
    response = client.post("/chat", json=request())
    assert response.status_code == 200
    assert events(response) == [{"chunk": "Hi "}, {"chunk": "there"}, {"done": True}]


def test_chat_sends_history_documents_and_images(ollama):
    history = [{"role": "user", "content": "First"}, {"role": "assistant", "content": "Second"}]
    files = [attachment(b"pixels", "image/png", "a.png"), attachment(b"month,sales\nJan,120\n", "text/csv", "sales.csv")]
    client.post("/chat", json=request("Third", files, history))
    body = ollama["sent"][0]
    assert body["model"] == "seer:4b"
    assert body["think"] is False
    assert [m["role"] for m in body["messages"]] == ["system", "user", "assistant", "user"]
    assert [m["content"] for m in body["messages"][1:3]] == ["First", "Second"]
    last = body["messages"][3]
    assert last["content"].startswith("Third")
    assert "120" in last["content"]
    assert last["images"] == [base64.b64encode(b"pixels").decode()]


def test_think_is_left_out_for_models_that_cannot_think(ollama):
    client.post("/chat", json=request(model="local/reader:1b"))
    assert "think" not in ollama["sent"][0]


def test_picture_for_a_text_only_model_is_explained(ollama):
    files = [attachment(b"pixels", "image/png", "a.png")]
    received = events(client.post("/chat", json=request(files=files, model="local/reader:1b")))
    assert len(received) == 1
    assert "cannot read pictures" in received[0]["error"]
    assert ollama["sent"] == []


def test_missing_model_is_explained(ollama):
    received = events(client.post("/chat", json=request(model="local/gone:1b")))
    assert "ollama pull gone:1b" in received[0]["error"]
    assert "internal detail" not in received[0]["error"]


def test_ollama_not_running_is_explained():
    received = events(client.post("/chat", json=request()))
    assert len(received) == 1
    assert "Ollama" in received[0]["error"]


@pytest.mark.parametrize("status, lines", [
    (500, [{"error": "internal detail"}]),
    (200, [{"message": {"content": "Hi"}}, {"error": "internal detail"}]),
    (200, [{"message": {"content": "Hi"}, "done": False}]),
])
def test_a_failed_reply_ends_in_an_error_without_internal_details(ollama, status, lines):
    ollama["reply"].update(status=status, lines=lines)
    received = events(client.post("/chat", json=request()))
    assert "local model" in received[-1]["error"]
    assert "internal detail" not in json.dumps(received)
