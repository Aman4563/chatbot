import json
from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import errors

import main
import model

client = TestClient(main.app)
REQUEST = {"message": {"text": "Hello", "files": []}, "history": []}


def stub_provider(monkeypatch, stream):
    fake = SimpleNamespace(models=SimpleNamespace(generate_content_stream=stream))
    monkeypatch.setenv("GEMINI_API_KEY", "test-placeholder")
    monkeypatch.setattr(model, "get_client", lambda: fake)


def events(response):
    return [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]


def test_health_reports_missing_key():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["api_key_configured"] is False


def test_health_reports_configured_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-placeholder")
    assert client.get("/health").json()["api_key_configured"] is True


def test_chat_without_key_explains_what_to_do():
    response = client.post("/chat", json=REQUEST)
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_chat_streams_reply(monkeypatch):
    stub_provider(monkeypatch, lambda **kwargs: [SimpleNamespace(text="Hi "), SimpleNamespace(text="there")])
    response = client.post("/chat", json=REQUEST)
    assert events(response) == [{"chunk": "Hi "}, {"chunk": "there"}, {"done": True}]


def test_provider_failure_is_an_error_event_without_internal_details(monkeypatch):
    def fail(**kwargs):
        raise errors.ClientError(400, {"error": {"message": "internal detail", "status": "INVALID_ARGUMENT"}})

    stub_provider(monkeypatch, fail)
    received = events(client.post("/chat", json=REQUEST))
    assert len(received) == 1
    assert "GEMINI_API_KEY" in received[0]["error"]
    assert "internal detail" not in received[0]["error"]


def test_upload_failure_hides_internal_details(monkeypatch):
    def fail(data):
        raise RuntimeError("internal detail")

    monkeypatch.setattr(main.base64, "b64encode", fail)
    response = client.post("/file/upload", files={"file": ("note.txt", b"hello", "text/plain")})
    assert response.status_code == 500
    assert "internal detail" not in response.text


def test_health_failure_hides_internal_details(monkeypatch):
    def fail():
        raise RuntimeError("internal detail")

    monkeypatch.setattr(main, "has_api_key", fail)
    response = client.get("/health")
    assert response.json()["status"] == "unhealthy"
    assert "internal detail" not in response.text
