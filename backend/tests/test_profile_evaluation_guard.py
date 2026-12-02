"""The optional evaluation must not silently read credentials or exceed a budget."""

import json
import runpy
from pathlib import Path
from types import SimpleNamespace

import pytest

from wellness_backend import config
from wellness_backend.providers import ProviderError

SCRIPT = Path(__file__).parents[1] / "tools/evaluate-profile-tcm.py"


def forbidden(*args, **kwargs):
    pytest.fail("Unapproved configuration or model access.")


def test_evaluation_defaults_to_a_credential_free_dry_run(monkeypatch, capsys):
    monkeypatch.setattr(config, "load_settings", forbidden)
    monkeypatch.setattr("sys.argv", [str(SCRIPT)])
    runpy.run_path(str(SCRIPT), run_name="__main__")
    result = json.loads(capsys.readouterr().out)
    assert result["dryRun"] is True and result["plannedCalls"] == 8
    assert result["ceiling"] == 12


def test_existing_exhausted_budget_cannot_be_reset_by_restarting_evaluation(tmp_path):
    namespace = runpy.run_path(str(SCRIPT))
    ledger = tmp_path / "budget.json"
    ledger.write_text('{"usedCalls":12,"limit":12}')
    provider = namespace["BoundedProvider"](SimpleNamespace(chat=forbidden), tmp_path)
    with pytest.raises(RuntimeError, match="ceiling"):
        provider.chat([])
    assert json.loads(ledger.read_text())["usedCalls"] == 12


def test_failed_network_call_consumes_budget_without_capturing_exception_body(tmp_path):
    namespace = runpy.run_path(str(SCRIPT))

    def fail(*args, **kwargs):
        raise ProviderError("Do not capture this upstream body.", code="connection")

    provider = namespace["BoundedProvider"](SimpleNamespace(chat=fail), tmp_path)
    with pytest.raises(ProviderError):
        provider.chat([{"role": "user", "content": "Synthetic input."}])
    assert json.loads((tmp_path / "budget.json").read_text())["usedCalls"] == 1
    capture = (tmp_path / "synthetic-call-01.json").read_text()
    assert "upstream body" not in capture
    assert json.loads(capture)["error"]["code"] == "connection"
