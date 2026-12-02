import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { LAND, unlockedPlots, unlockedPlotIndices, plotUnlockLevel, plotNumber, matchesLandRules } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, emptyPlot, localAction, restoreGarden } from '../../../mobile/pages/herb-garden/model.js'
const now=1800000000000
const stages=[
 [1,[0,1,2]],
 [3,[0,1,2,5,4]],
 [6,[0,1,2,5,4,3,6,7]],
 [10,[0,1,2,5,4,3,6,7,8,11,10,9]]
]

test('Land follows the screenshot arrows and grants exactly 3, then 2, 3 and 4 plots',()=>{
 assert.deepEqual(stages.map(([level])=>unlockedPlots(level)),[3,5,8,12])
 for(let level=1;level<=30;level++){
  const expected=stages.filter(([minimum])=>level>=minimum).at(-1)[1]
  assert.deepEqual(unlockedPlotIndices(level),expected)
 }
 assert.deepEqual(LAND.order,[0,1,2,5,4,3,6,7,8,11,10,9])
 assert.deepEqual(Array.from({length:12},(_,index)=>plotUnlockLevel(index)),[1,1,1,6,3,3,6,6,10,10,10,10])
 for(let i=0;i<12;i++)assert.equal(plotNumber(LAND.order[i]),i+1)
 for(let i=1;i<12;i++){
  const a=LAND.order[i-1],b=LAND.order[i]
  assert.equal(Math.abs(a%3-b%3)+Math.abs(Math.floor(a/3)-Math.floor(b/3)),1)
 }
})

test('Plant-all fills the newly opened second row from right to left',()=>{
 let s=freshGarden(now);s.level=3;s.seeds={bohe:30}
 s=localAction(s,{type:'plant_all',item:'bohe'},now).state
 assert.deepEqual(s.plots.map((p,i)=>p.crop?i:null).filter(i=>i!==null),[0,1,2,4,5])
 assert.equal(s.seeds.bohe,26)
 s.plots[4]=emptyPlot();s.plots[5]=emptyPlot();s.seeds.bohe=1
 s=localAction(s,{type:'plant_all',item:'bohe'},now).state
 assert.ok(s.plots[5].crop);assert.equal(s.plots[4].crop,null)
 assert.throws(()=>localAction(s,{type:'plant',item:'bohe',plot:3},now),/未解锁/)
})

test('Existing crops retain their physical IDs and can be harvested before the new land level',()=>{
 const s=freshGarden(now);s.level=3;s.plots[3]=s.plots[0];s.plots[0]=emptyPlot()
 const old=s.plots[3].cropId
 const restored=restoreGarden(s,now)
 assert.equal(restored.plots[3].cropId,old)
 const harvested=localAction(restored,{type:'harvest',plot:3},now+9000).state
 assert.equal(harvested.items.raw_bohe,5)
 assert.equal(harvested.plots[3].crop,null)
 assert.throws(()=>localAction(harvested,{type:'plant',item:'bohe',plot:3},now+9000),/未解锁/)
 assert.equal(s.plots[3].cropId,old)
})

test('Upgrading at each land milestone reports only its actual newly opened plots',()=>{
 for(const [before,extra] of [[2,2],[5,3],[9,4]]){
  const s=freshGarden(now);s.level=before;s.coins=100000;s.xp=10000
  const next=localAction(s,{type:'upgrade'},now)
  assert.match(next.notice,new RegExp('新增'+extra+'畦土地'))
  assert.equal(unlockedPlots(next.state.level)-unlockedPlots(before),extra)
 }
})

test('Client and server share exactly the same land rules, and incompatible servers are detected',()=>{
 const server=JSON.parse(fs.readFileSync(new URL('../server/catalog.json',import.meta.url)))
 assert.deepEqual(server.land,LAND)
 assert.equal(matchesLandRules(server.land),true)
 assert.equal(matchesLandRules(undefined),false)
 const stale=structuredClone(LAND);stale.stages[1].total=6
 assert.equal(matchesLandRules(stale),false)
 const wrongOrder=structuredClone(LAND);[wrongOrder.order[3],wrongOrder.order[4]]=[wrongOrder.order[4],wrongOrder.order[3]]
 assert.equal(matchesLandRules(wrongOrder),false)
})
