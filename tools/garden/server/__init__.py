"""Compatibility import for existing rule tests; production code has one owner."""
from pathlib import Path
__path__ = [str(Path(__file__).resolve().parents[3] / "backend/src/wellness_backend/herb_garden")]
