"""Cultivation, usable source purchases and lossless old processing state."""
import copy
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.store import GameStore, GameError
from server.material_state import normalize_material_state


def command(store, kind, identifier=None, **fields):
    return store.action('a', identifier or str(uuid.uuid4()), {'type': kind, **fields})


def setup(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path/'materials.sqlite3', clock=lambda: clock[0])
    with store.transaction() as db:
        _, s = store.load(db, 'a', clock[0])
        s.update(level=30, coins=100000)
        store.save(db, 'a', s, clock[0])
    return store, clock


def test_every_cultivable_source_has_seed_harvest_and_prepared_edges(tmp_path):
    store, clock = setup(tmp_path)
    for crop in [c for c in store.crops.values() if c.get('supplyCrop')]:
        command(store, 'buy', item=crop['id'])
        command(store, 'plant', item=crop['id'], plot=1)
        clock[0] += crop['seconds']*1000
        state = command(store, 'harvest', plot=1)['state']
        assert state['items'][crop['harvestId']] == 5
        with pytest.raises(GameError): command(store, 'buy_supply', item=crop['harvestId'])
        state = command(store, 'start_area', item=crop['preparedId'])['state']
        assert state['items'][crop['harvestId']] == 4
        clock[0] += store.recipes[crop['preparedId']]['seconds']*1000
        assert command(store, 'collect_all')['state']['items'][crop['preparedId']] >= 1


def test_nonplants_buy_once_with_same_uuid_and_are_usable_without_processing(tmp_path):
    store, _ = setup(tmp_path)
    for item in store.other_materials.values():
        identifier = str(uuid.uuid4())
        before = store.state('a')['state']['coins']
        first = command(store, 'buy_supply', identifier, item=item['id'], count=2)
        replay = command(store, 'buy_supply', identifier, item=item['id'], count=2)
        assert replay['replayed'] and replay['state']['items'][item['id']] == 2
        assert first['state']['coins'] == before - 2*item['price']
        assert item['id'] not in store.recipes and item['stage'] == 'other'
        with pytest.raises(GameError): command(store, 'plant', item=item['id'], plot=1)
        with pytest.raises(GameError): command(store, 'start_area', item=item['id'])


def test_migration_preserves_balances_job_records_and_saved_quote_rewards(tmp_path):
    store, clock = setup(tmp_path)
    with store.transaction() as db:
        _, s = store.load(db, 'a', clock[0])
        s['items'] = {'bohe':3, 'mint_leaf':2, 'raw_bohe':4, 'source_lubian':5, 'prepared_lubian':1, 'source_shanyao':7}
        s['reserved'] = {'bohe':1, 'mint_leaf':2, 'source_lubian':2, 'prepared_lubian':1}
        s['jobs'] = [{'id':'old','item':'mint_leaf','count':2,'collected':1,'startedAt':clock[0],'seconds':12}]
        s['clinicOrders'] = {'active':True,'generation':8,'offers':[{'id':'quoted','needs':{'mint_leaf':1,'bohe':2},'base':37,'bonus':19,'xp':11}]}
        original = copy.deepcopy(s)
        store.save(db, 'a', s, clock[0])
    state = store.state('a')['state']
    assert state['items'] == {'bohe':5,'raw_bohe':4,'prepared_lubian':6,'source_shanyao':7}
    assert state['reserved'] == {'bohe':3,'prepared_lubian':3}
    assert state['jobs'] == original['jobs']
    assert state['clinicOrders']['offers'][0] == {**original['clinicOrders']['offers'][0], 'needs':{'bohe':3}}
    for key in ('coins','ingots','xp','fulfilled'): assert state[key] == original[key]
    once = copy.deepcopy(state); normalize_material_state(state); assert state == once


@pytest.mark.parametrize('item', ['mint_leaf', 'prepared_lubian'])
def test_old_jobs_refund_their_actual_inputs_then_collect_canonical_output_once(tmp_path, item):
    store, clock = setup(tmp_path)
    legacy = store.legacy_recipes[item]
    with store.transaction() as db:
        _, s = store.load(db, 'a', clock[0])
        s['jobs'] = [{'id':'old','areaId':'old','item':item,'count':2,'collected':0,'startedAt':clock[0],'seconds':legacy['seconds']}]
        store.save(db, 'a', s, clock[0])
    clock[0] += legacy['seconds']*1000
    s = command(store, 'cancel_job', job='old')['state']
    canonical = 'bohe' if item == 'mint_leaf' else 'prepared_lubian'
    assert s['items'][canonical] == (2 if item == 'mint_leaf' else 1)
    identifier = str(uuid.uuid4())
    s = command(store, 'collect_all', identifier)['state']
    assert s['items'][canonical] == (3 if item == 'mint_leaf' else 2)
    assert command(store, 'collect_all', identifier)['replayed']
    with pytest.raises(GameError): command(store, 'collect_all')
