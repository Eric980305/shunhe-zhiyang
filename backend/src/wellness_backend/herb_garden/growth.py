"""One-way study unlocks, departure comparisons and durable garden achievements."""
from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path

GROWTH_RULES = json.loads(Path(__file__).with_name('growth-rules.json').read_text())
GROWTH_CAPABILITIES = {key: GROWTH_RULES[key] for key in ('version', 'catalogVersion', 'badgeSlots')}
GROWTH_CAPABILITIES.update(badgeCount=len(GROWTH_RULES['badges']), rulesHash=hashlib.sha256(json.dumps(GROWTH_RULES, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest())
LEGACY_ORDERS = ['gather-mint', 'elder-chrys', 'pharmacy-hawthorn', 'patient-sweat', 'patient-thirst', 'patient-fatigue']
HERBS = json.loads(Path(__file__).with_name('catalog.json').read_text())['crops']
ORDERS = json.loads(Path(__file__).with_name('order-rules.json').read_text())['templates']


def unlocked(item, state, items=None, seen=None):
    if item is None:
        return False
    ingredients = item.get('ingredients', item.get('recipe'))
    if ingredients:
        if item['unlock'] > state['level'] and item.get('herbId') not in state.get('growth', {}).get('learned', []):
            return False
        seen = set(seen or ())
        if item['id'] in seen:
            return False
        seen.add(item['id'])
        return all(unlocked((items or {}).get(key), state, items, seen) for key in ingredients)
    return item['unlock'] <= state['level'] or item.get('herbId',item['id']) in state.get('growth', {}).get('learned', [])


def effective_unlocks(state, crops):
    return sorted(item['id'] for item in crops.values() if unlocked(item, state))


def ensure_growth(state, crops, now):
    if not isinstance(state.get('growth'), dict):
        state['growth'] = {
            'version': 1, 'startedAt': now, 'learned': [], 'harvests': {}, 'deliveries': {},
            'badges': {}, 'selectedBadge': '', 'notifiedUnlocks': [], 'notificationCandidates': [],
            'pendingNotice': None, 'visitId': '', 'visits': [],
            'rewardedUnlocks': sorted(item['id'] for item in crops.values() if item['unlock'] <= state['level']),
            'lastDeparture': {'at': 0, 'unlocked': sorted(item['id'] for item in crops.values() if item['unlock'] <= state['level'])},
        }
    growth = state['growth']
    for key in ('learned', 'notifiedUnlocks', 'notificationCandidates', 'rewardedUnlocks', 'visits'):
        growth.setdefault(key, [])
    for key in ('harvests', 'deliveries', 'badges'):
        growth.setdefault(key, {})
    growth.setdefault('pendingNotice', None)
    growth.setdefault('selectedBadge', '')
    growth.setdefault('visitId', '')
    growth.setdefault('lastDeparture', {'at': 0, 'unlocked': effective_unlocks(state, crops)})
    award_badges(state, now)
    return growth


def badge_progress(state, badge):
    growth = state.get('growth', {})
    kind = badge['kind']
    if kind == 'level':
        return state['level']
    if kind == 'learned':
        return len(growth.get('learned', []))
    if kind == 'harvest':
        return sum(1 for amount in growth.get('harvests', {}).values() if amount > 0)
    if kind == 'delivery':
        return state.get('fulfilled', 0)
    if kind == 'herb':
        return growth.get('harvests', {}).get(badge['target'], 0)
    if kind == 'order':
        return growth.get('deliveries', {}).get(badge['target'], 0)
    if kind == 'rarity_harvest':
        return sum(1 for item in HERBS if item.get('rarity') == badge['target'] and growth.get('harvests', {}).get(item['id'], 0) > 0)
    if kind == 'rarity_delivery':
        return sum(growth.get('deliveries', {}).get(item['id'], 0) for item in ORDERS if item.get('rarity') == badge['target'])
    return 0


def award_badges(state, now):
    growth = state['growth']
    # Historical awards stay owned; retired definitions do not issue new awards.
    for badge in GROWTH_RULES['badges']:
        if all(b['id'] in growth['badges'] for b in GROWTH_RULES['badges'] if b['kind']==badge['kind'] and b.get('rank',0)<badge.get('rank',0)) and badge_progress(state, badge) >= badge['threshold']:
            growth['badges'].setdefault(badge['id'], now)
    if growth.get('badgeHidden') is True:
        growth['selectedBadge'] = ''
    elif growth.get('selectedBadge') not in growth['badges']:
        earned = [badge for badge in GROWTH_RULES['badges'] if badge['id'] in growth['badges']]
        growth['selectedBadge'] = earned[-1]['id'] if earned else ''


def public_achievement(state):
    growth = state.get('growth', {})
    badge = next((item for item in GROWTH_RULES['badges'] + GROWTH_RULES.get('legacyBadges', []) if item['id'] == growth.get('selectedBadge') and item['id'] in growth.get('badges', {})), None)
    return {'badge': copy.deepcopy(badge), 'badgeCount': len(growth.get('badges', {}))}


def record_harvest(state, crop_id, amount):
    if amount > 0:
        records = state['growth']['harvests']
        records[crop_id] = records.get(crop_id, 0) + amount


def record_delivery(state, template_id):
    if template_id.startswith('legacy-'):
        number = int(template_id.split('-')[-1])
        template_id = LEGACY_ORDERS[number] if 0 <= number < len(LEGACY_ORDERS) else template_id
    records = state['growth']['deliveries']
    records[template_id] = records.get(template_id, 0) + 1


def enter_garden(state, crops, collected, visit_id, now, notice_id):
    growth = ensure_growth(state, crops, now)
    before = set(growth['lastDeparture']['unlocked'])
    previous = set(effective_unlocks(state, crops))
    growth['learned'] = sorted(set(growth['learned']) | set(collected))
    current = set(effective_unlocks(state, crops))
    # Persist unseen changes separately: leaving before a notice is shown must
    # not erase it, even though the next departure snapshot contains the unlock.
    newly_learned_unlocks = (current - before - previous) & set(growth['learned'])
    growth['notificationCandidates'] = sorted(set(growth['notificationCandidates']) | newly_learned_unlocks)
    pending = set(growth['notificationCandidates']) - set(growth['notifiedUnlocks'])
    if not growth['pendingNotice'] and pending:
        growth['pendingNotice'] = {'id': notice_id, 'herbs': sorted(pending), 'createdAt': now,
                                  'since': growth['lastDeparture']['at']}
    if visit_id not in growth['visits']:
        growth['visitId'] = visit_id
        growth['visits'] = (growth['visits'] + [visit_id])[-32:]
    award_badges(state, now)
    return copy.deepcopy(growth['pendingNotice'])


def acknowledge_notice(state, notice_id):
    growth = state['growth']
    pending = growth.get('pendingNotice')
    if pending and pending['id'] == notice_id:
        growth['notifiedUnlocks'] = sorted(set(growth['notifiedUnlocks']) | set(pending['herbs']))
        growth['pendingNotice'] = None
        return True
    return False


def leave_garden(state, crops, visit_id, now):
    growth = state['growth']
    if not visit_id or visit_id != growth['visitId']:
        return False
    growth['lastDeparture'] = {'at': now, 'unlocked': effective_unlocks(state, crops)}
    return True


def level_gift(state, crop):
    growth = state['growth']
    if crop['id'] in growth['rewardedUnlocks']:
        return None
    growth['rewardedUnlocks'].append(crop['id'])
    if crop['id'] in growth['learned']:
        value = crop['seedPrice'] * 3
        ingots, coins = divmod(value, GROWTH_RULES['exchangeCoins'])
        state['ingots'] = state.get('ingots', 0) + ingots
        state['coins'] += coins
        return {'herb': crop['id'], 'compensated': True, 'ingots': ingots, 'coins': coins, 'value': value}
    bag = state['items'] if crop.get('acquisition') == 'source' else state['seeds']
    key=crop['id']
    bag[key] = bag.get(key, 0) + 3
    return {'herb': crop['id'], 'compensated': False, 'count': 3}
