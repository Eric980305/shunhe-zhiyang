import test from 'node:test'
import assert from 'node:assert/strict'
import { freshGarden, localAction, restoreGarden } from '../../../mobile/pages/herb-garden/model.js'
import { RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { WORKSHOP_RULES, matchesWorkshopRules, groupJobs, jobReady, jobProduced, jobEnd, nextJobUnit } from '../../../mobile/pages/herb-garden/workshop.js'
import { jobProgress } from '../../../mobile/pages/herb-garden/presentation.js'

const now = 1800000000000
const produce = (state,count,at=now,item='bohe') => localAction(state,{type:'produce',item,count},at).state
const collect = (state,id,at) => localAction(state,{type:'collect',job:id},at).state
function readyState() { const state=freshGarden(now); state.items.raw_bohe=100; state.coins=10000; return state }

test('Appending to active mint preserves partial work and occupies one workstation', () => {
 let state=produce(readyState(),1), id=state.jobs[0].id
 state=produce(state,1,now+6500)
 assert.equal(state.jobs.length,1); assert.equal(state.jobs[0].id,id)
 assert.equal(state.jobs[0].count,2); assert.equal(state.jobs[0].startedAt,now)
 assert.equal(jobProgress(state.jobs[0],now+6500),25)
 assert.equal(nextJobUnit(state.jobs[0],now+6500),6500)
 assert.equal(state.coins,9996); assert.equal(state.items.raw_bohe,98)
 assert.equal(jobReady(state.jobs[0],now+13000),1)
})

test('Completed8 plus appended2 shows80 percent, permits collecting8 and never credits idle time', () => {
 let state=produce(readyState(),8), at=now+130000, id=state.jobs[0].id
 state=produce(state,2,at)
 assert.equal(state.jobs[0].count,10); assert.equal(jobReady(state.jobs[0],at),8)
 assert.equal(jobProgress(state.jobs[0],at),80); assert.equal(jobEnd(state.jobs[0])-at,26000)
 state=collect(state,id,at)
 assert.equal(state.items.bohe,8); assert.equal(state.jobs[0].collected,8)
 assert.equal(jobProgress(state.jobs[0],at),80)
 assert.throws(()=>collect(state,id,at),/暂时没有/)
 assert.equal(jobReady(state.jobs[0],at+12999),0)
 state=collect(state,id,at+13000); assert.equal(state.items.bohe,9)
 state=collect(state,id,at+26000); assert.equal(state.items.bohe,10); assert.equal(state.jobs.length,0)
 assert.throws(()=>collect(state,id,at+26000),/暂时没有/)
})

test('Old parallel records group without changing timers, collect together and retain aggregate totals', () => {
 let state=readyState()
 state.jobs=[{id:'old-a',item:'bohe',count:4,collected:1,seconds:13,startedAt:now},
  {id:'old-b',item:'bohe',count:4,collected:0,seconds:13,startedAt:now+13000}]
 const original=JSON.stringify(state.jobs), at=now+52000
 let group=groupJobs(state.jobs)[0]
 assert.equal(group.count,8); assert.equal(jobProduced(group,at),7); assert.equal(jobReady(group,at),6)
 assert.equal(nextJobUnit(group,at),13000); assert.equal(group.id,'old-b')
 assert.equal(JSON.stringify(state.jobs),original)
 state=produce(state,2,at); group=groupJobs(state.jobs)[0]
 assert.equal(state.jobs.length,2); assert.equal(group.count,10); assert.equal(jobProduced(group,at),7)
 assert.equal(state.jobs[1].startedAt,now+13000)
 state=collect(state,'old-a',at); group=groupJobs(state.jobs)[0]
 assert.equal(state.items.bohe,6); assert.equal(group.collected,7); assert.equal(group.count,10)
 assert.equal(state.jobs.length,2); assert.equal(jobReady(group,at),0)
 const restored=restoreGarden(state,at); assert.deepEqual(restored.jobs,state.jobs)
 state=collect(restored,'old-b',now+91000)
 assert.equal(state.items.bohe,9); assert.equal(state.jobs.length,0)
})

test('A retained six-item queue appends existing work while a seventh item waits', () => {
 let state=readyState(); state.level=12;state.pharmacy.level=6
 state.items=Object.fromEntries(RECIPES.flatMap(r=>Object.keys(r.ingredients)).map(id=>[id,1000]))
 state.jobs=RECIPES.slice(0,6).map((recipe,i)=>({id:'retained-'+i,item:recipe.id,count:1,collected:0,seconds:recipe.seconds,startedAt:now}))
 assert.equal(groupJobs(state.jobs).length,6)
 state=produce(state,30,now+6500); assert.equal(state.jobs.length,6)
 assert.equal(state.jobs.find(j=>j.item==='bohe').count,31)
 assert.throws(()=>produce(state,1,now,RECIPES[6].id),/工位已满/)
 assert.throws(()=>produce(state,31),/1至30/)
})

test('Acceleration cannot prepay appended products, and failed appends preserve resources', () => {
 let state=produce(readyState(),1); state.tools.work_token=1
 state=localAction(state,{type:'use_tool',item:'work_token',job:state.jobs[0].id},now).state
 state=produce(state,1,now+65000)
 assert.equal(jobReady(state.jobs[0],now+65000),1)
 assert.equal(jobProgress(state.jobs[0],now+65000),50)
 const before=JSON.stringify(state); state.items.raw_bohe=0
 const insufficient=JSON.stringify(state)
 assert.throws(()=>produce(state,1,now+65000),/不足/)
 assert.equal(JSON.stringify(state),insufficient); assert.ok(before)
})

test('Online append capability requires the explicit authoritative queue contract', () => {
 assert.equal(matchesWorkshopRules(WORKSHOP_RULES),true)
 assert.equal(matchesWorkshopRules(undefined),false)
 assert.equal(matchesWorkshopRules({...WORKSHOP_RULES,queue:'new-batch-every-time'}),false)
})
