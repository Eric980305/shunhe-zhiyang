"""Actual inventory transactions across the new processing boundary."""
import copy,sys,uuid
from pathlib import Path
import pytest
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.store import GameStore,GameError
from server.growth import unlocked,award_badges
from fastapi import FastAPI
from fastapi.testclient import TestClient
from types import SimpleNamespace
from server.api import install
def test_old_client_gets_upgrade_message_before_any_raw_stage_inventory_change(tmp_path):
 now=[1800000000000];game=GameStore(tmp_path/'game.sqlite3',clock=lambda:now[0]);game.state('a');now[0]+=8000
 app=FastAPI();install(app,lambda:{'id':'a'},SimpleNamespace(project_root=tmp_path),store=game)
 with TestClient(app) as client:
  payload={'id':str(uuid.uuid4()),'action':{'type':'harvest','plot':0}}
  old=client.post('/api/v1/herb-garden/actions',json=payload)
  assert old.status_code==409 and '3.0.31' in old.json()['detail']
  assert game.state('a')['state']['items']=={}
  payload['processingRevision']=2
  current=client.post('/api/v1/herb-garden/actions',json=payload)
  assert current.status_code==200 and current.json()['state']['items']=={'raw_bohe':5}
  replay=client.post('/api/v1/herb-garden/actions',json=payload)
  assert replay.status_code==200 and replay.json()['replayed']
def test_badge_ranks_are_sequential_and_existing_timestamps_survive(tmp_path):
 game=GameStore(tmp_path/'game.sqlite3');state=game.state('a')['state']
 for crop in [c for c in game.crops.values() if c['rarity']=='epic'][:6]:state['growth']['harvests'][crop['id']]=1
 award_badges(state,1000);assert 'epic-herbs-6' not in state['growth']['badges']
 for crop in [c for c in game.crops.values() if c['rarity']=='rare'][:3]:state['growth']['harvests'][crop['id']]=1
 award_badges(state,2000)
 for key in ['rare-herbs-1','rare-herbs-3','epic-herbs-6']:assert state['growth']['badges'][key]==2000
 award_badges(state,3000);assert state['growth']['badges']['epic-herbs-6']==2000
def action(game,owner,**payload):return game.action(owner,str(uuid.uuid4()),payload)['state']
def edit(game,owner,**fields):
 with game.transaction() as db:
  _,state=game.load(db,owner,game.clock());state.update(fields);game.save(db,owner,state,game.clock())
def test_harvest_processing_and_replay_preserve_preexisting_prepared_stock(tmp_path):
 now=[1800000000000];game=GameStore(tmp_path/'game.sqlite3',clock=lambda:now[0]);game.state('a');edit(game,'a',items={'bohe':3})
 now[0]+=8000;s=action(game,'a',type='harvest',plot=0)
 assert s['items']=={'bohe':3,'raw_bohe':5}
 command=str(uuid.uuid4());payload={'type':'start_area','item':'bohe','area':0,'count':2}
 s=game.action('a',command,payload)['state'];assert s['items']=={'bohe':3,'raw_bohe':3}
 assert game.action('a',command,payload)['replayed']
 now[0]+=30000;s=action(game,'a',type='collect_all');assert s['items']=={'bohe':5,'raw_bohe':3}
 with pytest.raises(GameError):action(game,'a',type='harvest',plot=0)
def test_procurement_then_preparation_and_cancel_refund_raw_only(tmp_path):
 game=GameStore(tmp_path/'game.sqlite3');game.state('a');edit(game,'a',level=30,coins=10000)
 with pytest.raises(GameError):action(game,'a',type='buy_supply',item='prepared_muxiang')
 with pytest.raises(GameError):action(game,'a',type='buy_supply',item='source_muxiang',count=2)
 edit(game,'a',items={'source_muxiang':2})
 s=action(game,'a',type='start_area',item='prepared_muxiang',count=2,area=0)
 assert s['items']['source_muxiang']==0
 s=action(game,'a',type='cancel_job',job=s['jobs'][0]['id']);assert s['items']['source_muxiang']==2
 assert not s['items'].get('prepared_muxiang')
def test_source_and_learning_gates_do_not_collapse_stages(tmp_path):
 game=GameStore(tmp_path/'game.sqlite3');s=game.state('a')['state'];s['growth']['learned']=['dihuang']
 assert unlocked(game.items['raw_dihuang'],s,game.items)
 assert unlocked(game.recipes['dihuang'],s,game.items)
 s.update(level=30,coins=10000,items={'raw_huangqi':20,'raw_baizhu':20,'raw_fangfeng':20});edit(game,'a',**s)
 before=copy.deepcopy(game.state('a')['state'])
 with pytest.raises(GameError):action(game,'a',type='start_area',item='yupingfeng',area=0)
 assert game.state('a')['state']['items']==before['items']
