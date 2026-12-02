import copy
import json
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.store import GameError, GameStore


@pytest.fixture
def game(tmp_path):
    clock = [1800000000000]
    return GameStore(tmp_path / 'game.sqlite3', clock=lambda: clock[0]), clock


def uid():
    return str(uuid.uuid4())


def action(store, owner, payload, identifier=None):
    return store.action(owner, identifier or uid(), payload)


def edit(store, owner, **values):
    with store.transaction() as db:
        _, state = store.load(db, owner, store.clock())
        state.update(values)
        store.save(db, owner, state, store.clock())


def test_level_and_knowledge_are_independent_and_no_material_is_created(game):
    store, _ = game
    before = store.state('a')['state']
    result = store.arrive('a', ['baizhu'], uid())
    assert result['state']['growth']['learned'] == ['baizhu']
    assert result['state']['items'] == before['items']
    assert result['state']['seeds'] == before['seeds']
    assert result['state']['coins'] == before['coins']
    assert result['arrivalNotice']['herbs'] == ['baizhu']
    action(store, 'a', {'type': 'buy', 'item': 'baizhu'})
    action(store, 'a', {'type': 'plant', 'item': 'baizhu', 'plot': 1})
    assert store.state('a')['state']['plots'][1]['crop'] == 'baizhu'
    assert store.state('b')['state']['growth']['learned'] == []
    edit(store, 'b', level=7, xp=1000, coins=10000)
    assert store.state('b')['state']['growth']['learned'] == []


def test_arrival_compares_departure_and_refresh_does_not_move_baseline(game):
    store, clock = game
    first = uid()
    store.arrive('a', [], first)
    assert store.depart('a', first)['saved']
    departure = copy.deepcopy(store.state('a')['state']['growth']['lastDeparture'])
    clock[0] += 10000
    for _ in range(4):
        store.state('a')
    assert store.state('a')['state']['growth']['lastDeparture'] == departure
    second = uid()
    arrived = store.arrive('a', ['baizhu', 'huangqi', 'bohe'], second)
    assert arrived['arrivalNotice']['herbs'] == ['baizhu', 'huangqi']
    notice = arrived['arrivalNotice']
    assert store.arrive('a', ['baizhu', 'huangqi', 'bohe'], second)['arrivalNotice'] == notice
    assert store.acknowledge_arrival('a', notice['id'])['acknowledged']
    store.depart('a', second)
    assert store.arrive('a', ['baizhu', 'huangqi', 'bohe'], uid())['arrivalNotice'] is None


def test_unshown_notice_survives_leaving_and_old_departure_cannot_overwrite(game):
    store, clock = game
    first, second = uid(), uid()
    pending = store.arrive('a', ['renshen'], first)['arrivalNotice']
    store.depart('a', first)
    clock[0] += 1000
    assert store.arrive('a', ['renshen'], second)['arrivalNotice'] == pending
    baseline = store.state('a')['state']['growth']['lastDeparture']
    assert not store.depart('a', first)['saved']
    assert store.state('a')['state']['growth']['lastDeparture'] == baseline
    assert not store.acknowledge_arrival('a', uid())['acknowledged']
    assert store.acknowledge_arrival('a', pending['id'])['acknowledged']
    assert store.arrive('a', ['renshen'], uid())['arrivalNotice'] is None


def test_learning_material_that_level_already_opened_is_not_a_new_unlock(game):
    store, _ = game
    edit(store, 'a', level=7)
    session = uid()
    store.arrive('a', [], session)
    store.depart('a', session)
    result = store.arrive('a', ['baizhu'], uid())
    assert result['arrivalNotice'] is None
    assert 'baizhu' in result['state']['growth']['learned']


def test_new_changes_queue_behind_unacknowledged_notice(game):
    store, _ = game
    pending = store.arrive('a', ['baizhu'], uid())['arrivalNotice']
    store.arrive('a', ['baizhu', 'renshen'], uid())
    store.acknowledge_arrival('a', pending['id'])
    followup = store.arrive('a', ['baizhu', 'renshen'], uid())['arrivalNotice']
    assert followup['herbs'] == ['renshen']
    assert followup['id'] != pending['id']


def test_white_herb_compensation_is_exact_and_upgrade_replay_pays_once(game):
    store, _ = game
    edit(store, 'a', level=6, xp=1000, coins=10000)
    store.arrive('a', ['baizhu'], uid())
    before = store.state('a')['state']
    identifier = uid()
    result = action(store, 'a', {'type': 'upgrade'}, identifier)
    state = result['state']
    gift = next(g for g in state['growth']['lastLevelGifts'] if g['herb'] == 'baizhu')
    assert gift == {'herb': 'baizhu', 'compensated': True, 'ingots': 9, 'coins': 12, 'value': 192}
    assert state['coins'] == before['coins'] - (80 + 6 * 6 * 15) + 30 + 12
    assert state['ingots'] == before['ingots'] + 9
    assert state['seeds'].get('baizhu', 0) == before['seeds'].get('baizhu', 0)
    replay = action(store, 'a', {'type': 'upgrade'}, identifier)
    assert replay['replayed'] and replay['state']['coins'] == state['coins']
    assert replay['state']['ingots'] == state['ingots']


def test_old_save_migration_keeps_resources_and_does_not_invent_history(game):
    store, _ = game
    state = store.state('a')['state']
    state.pop('growth')
    state.update(level=20, fulfilled=50, unknownFutureField={'keep': True})
    state['items']['renshen'] = 100
    with store.transaction() as db:
        store.save(db, 'a', state, store.clock())
    migrated = store.state('a')['state']
    for key in ['coins', 'ingots', 'xp', 'items', 'plots', 'jobs', 'orders', 'unknownFutureField']:
        assert migrated[key] == state[key]
    assert migrated['growth']['harvests'] == {}
    assert migrated['growth']['deliveries'] == {}
    # Migration derives current ranks from known totals; retired definitions
    # remain recoverable only when their original award already exists.
    assert 'level-10' in migrated['growth']['badges']
    assert 'level-20' not in migrated['growth']['badges']
    assert 'delivery-20' in migrated['growth']['badges']
    assert 'delivery-50' not in migrated['growth']['badges']
    assert 'herb-renshen' not in migrated['growth']['badges']
    assert all(item['id'] in migrated['growth']['rewardedUnlocks'] for item in store.crops.values() if item['unlock'] <= 20)


def test_source_material_is_bought_not_planted(game):
    store, _ = game
    store.arrive('a', ['jineijin'], uid())
    result = action(store, 'a', {'type': 'buy', 'item': 'jineijin', 'count': 2})
    assert result['state']['items']['jineijin'] == 2
    assert result['state']['seeds'].get('jineijin', 0) == 0
    with pytest.raises(GameError, match='采办'):
        action(store, 'a', {'type': 'plant', 'item': 'jineijin', 'plot': 1})


def test_only_own_successful_harvest_counts_and_replays_do_not_duplicate(game):
    store, clock = game
    clock[0] += 10000
    state = store.state('a')['state']
    clock[0] = state['plots'][0]['readyAt'] + 1
    identifier = uid()
    first = action(store, 'a', {'type': 'harvest', 'plot': 0}, identifier)['state']
    replay = action(store, 'a', {'type': 'harvest', 'plot': 0}, identifier)['state']
    assert first['growth']['harvests'] == replay['growth']['harvests'] == {'bohe': 5}
    with pytest.raises(GameError):
        action(store, 'a', {'type': 'harvest', 'plot': 0})
    assert store.state('a')['state']['growth']['harvests'] == {'bohe': 5}


def test_deliveries_count_once_and_visitors_see_only_one_owned_badge(game):
    store, _ = game
    edit(store, 'a', level=30, items={key: 100 for key in store.items})
    action(store, 'a', {'type': 'refresh_orders', 'generation': 0})
    offer = store.state('a')['state']['clinicOrders']['offers'][0]
    identifier = uid()
    delivered = action(store, 'a', {'type': 'fulfill_order', 'offerId': offer['id']}, identifier)
    replay = action(store, 'a', {'type': 'fulfill_order', 'offerId': offer['id']}, identifier)
    assert delivered['state']['growth']['deliveries'] == replay['state']['growth']['deliveries'] == {offer['templateId']: 1}
    action(store, 'a', {'type': 'select_badge', 'item': 'level-30'})
    with pytest.raises(GameError):
        action(store, 'a', {'type': 'select_badge', 'item': 'delivery-100'})
    action(store, 'a', {'type': 'public', 'enabled': True})
    action(store, 'b', {'type': 'public', 'enabled': True})
    target = store.state('a')['gardenId']
    visitor = store.visit('b', target)['garden']
    assert visitor['badge']['id'] == 'level-30'
    assert 'growth' not in visitor and 'learned' not in visitor and 'coins' not in visitor
    assert 'badges' not in visitor and 'badgeCount' in visitor


def test_unknown_knowledge_and_foreign_ack_do_not_change_other_accounts(game):
    store, _ = game
    with pytest.raises(GameError):
        store.arrive('a', ['not-a-herb'], uid())
    pending = store.arrive('a', ['baizhu'], uid())['arrivalNotice']
    assert not store.acknowledge_arrival('b', pending['id'])['acknowledged']
    assert store.state('a')['state']['growth']['pendingNotice'] == pending


def test_arrival_routes_use_authenticated_owner_and_uuid_json(game, tmp_path):
    store, _ = game
    app = FastAPI()
    def authenticate(x_owner: str = Header(default='a')):
        return {'id': x_owner}
    install(app, authenticate, SimpleNamespace(project_root=tmp_path), store=store)
    client = TestClient(app)
    visit_id = uid()
    entered = client.post('/api/v1/herb-garden/arrival', json={'visitId': visit_id, 'collected': ['baizhu']})
    assert entered.status_code == 200, entered.text
    notice = entered.json()['arrivalNotice']
    assert client.post('/api/v1/herb-garden/arrival/ack', json={'noticeId': notice['id']}).json()['acknowledged']
    assert client.post('/api/v1/herb-garden/departure', json={'visitId': visit_id}).json()['saved']
    assert client.post('/api/v1/herb-garden/arrival', json={'visitId': uid(), 'collected': ['baizhu'], 'owner': 'b'}).status_code == 422
    assert store.state('b')['state']['growth']['learned'] == []
