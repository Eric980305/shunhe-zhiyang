"""Versioned clinic quotes; refresh races and multi-item delivery stay atomic."""

import copy
import json
from pathlib import Path
from .garden_life import order_ingot_reward
from .growth import unlocked, record_delivery, LEGACY_ORDERS

ORDER_RULES = json.loads(Path(__file__).with_name("order-rules.json").read_text())
MAX_SAFE_INTEGER = 9007199254740991


def integer(value):
    return type(value) is int and 0 <= value <= MAX_SAFE_INTEGER


def generation(state):
    board = state.get("clinicOrders", {})
    return board.get("generation", 0) if board.get("active") and integer(board.get("generation")) else 0


def order_level(offer, items):
    return max(items[item]["unlock"] for item in offer["needs"])


def order_rarity(offer):
    if offer.get('rarity') in {'common', 'rare', 'epic'}:
        return offer['rarity']
    template_id = offer.get('templateId', offer.get('id', ''))
    if template_id.startswith('legacy-'):
        try:
            template_id = LEGACY_ORDERS[int(template_id.split('-')[1])]
        except (ValueError, IndexError):
            return 'common'
    return next((item.get('rarity', 'common') for item in ORDER_RULES['templates'] if item['id'] == template_id), 'common')


def quote(template, offer_id, items):
    return {
        "id": offer_id, "templateId": template["id"],
        **{key: copy.deepcopy(template[key]) for key in ("visitor", "name", "text", "note", "needs", "bonus", "xp")},
        "base": sum(items[item]["price"] * amount for item, amount in template["needs"].items()),
        "rarity": order_rarity(template),
    }


def current_offers(state, patients, items):
    if state.get("clinicOrders", {}).get("active"):
        return [{**copy.deepcopy(offer), 'rarity': order_rarity(offer)} for offer in state["clinicOrders"]["offers"]]
    offers = []
    for slot, counter in enumerate(state["orders"]):
        index = counter % len(patients)
        order = patients[index]
        offers.append(quote({**order, "id": f"legacy-{index}", "visitor": ORDER_RULES["legacyVisitors"][index], "needs": {order["item"]: order["count"]}}, f"legacy-{slot}-{counter}", items))
    return offers


def next_generation(state, require):
    value = generation(state)
    require(value < MAX_SAFE_INTEGER, "订单轮次已达上限，请联系支持。")
    return value + 1


def choose(state, version, slots, avoid, items, must_avoid=()):
    eligible = [template for template in ORDER_RULES["templates"] if template["id"] not in must_avoid and state["level"] >= {"common":1,"rare":5,"epic":12}[order_rarity(template)] and all(unlocked(items.get(item), state, items) for item in template["needs"])]
    tiers = ['common', 'rare', 'epic']
    other_rarities = [t.get('rarity', 'common') for t in ORDER_RULES['templates'] if t['id'] in must_avoid]
    missing = [tier for tier in tiers if tier not in other_rarities]
    used, result = set(), []
    for index, slot in enumerate(slots):
        desired = tiers[index] if len(slots) == 3 else (missing[index] if index < len(missing) else tiers[(version + slot) % 3])
        unused = [t for t in eligible if t['id'] not in used]
        preferred = [t for t in unused if order_rarity(t) == desired]
        group = preferred or unused
        fresh = [t for t in group if t['id'] not in avoid]
        pool = fresh or group
        template = pool[version % len(pool)]
        used.add(template['id'])
        result.append(quote(template, f"clinic-{version}-{slot}-{template['id']}", items))
    return result


def refresh_orders(state, observed_generation, patients, items, require):
    require(integer(observed_generation) and observed_generation == generation(state), "订单已更新，请查看新订单后再刷新。")
    version = next_generation(state, require)
    offers = choose(state, version, [0, 1, 2], [offer["templateId"] for offer in current_offers(state, patients, items)], items)
    state["clinicOrders"] = {"active": True, "generation": version, "offers": offers}
    return "已免费更换3张订单，背包和铜钱保持不变"


def spend_order_energy(state, require, now=None):
    cost = ORDER_RULES['energyCost']
    require(state['energy'] >= cost, f'体力不足，交付每张订单需消耗{cost}体力。')
    if state['energy'] == 120 and now is not None:
        state['energyAt'] = max(now, state['energyAt'])
    state['energy'] -= cost


def fulfill_order(state, offer_id, patients, items, require, payer=None, now=None):
    payer = state if payer is None else payer
    offers = current_offers(state, patients, items)
    slot = next((index for index, offer in enumerate(offers) if offer["id"] == offer_id), -1)
    require(type(offer_id) is str and slot >= 0, "订单已更新，请查看新清单。")
    offer = offers[slot]
    require(all(unlocked(items.get(item), state, items) for item in offer["needs"]), "该订单的材料或配方尚未解锁，可免费刷新。")
    for item, needed in offer["needs"].items():
        owned = payer["items"].get(item, 0)
        require(owned >= needed, f"{items[item]['name']}还差{needed - owned}份，请备齐清单后交付。")
    version = next_generation(state, require)
    others = [other["templateId"] for index, other in enumerate(offers) if index != slot]
    replacement = choose(state, version, [slot], [other["templateId"] for other in offers], items, others)[0]
    # The surrounding BEGIN IMMEDIATE transaction also protects UUID replays.
    spend_order_energy(payer, require, now)
    for item, needed in offer["needs"].items():
        payer["items"][item] -= needed
    payer["coins"] += offer["base"] + offer["bonus"]
    ingots = order_ingot_reward(offer)
    payer["ingots"] = payer.get("ingots", 0) + ingots
    payer["xp"] += offer["xp"]
    payer["fulfilled"] += 1
    if "growth" in payer:
        record_delivery(payer, offer["templateId"])
    offers[slot] = replacement
    state["clinicOrders"] = {"active": True, "generation": version, "offers": offers}
    return f"清单已交付，获得{offer['base'] + offer['bonus']}铜钱、{ingots}元宝、{offer['xp']}历练"
