"""Shared test setup: tests sign in with the dev-only X-User header (ALLOW_DEV_USER=1, see app.you)."""

import os

import pytest

os.environ["ALLOW_DEV_USER"] = "1"
# Tests never reach the real databases or Sarvam, even with a filled backend/.env (load_dotenv keeps what is set).
for _name in ("MONGODB_URI", "NEO4J_URI", "SARVAM_API_KEY"):
    os.environ[_name] = ""


def _headers(uid: str) -> dict:
    return {"X-User": uid}


@pytest.fixture
def auth_headers():
    return _headers


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app, headers=_headers("fb_test"))
