"""Shared test setup.

Guests prove who they are with a private per-browser key (app.you.guest_key_ok). Most tests are about other
things and send only X-User, so the key check is relaxed for them; tests/test_guest_key.py covers the check.
"""

import pytest


@pytest.fixture(autouse=True)
def _relax_guest_keys(request, monkeypatch):
    if request.node.get_closest_marker("guest_keys"):
        return
    from app import you

    monkeypatch.setattr(you, "guest_key_ok", lambda guest_id, key, register=True: True)


def pytest_configure(config):
    config.addinivalue_line("markers", "guest_keys: run with the real guest-key check")
