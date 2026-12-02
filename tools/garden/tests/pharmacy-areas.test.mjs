import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, restoreGarden, localAction } from '../../../mobile/pages/herb-garden/model.js'
import { groupAreaJobs, jobReady } from '../../../mobile/pages/herb-garden/workshop.js'
import { PHARMACY_RULES, matchesPharmacyRules, pharmacyStage, pharmacyCanStart, pharmacyUpgradeMaterials } from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import { productionMaximum } from '../../../mobile/pages/herb-garden/pharmacy-ui.js'

const now=1800000000000
const rich=()=>Object.assign(freshGarden(now),{coins:100000,level:30,items:{raw_bohe:1000,raw_juhua:1000,shanzha:1000,gancao:1000,huangqi:1000,fangfeng:1000,baizhu:1000,renshen:1000,maidong:1000,wuweizi:1000,fuling:1000}})
const act=(state,type,rest={},at=now)=>localAction(state,{type,...rest},at).state

test('Public pharmacy contract exactly matches the server and rejects changed prices, capacities or bills',()=>{
 const server=JSON.parse(fs.readFileSync(new URL('../server/pharmacy-rules.json',import.meta.url)))
 assert.deepEqual(PHARMACY_RULES,server);assert.equal(matchesPharmacyRules(server),true)
 for(const field of ['materials','levels','limits']){const wrong=structuredClone(server);delete wrong[field];assert.equal(matchesPharmacyRules(wrong),false)}
 const changed=structuredClone(server);changed.levels[1].cost.timber++
 assert.equal(matchesPharmacyRules(changed),false);assert.equal(matchesPharmacyRules(null),false)
})

test('Identical materials occupy separate areas, never append, and their type capacity must be freed before reuse',()=>{
 let state=rich();state.pharmacy.level=2
 state=act(state,'start_area',{item:'bohe',count:120})
 state=act(state,'start_area',{item:'bohe',count:2},now+1000)
 assert.equal(groupAreaJobs(state.jobs).length,2);assert.notEqual(state.jobs[0].areaId,state.jobs[1].areaId)
 assert.equal(state.jobs[0].count,120);assert.equal(state.jobs[1].count,2);assert.equal(pharmacyCanStart(state,'material'),false)
 assert.equal(pharmacyCanStart(state,'medicine'),true)
 const before=structuredClone(state)
 assert.throws(()=>act(state,'start_area',{item:'juhua'}),/药材加工区已满/)
 assert.deepEqual(state,before)
 assert.throws(()=>act(state,'produce',{item:'bohe'}),/更新客户端/)
 const first=state.jobs[0].id, second=state.jobs[1].id
 state=act(state,'collect',{job:second},now+27000)
 assert.equal(state.items.bohe,2);assert.deepEqual(state.jobs,[before.jobs[0]])
 state=act(state,'start_area',{item:'juhua',count:1},now+27000)
 assert.equal(state.jobs.length,2);assert.equal(state.jobs[0].id,first)
})

test('Cancelling one area refunds only its unfinished units and retains its completed products',()=>{
 let state=rich();state.pharmacy.level=2;state=act(state,'start_area',{item:'bohe',count:10})
 state=act(state,'start_area',{item:'bohe',count:5})
 const before=structuredClone(state), id=state.jobs[0].id
 state=act(state,'cancel_job',{job:id},now+27000)
 assert.equal(state.items.raw_bohe,before.items.raw_bohe+8);assert.equal(state.coins,before.coins+16)
 assert.equal(state.jobs[0].count,2);assert.deepEqual(state.jobs[1],before.jobs[1])
 state=act(state,'collect',{job:id},now+27000)
 assert.equal(state.items.bohe,2);assert.deepEqual(state.jobs,[before.jobs[1]])
 state=act(state,'collect_all',{},now+65000)
 assert.equal(state.items.bohe,7);assert.equal(state.jobs.length,0)
})

test('Each recipe has its own hard area cap and the quote also respects ingredients and currency',()=>{
 for(const recipe of RECIPES){
  let state=rich();for(const [id,n] of Object.entries(recipe.ingredients))state.items[id]=n*1000
  const limit=PHARMACY_RULES.limits[recipe.id]
  assert.equal(productionMaximum(state,recipe),limit)
  assert.throws(()=>act(state,'start_area',{item:recipe.id,count:limit+1}),/每个加工区最多/)
  state=act(state,'start_area',{item:recipe.id,count:limit});assert.equal(state.jobs[0].count,limit)
 }
 const state=rich(), recipe=RECIPES.find(r=>r.id==='bohe');state.items.raw_bohe=4
 assert.equal(productionMaximum(state,recipe),4);state.coins=3;assert.equal(productionMaximum(state,recipe),1)
})

test('Every pharmacy level consumes its own complete material bill and expands areas without garden XP or level changes',()=>{
 let state=rich();const xp=state.xp,level=state.level
 for(const next of PHARMACY_RULES.levels.slice(1)){
  const before=structuredClone(state)
  assert.throws(()=>act(state,'upgrade_pharmacy'),/不足/);assert.deepEqual(state,before)
  for(const [id,count] of Object.entries(next.cost))state=act(state,'buy_material',{item:id,count})
  assert.ok(pharmacyUpgradeMaterials(state).every(row=>row.owned===row.needed))
  const coins=state.coins;state=act(state,'upgrade_pharmacy')
  assert.equal(state.pharmacy.level,next.level);assert.equal(pharmacyStage(state).areas,next.areas)
  assert.equal(state.coins,coins);assert.equal(state.xp,xp);assert.equal(state.level,level)
  assert.ok(Object.values(state.pharmacy.materials).every(count=>count===0))
 }
 assert.throws(()=>act(state,'upgrade_pharmacy'),/最高等级/)
 const before=structuredClone(state)
 assert.throws(()=>act(state,'buy_material',{item:'timber',count:100000}),/铜钱不足/)
 assert.deepEqual(state,before)
})

test('Old saves preserve all clocks and claims, even when legacy areas exceed the new building limit',()=>{
 const old=rich();delete old.pharmacy
 old.jobs=RECIPES.slice(0,3).map((r,i)=>({id:'old-'+i,item:r.id,count:200,collected:5,startedAt:now-30000,seconds:r.seconds}))
 old.jobs.push({...old.jobs[0],id:'parallel',count:3,collected:0,startedAt:now-39000})
 let state=restoreGarden(old,now)
 assert.deepEqual(state.jobs,old.jobs);assert.equal(state.pharmacy.level,1);assert.equal(groupAreaJobs(state.jobs).length,3)
 assert.throws(()=>act(state,'start_area',{item:'bohe'}),/已满/)
 const ready=groupAreaJobs(state.jobs).reduce((sum,job)=>sum+jobReady(job,now+100000000),0)
 state=act(state,'collect_all',{},now+100000000)
 assert.equal(state.jobs.length,0);assert.equal(state.xp,old.xp+ready*3)
 assert.equal(old.pharmacy,undefined)
})
