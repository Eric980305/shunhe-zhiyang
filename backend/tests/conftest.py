"""Offline imports use disposable state; live calls require explicit opt-in."""

from pathlib import Path
from tempfile import TemporaryDirectory

import pytest


def pytest_sessionstart(session):
    # main exposes an ASGI app at import time; test collection must not open .env
    # or initialize/migrate the production account and conversation database.
    from wellness_backend import config

    directory = TemporaryDirectory(prefix="wellness-test-import-")
    session.config.add_cleanup(directory.cleanup)
    original = config.load_settings
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(
            config,
            "load_settings",
            lambda: config.Settings(project_root=Path(directory.name)),
        )
        # Import-time app construction must not probe the real Qdrant server or
        # inherit a workstation proxy. Individual tests supply their own stores.
        from wellness_backend import rag
        real_client = rag.QdrantClient
        patch.setattr(rag, "QdrantClient", lambda *args, **kwargs: real_client(
            *args, **{**kwargs, "check_compatibility": False, "trust_env": False}
        ))
        from wellness_backend import main
    main.load_settings = original


def pytest_addoption(parser):
    parser.addoption(
        "--live-ai",
        action="store_true",
        default=False,
        help="Run real chat/embedding integration with disposable synthetic data.",
    )


def pytest_collection_modifyitems(config, items):
    if not config.getoption("--live-ai"):
        marker = pytest.mark.skip(reason="Real providers require --live-ai.")
        for item in items:
            if "live_ai" in item.keywords:
                item.add_marker(marker)
