"""Lossless inventory aliases; saved quotes and processing clocks are retained."""
import json
from pathlib import Path

MATERIAL_RULES = json.loads(Path(__file__).with_name("material-rules.json").read_text())


def canonical_item_id(item):
    return MATERIAL_RULES["aliases"].get(item, item)


def _combine(bag):
    if bag is None:
        return
    for old, current in MATERIAL_RULES["aliases"].items():
        if old in bag:
            bag[current] = bag.get(current, 0) + bag.pop(old)


def normalize_material_state(state):
    _combine(state.get("items"))
    _combine(state.get("reserved"))
    for offer in state.get("clinicOrders", {}).get("offers", []):
        _combine(offer.get("needs"))
    state["materialRevision"] = MATERIAL_RULES["revision"]
    return state
