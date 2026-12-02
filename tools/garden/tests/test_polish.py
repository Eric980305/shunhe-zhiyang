"""Garden delivery, rarity balancing and exact case-ingredient regressions."""
import copy
import concurrent.futures
import json
import sys
import uuid
from pathlib import Path
import pytest
from fastapi import FastAPI, Header
from fastapi.testclient import TestClient
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.store import GameStore,GameError
from server.order_board import current_offers,generation,ORDER_RULES
from server.growth import unlocked,award_badges,public_achievement
from server.api import install

def act(store,owner,payload,command=None):return store.action(owner,command or str(uuid.uuid4()),payload)
def edit(store,owner,**values):
 with store.transaction() as db:
  _,state=store.load(db,owner,store.clock());state.update(values);store.save(db,owner,state,store.clock())
@pytest.fixture
def game(tmp_path):return GameStore(tmp_path/'game.sqlite3',clock=lambda:1800000000000)
def prepare(game):
 for who in ['host','visitor','other']:
  game.state(who);edit(game,who,public=True,level=30,coins=1000)
 host=act(game,'host',{'type':'refresh_orders','generation':0})['state'];offer=current_offers(host,game.patients,game.items)[0]
 for who in ['visitor','other']:edit(game,who,items=copy.deepcopy(offer['needs']))
 return game.state('host')['gardenId'],offer

def test_rarity_refresh_is_balanced_at_every_unlock(game):
 for level in range(1,31):
  edit(game,'a',level=level)
  for n in range(7):
   state=game.state('a')['state'];state=act(game,'a',{'type':'refresh_orders','generation':generation(state)})['state']
   offers=current_offers(state,game.patients,game.items)
   eligible={t['rarity'] for t in ORDER_RULES['templates'] if all(unlocked(game.items[i],state,game.items) for i in t['needs'])}
   assert eligible <= {o['rarity'] for o in offers}
   assert len({o['templateId'] for o in offers})==3
   assert all(all(unlocked(game.items[i],state,game.items) for i in o['needs']) for o in offers)

def test_friend_delivery_debits_only_giver_and_rewards_once(game):
 target,offer=prepare(game);before=game.state('host')['state'];own=game.state('visitor')['state'];command=str(uuid.uuid4());payload={'type':'deliver_friend_order','target':target,'offerId':offer['id']}
 result=act(game,'visitor',payload,command);after=game.state('host')['state'];giver=result['state']
 assert after['items']==before['items'] and after['coins']==before['coins'] and after['xp']==before['xp']
 assert after['fulfilled']==before['fulfilled']
 assert giver['coins']==own['coins']+offer['base']+offer['bonus']
 assert giver['fulfilled']==own['fulfilled']+1
 assert all(giver['items'][i]==0 for i in offer['needs'])
 assert offer['id'] not in [o['id'] for o in current_offers(after,game.patients,game.items)]
 replay=act(game,'visitor',payload,command)
 assert replay['replayed'] and replay['state']['coins']==giver['coins']
 with pytest.raises(GameError):act(game,'other',payload)
 assert game.state('other')['state']['items']==offer['needs']

def test_two_helpers_cannot_claim_the_same_quote(game):
 target,offer=prepare(game);payload={'type':'deliver_friend_order','target':target,'offerId':offer['id']}
 def deliver(who):
  try:act(game,who,payload);return True
  except GameError:return False
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:assert sum(pool.map(deliver,['visitor','other']))==1
 assert sum(game.state(who)['state']['fulfilled'] for who in ['visitor','other'])==1

def test_friend_stock_shortage_and_privacy_are_atomic(game):
 target,offer=prepare(game);payload={'type':'deliver_friend_order','target':target,'offerId':offer['id']};edit(game,'visitor',items={})
 before=game.state('host')['state']
 with pytest.raises(GameError):act(game,'visitor',payload)
 assert game.state('host')['state']==before
 edit(game,'host',public=False)
 with pytest.raises(GameError):game.visit('visitor',target)
 with pytest.raises(GameError):act(game,'visitor',payload)
 edit(game,'host',public=True)
 with pytest.raises(GameError):act(game,'host',payload)

def test_visitor_projection_has_quotes_without_private_inventory(game):
 target,offer=prepare(game);projection=game.visit('visitor',target)['garden']
 assert len(projection['orders'])==3 and projection['friendDelivery']=='visitor-inventory-single-reward-v1'
 assert not any(k in projection for k in ['items','seeds','growth','coins','jobs','learned'])
 assert projection['orders'][0]['id']==offer['id']

def test_case_formulas_keep_every_ingredient_and_separate_powder(game):
 recipes=[r for r in game.recipes.values() if r.get('caseId')]
 assert {r['caseId'] for r in recipes}=={'fullness-20250307','diarrhea-202205','dryness-20160927','insomnia-20180308','insomnia-20130823','dizziness-20181120','eczema-20111110','dysmenorrhea-20230715'}
 assert [len(game.recipes[i]['ingredients']) for i in ['case_xiangsha','case_lianli','case_qiyin']]==[13,11,14]
 assert game.recipes['case_qiyin']['separateIngredients']==['prepared_sanqi']
 assert all(i in game.items for r in recipes for i in r['ingredients'])
 edit(game,'a',level=30,coins=10000,items={i:n for i,n in game.recipes['case_xiangsha']['ingredients'].items()})
 before=game.state('a')['state'];result=act(game,'a',{'type':'start_area','item':'case_xiangsha','area':0})['state']
 assert len(result['jobs'])==1 and all(result['items'][i]==0 for i in game.recipes['case_xiangsha']['ingredients'])
 assert result['coins']==before['coins']-2
 cancelled=act(game,'a',{'type':'cancel_job','job':result['jobs'][0]['id']})['state']
 assert cancelled['items']==before['items'] and cancelled['coins']==before['coins']

def test_prepared_supply_is_not_a_fake_seed_and_purchase_is_replayed(game):
 edit(game,'a',level=30,coins=10000);item=game.other_materials['prepared_huashi'];command=str(uuid.uuid4());payload={'type':'buy_supply','item':item['id'],'count':35}
 state=act(game,'a',payload,command)['state'];assert state['items'][item['id']]==35 and state['coins']==10000-35*item['price']
 assert act(game,'a',payload,command)['state']['items'][item['id']]==35
 with pytest.raises(GameError):act(game,'a',{'type':'plant','item':item['id'],'plot':1})

def test_historical_badge_and_timestamp_survive_catalog_simplification(game):
 state=game.state('a')['state'];state['growth']['badges']['order-patient-thirst']=1234;state['growth']['selectedBadge']='order-patient-thirst';award_badges(state,1800000000000)
 assert state['growth']['badges']['order-patient-thirst']==1234 and public_achievement(state)['badge']['id']=='order-patient-thirst'

def test_authenticated_friend_api_and_art_manifest(game,tmp_path):
 target,offer=prepare(game);app=FastAPI()
 def auth(x_owner:str=Header(default='visitor')):return {'id':x_owner,'username':x_owner}
 install(app,auth,SimpleNamespace(project_root=tmp_path),store=game)
 with TestClient(app) as client:
  r=client.post('/api/v1/herb-garden/actions',json={'id':str(uuid.uuid4()),'processingRevision':2,'economyRevision':2,'action':{'type':'deliver_friend_order','target':target,'offerId':offer['id']}})
  assert r.status_code==200
  assert client.post('/api/v1/herb-garden/actions',json={'id':str(uuid.uuid4()),'processingRevision':2,'economyRevision':2,'action':{'type':'deliver_friend_order','target':target,'offerId':offer['id']}}).status_code==409
  manifest=json.loads((Path(__file__).parents[1]/'server/building-art.json').read_text())
  for filename in manifest:assert client.get('/api/v1/herb-garden/art/'+filename).status_code==200
  assert client.get('/api/v1/herb-garden/art/not-permitted.png').status_code==404
