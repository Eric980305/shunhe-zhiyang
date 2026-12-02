"""The requested garden flow at authoritative transaction boundaries."""
import copy
import sys
import uuid
from pathlib import Path
import pytest
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.store import GameStore,GameError
from server.order_board import current_offers

def command(store,owner,kind,identity=None,**args):
 return store.action(owner,identity or str(uuid.uuid4()),{'type':kind,**args})
def edit(store,owner,**fields):
 with store.transaction() as db:
  _,s=store.load(db,owner,store.clock());s.update(fields);store.save(db,owner,s,store.clock())
@pytest.fixture
def game(tmp_path):
 clock=[1800000000000]
 return GameStore(tmp_path/'coherence.sqlite3',clock=lambda:clock[0]),clock

def test_own_delivery_and_plot_theft_each_charge20_once_with_uuid_replay(game):
 store,clock=game
 for who in ['a','host']:
  store.state(who);edit(store,who,public=True,level=30)
 s=store.state('a')['state'];offer=current_offers(s,store.patients,store.items)[0];edit(store,'a',items=copy.deepcopy(offer['needs']))
 uid=str(uuid.uuid4());r=command(store,'a','fulfill_order',uid,offerId=offer['id']);assert r['state']['energy']==100
 assert command(store,'a','fulfill_order',uid,offerId=offer['id'])['replayed']
 assert store.state('a')['state']['energy']==100
 clock[0]+=8000;target=store.state('host')['gardenId'];plot=store.visit('a',target)['garden']['plots'][0]
 uid=str(uuid.uuid4());r=command(store,'a','steal',uid,target=target,plot=0,cropId=plot['cropId']);assert r['state']['energy']==80
 assert command(store,'a','steal',uid,target=target,plot=0,cropId=plot['cropId'])['replayed']
 assert store.state('a')['state']['energy']==80

def test_friend_delivery_spends_visitor_energy_only_and_insufficient_delivery_changes_nothing(game):
 store,_=game
 for who in ['visitor','host']:
  store.state(who);edit(store,who,public=True,level=30)
 host=store.state('host');offer=current_offers(host['state'],store.patients,store.items)[0]
 edit(store,'visitor',energy=19,items=copy.deepcopy(offer['needs']))
 before=store.state('visitor')['state'];target=host['gardenId']
 with pytest.raises(GameError,match='20体力'):command(store,'visitor','deliver_friend_order',target=target,offerId=offer['id'])
 assert store.state('visitor')['state']==before
 assert store.state('host')['state']==host['state']
 edit(store,'visitor',energy=20);uid=str(uuid.uuid4())
 result=command(store,'visitor','deliver_friend_order',uid,target=target,offerId=offer['id']);assert result['state']['energy']==0
 assert store.state('host')['state']['energy']==120
 assert command(store,'visitor','deliver_friend_order',uid,target=target,offerId=offer['id'])['replayed']
 assert store.state('visitor')['state']['energy']==0

def test_removed_badge_remains_owned_and_hidden_from_public_visits_after_reload(game):
 store,_=game
 for who in ['a','visitor']:
  store.state(who);edit(store,who,public=True,level=3)
 s=store.state('a')['state'];badge=next(iter(s['growth']['badges']));command(store,'a','select_badge',item=badge)
 earned=copy.deepcopy(store.state('a')['state']['growth']['badges'])
 s=command(store,'a','select_badge',item='')['state'];assert s['growth']['selectedBadge']==''
 reloaded=GameStore(store.path,clock=store.clock)
 s=reloaded.state('a');assert s['state']['growth']['badges']==earned
 assert s['state']['growth']['badgeHidden'] is True
 assert reloaded.visit('visitor',s['gardenId'])['garden']['badge'] is None
 command(reloaded,'a','select_badge',item=badge)
 assert reloaded.visit('visitor',s['gardenId'])['garden']['badge']['id']==badge

def test_typed_areas_reject_second_material_and_allow_medicine_without_debit_on_failure(game):
 store,_=game;store.state('a');edit(store,'a',coins=100000,level=30,items={i:100 for i in store.items})
 s=command(store,'a','start_area',area=0,item='bohe')['state'];before=copy.deepcopy(s)
 with pytest.raises(GameError,match='药材加工区已满'):command(store,'a','start_area',area=1,item='juhua')
 assert store.state('a')['state']==before
 s=command(store,'a','start_area',area=1,item='yupingfeng')['state'];assert [j['item'] for j in s['jobs']]==['bohe','yupingfeng']

def test_all_medicine_values_cover_inputs_and_increase_between_distinct_unlock_levels(game):
 store,_=game
 medicines=[r for r in store.recipes.values() if r.get('stage')=='medicine']
 assert len(medicines)==11
 for recipe in store.recipes.values():
  cost=sum(store.items[i]['price']*n for i,n in recipe['ingredients'].items())
  assert recipe['price']>=cost+2,recipe['id']
 for lower in medicines:
  for higher in medicines:
   if lower['unlock']<higher['unlock']:assert lower['price']<higher['price']
 for id in ['case_xiaoyao','case_wendan','case_wenjing','case_guipi','case_buzhong']:
  r=store.recipes[id];assert r['purpose']['zh'] and r['caseId'] and r['source']

def test_current_progress_does_not_issue_retired_badges_but_retains_owned_records(game):
 from server.growth import GROWTH_RULES
 store,_=game;store.state('a');edit(store,'a',level=30,fulfilled=200)
 state=store.state('a')['state'];old=next(b for b in GROWTH_RULES['legacyBadges'] if b['kind']=='level')
 assert all(b['id'] not in state['growth']['badges'] for b in GROWTH_RULES['legacyBadges'])
 state['growth']['badges'][old['id']]=1234;state['growth']['selectedBadge']=old['id']
 edit(store,'a',growth=state['growth'])
 restored=store.state('a')['state']
 assert restored['growth']['badges'][old['id']]==1234
 assert restored['growth']['selectedBadge']==old['id']
