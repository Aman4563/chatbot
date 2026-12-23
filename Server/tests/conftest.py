import os
import sys

import dotenv
import httpx
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

# Keep a developer's Server/.env out of the tests.
dotenv.load_dotenv = lambda *args, **kwargs: False


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)


@pytest.fixture(autouse=True)
def no_real_ollama(monkeypatch):
    import local

    def refuse(request):
        raise httpx.ConnectError("refused", request=request)

    monkeypatch.setattr(local, "transport", httpx.MockTransport(refuse))
