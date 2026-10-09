import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from aidcare_pipeline.v1.app import create_app
from aidcare_pipeline.v1.config import Settings
from aidcare_pipeline.v1.security import sign

REPO = Path(__file__).resolve().parents[4]
KEY = "unit-test-internal-key-12345"


@pytest.fixture(scope="session")
def settings():
    return Settings(env="test", provider_mode="fake", internal_key=KEY)


@pytest.fixture(scope="session")
def app(settings):
    return create_app(settings)


class Api:
    def __init__(self, client): self.c = client
    def post(self, path, json=None, files=None, data=None, sign_it=True, headers=None):
        h = {**(sign(KEY, path) if sign_it else {}), **(headers or {})}
        return self.c.post(path, json=json, files=files, data=data, headers=h)
    def get(self, path, sign_it=True):
        return self.c.get(path, headers=sign(KEY, path) if sign_it else {})


@pytest.fixture()
def api(app):
    return Api(TestClient(app))


def schema(name: str) -> dict:
    return json.loads((REPO / "packages/contracts/schemas" / f"{name}.schema.json").read_text())


def req(text, lang="en", **kw):
    return {"text": text, "language_setting": lang, "history": [], "patient_context": None, "document_snippets": [], "manual_context": None, **kw}
