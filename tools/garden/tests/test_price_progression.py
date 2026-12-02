"""Price contracts protect displayed totals, old receipts and transaction replay."""
import copy
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace
from fastapi import FastAPI
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.api import install
from server.store import GameStore

def test_all_resource_level_bands_and_processing_margins(tmp_path):
 game=GameStore(tmp_path/'garden.sqlite3')
 for items,field in [(list(x for x in game.crops.values() if x['acquisition']!='source'),'seedPrice'),(list(x for x in game.raw_items.values() if x['stage']=='raw'),'price'),(list(x for x in game.recipes.values() if x['stage']=='prepared'),'price'),(list(game.other_materials.values()),'price'),(list(x for x in game.recipes.values() if x['stage']=='medicine'),'price')]:
  for lower in items:
   for higher in items:
    if lower['unlock']<higher['unlock']:assert lower[field]<higher[field],(lower['id'],higher['id'])
 for recipe in game.recipes.values():
  cost=sum(game.items[k]['price']*n for k,n in recipe['ingredients'].items())
  assert recipe['price']>cost+2,recipe['id']
 assert game.recipes['prepared_paojiang']['unlock']==game.recipes['ganjiang']['unlock']

def test_stale_price_command_has_no_charge_but_an_already_executed_command_can_replay(tmp_path):
 game=GameStore(tmp_path/'garden.sqlite3',clock=lambda:1800000000000);before=copy.deepcopy(game.state('a')['state'])
 app=FastAPI();install(app,lambda:{'id':'a'},SimpleNamespace(project_root=tmp_path),store=game)
 payload={'id':str(uuid.uuid4()),'processingRevision':2,'action':{'type':'buy','item':'bohe','count':2}}
 with TestClient(app) as client:
  response=client.post('/api/v1/herb-garden/actions',json=payload)
  assert response.status_code==409 and '3.0.33' in response.json()['detail']
  assert game.state('a')['state']==before
  payload['economyRevision']=1
  stale=client.post('/api/v1/herb-garden/actions',json=payload)
  assert stale.status_code==409 and game.state('a')['state']==before
  payload['economyRevision']=2
  response=client.post('/api/v1/herb-garden/actions',json=payload)
  assert response.status_code==200
  paid=response.json()['state'];assert paid['coins']==before['coins']-2*game.crops['bohe']['seedPrice']
  del payload['economyRevision']
  replay=client.post('/api/v1/herb-garden/actions',json=payload)
  assert replay.status_code==200 and replay.json()['replayed']
  assert replay.json()['state']['coins']==paid['coins']

def test_existing_order_quote_and_job_keep_their_original_money_quantities_and_timing(tmp_path):
 game=GameStore(tmp_path/'garden.sqlite3',clock=lambda:1800000000000);game.state('a')
 with game.transaction() as db:
  _,state=game.load(db,'a',game.clock());state.update(level=30,coins=777,items={'bohe':4})
  state['clinicOrders']={'active':True,'generation':4,'offers':[{'id':'retained','needs':{'bohe':3},'base':7,'bonus':3,'xp':11}]}
  state['jobs']=[{'id':'old','item':'prepared_paojiang','count':2,'collected':0,'startedAt':game.clock(),'seconds':24,'areaId':'old'}]
  game.save(db,'a',state,game.clock())
 before=copy.deepcopy(game.state('a')['state']);after=game.state('a')['state']
 for field in ['coins','items','clinicOrders','jobs']:assert after[field]==before[field]
 assert after['clinicOrders']['offers'][0]['base']==7

def test_primary_crop_price_rank_is_preserved_through_harvest_and_preparation(tmp_path):
 game=GameStore(tmp_path/'garden.sqlite3');rows=[]
 for crop in game.crops.values():
  if crop['acquisition']=='source':continue
  raw=next(x for x in game.raw_items.values() if x.get('herbId')==crop['id'] and x['stage']=='raw')
  prepared=next(x for x in game.recipes.values() if x['stage']=='prepared' and x['unlock']==crop['unlock'] and x['ingredients']=={raw['id']:1})
  rows.append((crop,raw,prepared))
 assert len(rows)==79
 for lower in rows:
  for higher in rows:
   if lower[0]['seedPrice']<higher[0]['seedPrice']:
    assert lower[1]['price']<higher[1]['price'],(lower[0]['id'],higher[0]['id'])
    assert lower[2]['price']<higher[2]['price'],(lower[0]['id'],higher[0]['id'])
