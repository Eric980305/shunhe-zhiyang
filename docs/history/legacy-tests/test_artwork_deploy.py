"""Exercise guarded image deployment entirely under a disposable directory."""

import importlib.util
from pathlib import Path
import subprocess

import pytest

GAME = Path(__file__).parents[1]


def module(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def fixture(tmp_path, monkeypatch):
    remote = module("garden_art_installer", GAME / "cloud-assets/install.py")
    deploy = module("garden_art_deployer", GAME / "deploy-artwork.py")
    config = tmp_path / "etc/caddy"
    config.mkdir(parents=True)
    base = (GAME.parents[1] / "ops/clinic-assets/shzy-assets.caddy").read_bytes()
    (config / "shzy-assets.caddy").write_bytes(base)
    main = b"health.linkwise.site {\n import /etc/caddy/shzy-assets.caddy\n reverse_proxy 127.0.0.1:18085\n}\n"
    (config / "Caddyfile").write_bytes(main)
    monkeypatch.setattr(remote, "Path", lambda value: tmp_path / str(value).lstrip("/"))
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        return subprocess.CompletedProcess(command, 0, b"", b"")

    monkeypatch.setattr(remote.subprocess, "run", run)
    return remote, deploy.bundle(), config, base, main, calls


def test_deployment_adds_only_exact_game_routes_and_preserves_existing_proxy(
    tmp_path, monkeypatch
):
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    result = remote.install(payload)
    assert result["installed"] and result["reloaded"]
    text = (config / "shzy-assets.caddy").read_text()
    assert "@clinic_portrait" in text and "respond 404" in text
    assert text.count("path /app-assets/herb-garden/") == 14
    assert "path /app-assets/herb-garden/*" not in text
    assert (config / "Caddyfile").read_bytes() == main
    assert len(list((tmp_path / "var/lib/shzy-assets/herb-garden").iterdir())) == 16
    assert all("18085" not in " ".join(command) for command in calls)
    assert remote.install(payload)["reloaded"] is False


def test_replaced_vegetation_preserves_all_old_immutable_urls_and_files(tmp_path, monkeypatch):
    import io, json, tarfile
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
        files = {entry.name: archive.extractfile(entry).read() for entry in archive.getmembers()}
    current, retired = json.loads(files["manifest.json"]), json.loads(files["retired-manifest.json"])
    previous = {key: value for key, value in {**current, **retired}.items() if key != "worldEnglish"}
    old_files = {"manifest.json": json.dumps(previous).encode(), "base.caddy": files["base.caddy"]}
    old_files.update({item["filename"]: files[item["filename"]] for item in previous.values()})
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, data in old_files.items():
            entry = tarfile.TarInfo(name); entry.size = len(data)
            archive.addfile(entry, io.BytesIO(data))
    assert remote.install(buffer.getvalue())["installed"]
    assert remote.install(payload)["reloaded"]
    fragment = (config / "shzy-assets.caddy").read_text()
    for item in [*previous.values(), *current.values()]:
        assert '/app-assets/herb-garden/' + item["filename"] in fragment
        assert (tmp_path / "var/lib/shzy-assets/herb-garden" / item["filename"]).read_bytes() == files[item["filename"]]
    assert remote.install(payload)["reloaded"] is False
    assert (config / "Caddyfile").read_bytes() == main


def test_unknown_live_handler_is_never_overwritten(tmp_path, monkeypatch):
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    (config / "shzy-assets.caddy").write_bytes(base + b"# Other authorized change\n")
    with pytest.raises(RuntimeError, match="drifted"):
        remote.install(payload)
    assert not calls
    assert not (tmp_path / "var/lib/shzy-assets/herb-garden").exists()


@pytest.mark.parametrize("failure", ["validate", "reload"])
def test_validation_or_reload_failure_preserves_previous_routing(
    tmp_path, monkeypatch, failure
):
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    failed = False

    def run(command, **kwargs):
        nonlocal failed
        if failure in command and not failed:
            failed = True
            raise subprocess.CalledProcessError(1, command)
        return subprocess.CompletedProcess(command, 0, b"", b"")

    monkeypatch.setattr(remote.subprocess, "run", run)
    with pytest.raises(subprocess.CalledProcessError):
        remote.install(payload)
    assert (config / "shzy-assets.caddy").read_bytes() == base
    assert (config / "Caddyfile").read_bytes() == main
    assert not list(config.glob("*candidate*"))


@pytest.mark.parametrize("legacy_keys", [("scene", "sprites"), ("scene", "sprites", "world", "icons", "ground"), ("scene", "sprites", "world", "icons", "ground", "pharmacyPanels", "pharmacyControls"), ("scene", "sprites", "world", "icons", "ground", "pharmacyPanels", "pharmacyControls", "materials"), ("scene", "sprites", "world", "icons", "ground", "pharmacyPanels", "pharmacyControls", "materials", "tiers"), ("scene", "sprites", "world", "icons", "ground", "pharmacyPanels", "pharmacyControls", "materials", "tiers", "visitors")])
def test_existing_asset_handler_upgrades_without_losing_old_urls(tmp_path, monkeypatch, legacy_keys):
    import io, json, tarfile
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
        files = {item.name: archive.extractfile(item).read() for item in archive.getmembers()}
    manifest = json.loads(files["manifest.json"])
    legacy = {key: manifest[key] for key in legacy_keys}
    selected = {"manifest.json": json.dumps(legacy).encode(), "base.caddy": files["base.caddy"]}
    selected.update({item["filename"]: files[item["filename"]] for item in legacy.values()})
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, data in selected.items():
            entry = tarfile.TarInfo(name); entry.size = len(data)
            archive.addfile(entry, io.BytesIO(data))
    assert remote.install(buffer.getvalue())["installed"]
    old_text = (config / "shzy-assets.caddy").read_text()
    assert old_text.count("path /app-assets/herb-garden/") == len(legacy_keys)
    assert remote.install(payload)["installed"]
    new_text = (config / "shzy-assets.caddy").read_text()
    assert new_text.count("path /app-assets/herb-garden/") == 14
    for item in legacy.values():
        assert item["filename"] in new_text
    assert (config / "Caddyfile").read_bytes() == main


def test_english_asset_extends_live_chinese_handler_without_changing_existing_files(tmp_path, monkeypatch):
    import io, json, tarfile
    remote, payload, config, base, main, calls = fixture(tmp_path, monkeypatch)
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
        files = {entry.name: archive.extractfile(entry).read() for entry in archive.getmembers()}
    all_assets = json.loads(files["manifest.json"])
    chinese = {key: value for key, value in all_assets.items() if key != "worldEnglish"}
    retired = json.loads(files["retired-manifest.json"])
    old_files = {"manifest.json": json.dumps(chinese).encode(), "retired-manifest.json": files["retired-manifest.json"], "base.caddy": files["base.caddy"]}
    old_files.update({item["filename"]: files[item["filename"]] for item in [*chinese.values(), *retired.values()]})
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, data in old_files.items():
            entry = tarfile.TarInfo(name); entry.size = len(data)
            archive.addfile(entry, io.BytesIO(data))
    assert remote.install(buffer.getvalue())["installed"]
    before = (config / "shzy-assets.caddy").read_text()
    assert before.count("path /app-assets/herb-garden/") == 13
    assert remote.install(payload)["reloaded"]
    after = (config / "shzy-assets.caddy").read_text()
    assert all(line in after for line in before.splitlines())
    for item in [*chinese.values(), *retired.values()]:
        assert (tmp_path / "var/lib/shzy-assets/herb-garden" / item["filename"]).read_bytes() == files[item["filename"]]
    assert (config / "Caddyfile").read_bytes() == main
