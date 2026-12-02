"""Canonical source and installed-wheel assets, without model or account reads."""

import shutil
import tomllib
from pathlib import Path

from fastapi.testclient import TestClient
from qdrant_client import QdrantClient
from test_cross_platform import FakeProvider
from test_management import managed as managed

from wellness_backend import management
from wellness_backend.config import Settings
from wellness_backend.main import create_app
from wellness_backend.rag import QdrantKnowledgeStore


def test_canonical_console_modules_and_version(managed):
    client, *_ = managed
    response = client.get("/api/v1/admin/console")
    assert response.status_code == 200
    assert 'data-theme="dark"' in response.text
    for control in ("nav-support", "nav-users", "sidebar-toggle", "detail-back"):
        assert f'id="{control}"' in response.text
    assert 'id="manage-list-toggle"' not in response.text
    assert 'id="logout" class="danger-button"' in response.text
    assert "无需单独启动" in response.text
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    version = client.get("/api/v1/admin/console/version.json")
    assert version.json() == {"version": "1.5.0"}
    assert version.headers["Cache-Control"] == "no-store"


def test_wheel_mapping_and_installed_asset_fallback(tmp_path, monkeypatch):
    backend = Path(management.__file__).resolve().parents[2]
    config = tomllib.loads((backend / "pyproject.toml").read_text())
    assert (
        config["tool"]["hatch"]["build"]["targets"]["wheel"]["force-include"][
            "admin-console/web"
        ]
        == "wellness_backend/admin"
    )
    package = tmp_path / "wheel-package" / "wellness_backend"
    shutil.copytree(backend / "admin-console/web", package / "admin")
    monkeypatch.setattr(management, "__file__", str(package / "management.py"))
    settings = Settings(project_root=tmp_path / "data-root", vector_size=3)
    provider = FakeProvider()
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    with TestClient(create_app(settings, provider=provider, store=store)) as client:
        assert (
            client.get("/api/v1/admin/console/version.json").json()["version"]
            == "1.5.0"
        )
        assert (
            client.get("/api/v1/admin/console/style.css").content
            == (package / "admin/style.css").read_bytes()
        )
        assert client.get("/api/v1/admin/users").status_code == 401
    assert provider.calls == []
