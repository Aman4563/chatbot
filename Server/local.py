# local.py
"""Chat with models that run on this computer through Ollama. No API key needed."""
import json
import os
from typing import Dict, Generator, List, NamedTuple

import httpx

from model import SYSTEM_INSTRUCTION, process_document_for_gemini
from schemas import ChatRequest, FileData

PREFIX = "local/"
FAILED_MESSAGE = "The local model could not finish the reply. The server log has the details."

transport = None  # Tests replace this with a stand-in for Ollama.
_capabilities: Dict[str, List[str]] = {}


class LocalModelError(Exception):
    """The message is safe to show in the browser."""


class LocalModel(NamedTuple):
    name: str
    vision: bool


def is_local(model_name: str) -> bool:
    return (model_name or "").startswith(PREFIX)


def _client(read_timeout: float) -> httpx.Client:
    return httpx.Client(
        base_url=os.getenv("OLLAMA_BASE_URL") or "http://127.0.0.1:11434",
        timeout=httpx.Timeout(read_timeout, connect=2),
        transport=transport,
    )


def _show(client: httpx.Client, name: str) -> List[str]:
    response = client.post("/api/show", json={"model": name})
    response.raise_for_status()
    return response.json().get("capabilities", [])


def list_local_models() -> List[LocalModel]:
    """Installed chat models, or an empty list when Ollama is not running."""
    found = []
    try:
        with _client(3) as client:
            response = client.get("/api/tags")
            response.raise_for_status()
            for entry in response.json().get("models", []):
                # Ollama also lists cloud models, which would send the chat elsewhere.
                if entry.get("remote_host"):
                    continue
                key = entry["name"] + entry.get("digest", "")
                if key not in _capabilities:
                    _capabilities[key] = _show(client, entry["name"])
                if "completion" in _capabilities[key]:
                    found.append(LocalModel(entry["name"], "vision" in _capabilities[key]))
    except (httpx.HTTPError, ValueError, KeyError) as e:
        if not isinstance(e, httpx.ConnectError):
            print(f"Could not list local models: {e}")
        return []
    return found


def _message(role: str, text: str, files: List[FileData]) -> Dict:
    parts = [text] if text else []
    images = []
    for file in files:
        if file.mime_type.startswith("image/"):
            images.append(file.data)
        else:
            parts.append(process_document_for_gemini(file))
    message = {"role": role, "content": "\n\n".join(parts)}
    if images:
        message["images"] = images
    return message


def stream_local_reply(payload: ChatRequest) -> Generator[str, None, None]:
    name = payload.model_name[len(PREFIX):]
    messages = [{"role": "system", "content": SYSTEM_INSTRUCTION}]
    messages += [_message("user" if m.role == "user" else "assistant", m.content, m.files) for m in payload.history]
    messages.append(_message("user", payload.message.text, payload.message.files))

    try:
        # Loading a model for the first time can take minutes.
        with _client(300) as client:
            capabilities = _show(client, name)
            if any("images" in m for m in messages) and "vision" not in capabilities:
                raise LocalModelError(f"{name} cannot read pictures. Pick a model that can, or start a new chat without the picture.")
            body = {
                "model": name,
                "messages": messages,
                "stream": True,
                "options": {"num_ctx": int(os.getenv("OLLAMA_NUM_CTX") or 8192)},
            }
            if "thinking" in capabilities:
                body["think"] = False
            with client.stream("POST", "/api/chat", json=body) as response:
                response.raise_for_status()
                for line in response.iter_lines():
                    if not line:
                        continue
                    event = json.loads(line)
                    if "error" in event:
                        raise ValueError(event["error"])
                    text = event.get("message", {}).get("content")
                    if text:
                        yield text
                    if event.get("done"):
                        return
            raise ValueError("The stream ended early")
    except httpx.ConnectError as e:
        print(f"Cannot reach Ollama: {e}")
        raise LocalModelError("Ollama is not running. Start it, or pick another model.") from e
    except httpx.HTTPStatusError as e:
        print(f"Ollama request failed: {e}")
        if e.response.status_code == 404:
            raise LocalModelError(f"{name} is not installed. Run: ollama pull {name}") from e
        raise LocalModelError(FAILED_MESSAGE) from e
    except (httpx.HTTPError, ValueError) as e:
        print(f"Local model failed: {e}")
        raise LocalModelError(FAILED_MESSAGE) from e
