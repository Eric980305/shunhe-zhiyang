import assert from 'node:assert/strict'
import test from 'node:test'
import { CROPS, RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { sortByUnlockedValue, jobProgress } from '../../../mobile/pages/herb-garden/presentation.js'
import { freshGarden, localAction, jobReady } from '../../../mobile/pages/herb-garden/model.js'
const now = 1800000000000

test('Unlocked seedlings put perilla before mint and preserve the exact locked suffix', () => {
 const before = JSON.stringify(CROPS)
 const sorted = sortByUnlockedValue(CROPS, 1, 'seedPrice')
 assert.deepEqual(sorted.slice(0,2).map(item=>item.id), ['zisuye','bohe'])
 assert.ok(sorted.slice(2).every((item,i,rows)=>!i || rows[i-1].unlock<=item.unlock))
 assert.deepEqual(sortByUnlockedValue(CROPS,3,'seedPrice').slice(0,6).map(item=>item.id), ['biandou','shanzha','dihuang','juhua','zisuye','bohe'])
 assert.equal(JSON.stringify(CROPS),before)
})

test('Seed buying value and harvested/processed sale value are different sort contexts', () => {
 const items = Object.freeze([
  Object.freeze({id:'high-sale',unlock:1,seedPrice:2,price:100}),
  Object.freeze({id:'high-seed',unlock:1,seedPrice:20,price:4}),
  Object.freeze({id:'locked',unlock:3,seedPrice:1000,price:1000})
 ])
 assert.deepEqual(sortByUnlockedValue(items,1,'seedPrice').map(item=>item.id), ['high-seed','high-sale','locked'])
 assert.deepEqual(sortByUnlockedValue(items,1).map(item=>item.id), ['high-sale','high-seed','locked'])
 const medicine = sortByUnlockedValue(RECIPES,3)
 const unlocked = medicine.filter(item=>item.unlock<=3)
 assert.ok(unlocked.length>=2)
 for(let i=1;i<unlocked.length;i++) assert.ok(unlocked[i-1].unlock>=unlocked[i].unlock)
 assert.ok(medicine.slice(unlocked.length).every((item,i,rows)=>!i || rows[i-1].unlock<=item.unlock))
})

test('Equal unlocked values keep catalog ties; locked goods retain original order regardless of price', () => {
 const items = [{id:'later-level',unlock:8,price:1},{id:'a',unlock:1,price:20},{id:'b',unlock:2,price:20},{id:'earlier-level',unlock:3,price:99},{id:'cheap',unlock:1,price:2}]
 assert.deepEqual(sortByUnlockedValue(items,2).map(item=>item.id), ['b','a','cheap','earlier-level','later-level'])
 assert.deepEqual(items.map(item=>item.id), ['later-level','a','b','earlier-level','cheap'])
})

test('A single12s medicine has50% elapsed progress before its first unit can be collected', () => {
 const job={startedAt:now,seconds:12,count:1,collected:0}
 assert.equal(jobProgress(job,now+6000),50)
 assert.equal(jobReady(job,now+6000),0)
 assert.equal(jobProgress(job,now+9000),75)
 assert.equal(jobReady(job,now+9000),0)
 assert.equal(jobProgress(job,now+12000),100)
 assert.equal(jobReady(job,now+12000),1)
 assert.equal(jobProgress(job,now-1),0)
 assert.equal(jobProgress(job,now+999999),100)
})

test('Partial collection does not reset fractional batch progress or create unfinished products', () => {
 let state=freshGarden(now); state.items.raw_bohe=3
 state=localAction(state,{type:'produce',item:'bohe',count:3},now).state
 const job=state.jobs[0]
 assert.equal(jobProgress(job,now+19500),50)
 assert.equal(jobReady(job,now+19500),1)
 state=localAction(state,{type:'collect',job:job.id},now+19500).state
 assert.equal(state.items.bohe,1)
 assert.equal(jobProgress(state.jobs[0],now+19500),50)
 assert.equal(jobReady(state.jobs[0],now+19500),0)
 state=localAction(state,{type:'collect_all'},now+39000).state
 assert.equal(state.items.bohe,3); assert.equal(state.jobs.length,0)
})

test('Acceleration and resumed clocks advance the same bounded progress, independent of collected stock', () => {
 const job={startedAt:now,seconds:20,count:3,collected:0}
 assert.ok(Math.abs(jobProgress(job,now+10000)-100/6)<.000001)
 const accelerated={...job,startedAt:now-30000,collected:2}
 assert.ok(Math.abs(jobProgress(accelerated,now+10000)-200/3)<.000001)
 assert.equal(jobProgress(accelerated,now+70000),100)
 assert.equal(jobProgress({...job,seconds:0},now+1),0)
})
