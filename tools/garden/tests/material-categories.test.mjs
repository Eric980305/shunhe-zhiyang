import test from 'node:test'
import assert from 'node:assert/strict'
import {CROPS,RAW_MATERIALS,OTHER_MATERIALS,PREPARED_ITEMS,RECIPES,LEGACY_RECIPES,itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {freshGarden,localAction,restoreGarden} from '../../../mobile/pages/herb-garden/model.js'
import {normalizeMaterialState} from '../../../mobile/pages/herb-garden/material-state.js'
import {productionRecipes} from '../../../mobile/pages/herb-garden/pharmacy-ui.js'
import {herbUnlocked} from '../../../mobile/pages/herb-garden/growth.js'
import {rewardSnapshot,rewardReceipt} from '../../../mobile/pages/herb-garden/reward-receipt.js'
import {garden} from './garden-fixture.mjs'
const now=1800000000000
const act=(s,type,fields={},at=now)=>localAction(s,{type,...fields},at).state
const rich=()=>Object.assign(freshGarden(now),{level:30,coins:100000})

test('yam and every former plant supply can be bought as seedlings, grown and prepared using retained stock IDs',()=>{
 for(const crop of CROPS.filter(c=>c.supplyCrop)){
  let s=rich();s=act(s,'buy',{item:crop.id,count:2});assert.equal(s.seeds[crop.id],2)
  s=act(s,'plant',{item:crop.id,plot:1});const end=now+crop.seconds*1000
  s=act(s,'harvest',{plot:1},end);assert.equal(s.items[crop.harvestId],5)
  assert.equal(itemFor(crop.harvestId).stage,'raw');assert.equal(itemFor(crop.harvestId).acquisition,'harvest')
  assert.throws(()=>act(s,'buy_supply',{item:crop.harvestId}))
  s=act(s,'start_area',{item:crop.preparedId,count:1},end)
  assert.equal(s.items[crop.harvestId],4)
  s=act(s,'collect_all',{},end+itemFor(crop.preparedId).seconds*1000)
  assert.equal(s.items[crop.preparedId],1)
 }
 assert.equal(CROPS.find(c=>c.id==='shanyao').harvestId,'source_shanyao')
})

test('all noncultivated materials are direct shop ingredients, with no invented seed or mandatory acceptance recipe',()=>{
 for(const item of OTHER_MATERIALS){
  let s=rich();const before=s.coins;s=act(s,'buy_supply',{item:item.id,count:2})
  assert.equal(s.items[item.id],2);assert.equal(s.coins,before-item.price*2)
  assert.throws(()=>act(s,'plant',{item:item.id,plot:1}))
  assert.ok(!RECIPES.some(r=>r.id===item.id));assert.ok(!PREPARED_ITEMS.some(r=>r.id===item.id))
 }
 let s=rich();for(const [id,n] of Object.entries(itemFor('case_wenjing').ingredients))if(id!=='prepared_wulingzhi')s.items[id]=n
 s=act(s,'buy_supply',{item:'prepared_wulingzhi'});s=act(s,'start_area',{item:'case_wenjing'})
 assert.equal(s.items.prepared_wulingzhi,0);assert.equal(s.jobs[0].item,'case_wenjing')
})

test('legacy raw, prepared, duplicate forms, reservations and saved quote rewards merge once without changing money or clocks',()=>{
 let s=rich();s.items={raw_bohe:4,bohe:3,mint_leaf:2,source_lubian:5,prepared_lubian:1,source_shanyao:7}
 s.reserved={bohe:1,mint_leaf:2,source_lubian:2,prepared_lubian:1}
 s.jobs=[{id:'retained',item:'mint_leaf',count:2,collected:1,startedAt:now,seconds:12,areaId:'retained'}]
 s.clinicOrders={active:true,generation:8,offers:[{id:'quoted',needs:{mint_leaf:1,bohe:2},base:37,bonus:19,xp:11}]}
 const jobs=structuredClone(s.jobs),coins=s.coins,quote=structuredClone(s.clinicOrders.offers[0])
 s=restoreGarden(s,now);assert.deepEqual(s.jobs,jobs);assert.equal(s.coins,coins)
 assert.deepEqual(s.items,{raw_bohe:4,bohe:5,prepared_lubian:6,source_shanyao:7})
 assert.deepEqual(s.reserved,{bohe:3,prepared_lubian:3})
 assert.deepEqual(s.clinicOrders.offers[0],{...quote,needs:{bohe:3}})
 const once=structuredClone(s);normalizeMaterialState(s);assert.deepEqual(s,once)
})

test('old duplicate and animal jobs retain their original refund inputs and their output enters the new category once',()=>{
 for(const id of ['mint_leaf','prepared_lubian']){
  let s=rich(),legacy=LEGACY_RECIPES.find(r=>r.id===id)
  s.jobs=[{id:'old',areaId:'old',item:id,count:2,collected:0,startedAt:now,seconds:legacy.seconds}]
  const at=now+legacy.seconds*1000
  s=act(s,'cancel_job',{job:'old'},at);assert.equal(s.coins,100002)
  if(id==='mint_leaf')assert.equal(s.items.bohe,2)
  else assert.equal(s.items.prepared_lubian,1)
  const before=rewardSnapshot(s,{type:'collect_all'})
  const result=localAction(s,{type:'collect_all'},at)
  const canonical=id==='mint_leaf'?'bohe':'prepared_lubian'
  assert.equal(result.state.items[canonical],id==='mint_leaf'?3:2)
  assert.equal(result.state.items[id==='mint_leaf'?'mint_leaf':'source_lubian'],undefined)
  assert.equal(rewardReceipt({type:'collect_all'},before,result).entries[0].id,canonical)
  assert.throws(()=>act(result.state,'collect_all',{},at))
 }
})

test('prepared herbs can be refined to a genuinely different form or used directly in a formula',()=>{
 let s=rich();s.items={prepared_shanyao:2};s=act(s,'start_area',{item:'prepared_chaoshanyao'})
 assert.equal(s.items.prepared_shanyao,1);assert.equal(s.jobs[0].item,'prepared_chaoshanyao')
 assert.ok(RECIPES.some(r=>r.stage==='medicine' && r.ingredients.prepared_chaoshanyao))
 assert.ok(RECIPES.some(r=>r.id==='roasted_licorice' && r.ingredients.gancao))
 assert.equal(PREPARED_ITEMS.filter(r=>r.id==='bohe' || r.id==='mint_leaf').length,1)
 assert.equal(itemFor('bohe').name,'薄荷饮片');assert.equal(itemFor('raw_bohe').name,'成熟薄荷')
})

test('five bag categories and four atlas categories stay disjoint, with exact level sorting across all levels',()=>{
 const {state:page}=garden();page.openPanel('bag')
 assert.deepEqual(Array.from(page.bagTabs,t=>t.id),['seeds','raw','herbs','other','medicines'])
 for(let level=1;level<=30;level++){
  page.state.level=level
  for(const tab of ['seeds','raw','herbs','other','medicines']){
   page.bagTab=tab;const rows=page.bagItems
   for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i],open=herbUnlocked(a,page.state),next=herbUnlocked(b,page.state)
    assert.ok(open || !next);if(open===next)assert.ok(open?a.unlock>=b.unlock:a.unlock<=b.unlock)
   }
  }
 }
 for(const tab of ['crops','materials','other','medicines']){
  page.atlasTab=tab;const rows=page.atlasItems
  for(let i=1;i<rows.length;i++)assert.ok(rows[i-1].unlock<=rows[i].unlock)
 }
 assert.ok(!RAW_MATERIALS.some(x=>x.acquisition==='source'))
 assert.ok(OTHER_MATERIALS.every(x=>x.stage==='other'))
 page.state.level=30;page.state.items={raw_shanzha:100};const rows=productionRecipes(page.state)
 assert.ok(rows.findIndex(r=>r.id==='baizhu')<rows.findIndex(r=>r.id==='shanzha'))
})
