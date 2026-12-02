"""Scoped installer refuses drift and recovers only its own partial writes."""

import importlib.util
import json
import shutil
from pathlib import Path
from types import SimpleNamespace
from urllib.error import HTTPError

import pytest

ROOT = Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location(
    "garden_activate", ROOT / "activate-backend.py"
)
activation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activation)


@pytest.fixture
def candidate(tmp_path, monkeypatch):
    package = tmp_path / "package"
    shutil.copytree(ROOT / "backend-install", package)
    monkeypatch.setattr(activation, "PACKAGE", package)
    backend = tmp_path / "backend"
    shutil.copytree(package / "before", backend)
    (backend / "untouched.txt").write_text("keep")
    return backend, tmp_path / "receipt"


def test_read_only_review_leaves_host_unchanged(candidate):
    backend, output = candidate
    before = {
        str(p.relative_to(backend)): p.read_bytes()
        for p in backend.rglob("*")
        if p.is_file()
    }
    assert activation.activate(backend, output)["status"] == "reviewed_only"
    assert before == {
        str(p.relative_to(backend)): p.read_bytes()
        for p in backend.rglob("*")
        if p.is_file()
    }


@pytest.mark.parametrize("code", [401, 404])
def test_entry_update_requires_the_live_authenticated_onboarding_route(tmp_path, monkeypatch, code):
    import io
    package = ROOT / "backend-updates/2.2.17"
    backend = tmp_path / "host"
    shutil.copytree(package / "before", backend)
    manifest = json.loads((package / "manifest.json").read_text())
    assert len(manifest["files"]) == 2 and manifest["onboarding"]["scope"] == "account-once"
    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            if url.endswith("/onboarding"):
                assert request.method == "POST" and request.data == b"{}"
                raise HTTPError(url, code, "Synthetic status", {}, None)
            value = manifest["life"] if url.endswith("/life-rules") else manifest["shop"] if url.endswith("/shop-rules") else manifest["land"] if url.endswith("/rules") else {"status": "ok"}
            return io.BytesIO(json.dumps(value).encode())
    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(backend, tmp_path / "receipt", True, package=package, runner=lambda *a, **k: SimpleNamespace(returncode=0))
    assert report.get("liveOnboardingRouteConfirmed", False) is (code == 401)
    assert (report["status"] == "herb_garden_mounted_and_backend_reloaded") is (code == 401)


def test_garden_life_package_is_four_game_files_and_requires_exact_live_life_rules(tmp_path, monkeypatch):
    import io
    package = ROOT / "backend-updates/2.2.12"
    backend, output = tmp_path / "host", tmp_path / "receipt"
    shutil.copytree(package / "before", backend)
    accounts = backend / "data/auth.sqlite3"
    accounts.parent.mkdir(parents=True)
    accounts.write_bytes(b"existing-accounts-must-be-preserved")
    manifest = json.loads((package / "manifest.json").read_text())
    assert set(manifest["files"]) == {"src/wellness_backend/herb_garden/" + name for name in ("api.py", "store.py", "garden_life.py", "garden-life-rules.json")}
    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            value = manifest["life"] if url.endswith("/life-rules") else manifest["shop"] if url.endswith("/shop-rules") else manifest["land"] if url.endswith("/rules") else {"status": "ok"}
            return io.BytesIO(json.dumps(value).encode())
    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(backend, output, True, package=package, runner=lambda *args, **kwargs: SimpleNamespace(returncode=0))
    assert report["sourceApplied"] and report["serviceRestarted"] and report["liveLifeRulesConfirmed"]
    assert accounts.read_bytes() == b"existing-accounts-must-be-preserved"
    assert all((backend / name).read_bytes() == (package / "after" / name).read_bytes() for name in manifest["files"])


def test_clinic_orders_update_is_exactly_four_game_files_and_preserves_accounts(tmp_path, monkeypatch):
    import io

    package = ROOT / "backend-updates/2.2.10"
    backend, output = tmp_path / "host", tmp_path / "receipt"
    shutil.copytree(package / "before", backend)
    account = backend / "data/auth.sqlite3"
    account.parent.mkdir(parents=True)
    account.write_bytes(b"preserve-account-database")
    manifest = json.loads((package / "manifest.json").read_text())
    expected = {"src/wellness_backend/herb_garden/" + name for name in ("api.py", "store.py", "order_board.py", "order-rules.json")}
    assert set(manifest["files"]) == expected
    assert manifest["shop"]["orders"]["delivery"] == "all-or-nothing"
    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            value = manifest["shop"] if url.endswith("/shop-rules") else manifest["land"] if url.endswith("/rules") else {"status": "ok"}
            return io.BytesIO(json.dumps(value).encode())
    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(backend, output, True, package=package, runner=lambda *args, **kwargs: SimpleNamespace(returncode=0))
    assert report["sourceApplied"] and report["serviceRestarted"] and report["liveShopRulesConfirmed"]
    assert account.read_bytes() == b"preserve-account-database"
    assert all((backend / name).read_bytes() == (package / "after" / name).read_bytes() for name in expected)


def test_username_update_contains_only_the_two_current_game_files(tmp_path, monkeypatch):
    import io

    package = ROOT / "backend-updates/2.2.4-username"
    backend, output = tmp_path / "host", tmp_path / "receipt"
    shutil.copytree(package / "before", backend)
    unrelated = backend / "data/auth.sqlite3"
    unrelated.parent.mkdir(parents=True)
    unrelated.write_bytes(b"account-store-must-remain-untouched")
    manifest = json.loads((package / "manifest.json").read_text())
    expected = {"src/wellness_backend/herb_garden/" + name for name in ("api.py", "store.py")}
    assert set(manifest["files"]) == expected

    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            value = manifest["shop"] if url.endswith("/shop-rules") else manifest["land"] if url.endswith("/rules") else {"status": "ok"}
            return io.BytesIO(json.dumps(value).encode())

    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(
        backend, output, True, package=package,
        runner=lambda *args, **kwargs: SimpleNamespace(returncode=0),
    )
    assert report["sourceApplied"] and report["serviceRestarted"]
    assert unrelated.read_bytes() == b"account-store-must-remain-untouched"
    assert all((backend / name).read_bytes() == (package / "after" / name).read_bytes() for name in expected)


def test_economy_update_is_limited_to_two_game_files_and_checks_live_capabilities(tmp_path, monkeypatch):
    import io
    package = ROOT / "backend-updates/2.2.0"
    backend, output = tmp_path / "host", tmp_path / "receipt"
    shutil.copytree(package / "before", backend)
    (backend / "untouched.txt").write_text("keep")
    manifest = json.loads((package / "manifest.json").read_text())
    assert set(manifest["files"]) == {"src/wellness_backend/herb_garden/" + name for name in ("api.py", "store.py")}
    assert manifest["shop"]["revision"] == 2
    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            value = manifest["shop"] if url.endswith("/shop-rules") else manifest["land"] if url.endswith("/rules") else {"status": "ok"}
            return io.BytesIO(json.dumps(value).encode())
    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(backend, output, True, package=package,
                                 runner=lambda *args, **kwargs: SimpleNamespace(returncode=0))
    assert report["sourceApplied"] and report["liveShopRulesConfirmed"] and report["liveLandRulesConfirmed"]
    assert (backend / "untouched.txt").read_text() == "keep"
    for name in manifest["files"]:
        assert (backend / name).read_bytes() == (package / "after" / name).read_bytes()


def test_refuses_concurrent_host_drift(candidate):
    backend, output = candidate
    main = backend / "src/wellness_backend/main.py"
    main.write_text(main.read_text() + "\n# concurrent change\n")
    report = activation.activate(backend, output, True)
    assert report["status"] == "blocked"
    assert not report["sourceApplied"]
    assert not (backend / "src/wellness_backend/herb_garden/api.py").exists()


def test_failed_module_check_restores_only_scoped_files(candidate):
    backend, output = candidate
    before = (backend / "src/wellness_backend/main.py").read_bytes()

    def run(args, **kwargs):
        return SimpleNamespace(
            returncode=1
            if "extension_import" in str(args) or "assert callable" in str(args)
            else 0
        )

    report = activation.activate(backend, output, True, runner=run)
    assert report["status"] == "blocked"
    assert (backend / "src/wellness_backend/main.py").read_bytes() == before
    assert not (backend / "src/wellness_backend/herb_garden/api.py").exists()
    assert (backend / "untouched.txt").read_text() == "keep"


def test_installs_mount_docs_and_package_without_env_or_other_changes(
    candidate, monkeypatch
):
    backend, output = candidate

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def read(self, *args):
            return b'{"status":"ok"}'

    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/herb-garden/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            return Response()

    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(
        backend,
        output,
        True,
        runner=lambda *args, **kwargs: SimpleNamespace(returncode=0),
    )
    assert report["status"] == "herb_garden_mounted_and_backend_reloaded"
    assert (
        report["sourceApplied"]
        and report["serviceRestarted"]
        and report["liveRouteConfirmed"]
    )
    for name in json.loads((activation.PACKAGE / "manifest.json").read_text())["files"]:
        assert (backend / name).read_bytes() == (
            activation.PACKAGE / "after" / name
        ).read_bytes()
    assert (backend / "untouched.txt").read_text() == "keep"
    assert not (backend / ".env").exists()


def test_game_only_update_package_confirms_live_land_rules(tmp_path, monkeypatch):
    import io

    package = ROOT / "backend-updates/2.1.2"
    backend, output = tmp_path / "host", tmp_path / "receipt"
    shutil.copytree(package / "before", backend)
    (backend / "untouched.txt").write_text("keep")
    expected = json.loads((package / "manifest.json").read_text())["land"]

    class Opener:
        def open(self, request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            if url.endswith("/state"):
                raise HTTPError(url, 401, "Unauthorized", {}, None)
            return io.BytesIO(
                json.dumps(
                    expected if url.endswith("/rules") else {"status": "ok"}
                ).encode()
            )

    monkeypatch.setattr(activation, "build_opener", lambda *args: Opener())
    report = activation.activate(
        backend,
        output,
        True,
        runner=lambda *args, **kwargs: SimpleNamespace(returncode=0),
        package=package,
    )
    assert report["sourceApplied"] and report["serviceRestarted"]
    assert report["liveLandRulesConfirmed"]
    manifest = json.loads((package / "manifest.json").read_text())
    assert all(
        name.startswith("src/wellness_backend/herb_garden/")
        for name in manifest["files"]
    )
    assert all(
        (backend / name).read_bytes() == (package / "after" / name).read_bytes()
        for name in manifest["files"]
    )
    assert (backend / "untouched.txt").read_text() == "keep"
