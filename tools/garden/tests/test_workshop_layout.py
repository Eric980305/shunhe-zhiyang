"""The capped workshop and one-time retired-upgrade migration are authoritative."""
import copy
import sys
import uuid
from pathlib import Path
import pytest
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.store import GameStore,GameError

def act(store,kind,**fields):
    return store.action('a',str(uuid.uuid4()),{'type':kind,**fields})['state']

def rich(store,level=5):
    store.state('a')
    with store.transaction() as db:
        _,s=store.load(db,'a',store.clock())
        s.update(level=30,coins=100000,items={id:1000 for id in store.items})
        s['pharmacy']['level']=level
        store.save(db,'a',s,store.clock())

def test_four_material_and_four_medicine_areas_are_the_hard_maximum(tmp_path):
    store=GameStore(tmp_path/'cap.sqlite3',clock=lambda:1800000000000)
    rich(store)
    for item in ['bohe','juhua','shanzha','biandou']:act(store,'start_area',item=item)
    before=store.state('a')['state']
    with pytest.raises(GameError,match='药材加工区已满'):act(store,'start_area',item='gancao')
    assert store.state('a')['state']==before
    for item in ['yupingfeng','shengmai','sijunzi','case_xiangsha']:act(store,'start_area',item=item)
    before=store.state('a')['state'];assert len(before['jobs'])==8
    with pytest.raises(GameError,match='最高等级'):act(store,'upgrade_pharmacy')
    with pytest.raises(GameError,match='尚未开放'):act(store,'start_area',area=8,item='case_lianli')
    assert store.state('a')['state']==before

def test_retired_level_six_refund_survives_reload_and_replay_without_changing_batches(tmp_path):
    clock=[1800000000000];store=GameStore(tmp_path/'migration.sqlite3',clock=lambda:clock[0]);rich(store,6)
    with store.transaction() as db:
        _,s=store.load(db,'a',clock[0])
        # Seed an actual pre-migration snapshot, not a second upgrade grant.
        s['pharmacy']={'level':6,'materials':{'timber':2},'active':True,'positions':{}}
        recipes=[r for r in store.recipes.values() if r.get('stage')=='prepared'][:6]+[r for r in store.recipes.values() if r.get('stage')=='medicine'][:6]
        s['jobs']=[{'id':'old-'+str(i),'areaId':'old-'+str(i),'item':r['id'],'count':2,'collected':1,'seconds':r['seconds'],'startedAt':clock[0],'capacity':120} for i,r in enumerate(recipes)]
        s['pharmacy']['positions']={j['id']:i for i,j in enumerate(s['jobs'])}
        jobs=copy.deepcopy(s['jobs']);positions=copy.deepcopy(s['pharmacy']['positions'])
        store.save(db,'a',s,clock[0])
    migrated=store.state('a')['state']
    assert migrated['pharmacy']['level']==5
    assert migrated['pharmacy']['materials']=={'timber':50,'stone':42,'brick':40,'iron':24}
    assert migrated['jobs']==jobs and migrated['pharmacy']['positions']==positions
    reloaded=GameStore(store.path,clock=store.clock)
    assert reloaded.state('a')['state']['pharmacy']==migrated['pharmacy']
    clock[0]+=1000000;command=str(uuid.uuid4())
    result=reloaded.action('a',command,{'type':'collect_all'})
    assert result['state']['jobs']==[]
    assert reloaded.action('a',command,{'type':'collect_all'})['replayed']
    for j in jobs:assert reloaded.state('a')['state']['items'][j['item']]==migrated['items'][j['item']]+1
