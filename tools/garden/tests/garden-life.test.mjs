import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {sceneGeometry} from '../../../mobile/pages/herb-garden/scene.js'
import {farmLayout,fieldShiftX} from '../../../mobile/pages/herb-garden/layout.js'
import { freshGarden,localAction,restoreGarden } from '../../../mobile/pages/herb-garden/model.js'
import { LIFE_RULES,decorationFor,firstDecorationSpace,placementValid,decorationCells,lifePoint,lifeCell,freeLifeCell } from '../../../mobile/pages/herb-garden/garden-life.js'

test('Life rules match both runtimes, with the exact six increasing reward tiers',()=>{
 const server=JSON.parse(fs.readFileSync(new URL('../server/garden-life-rules.json',import.meta.url)))
 assert.deepEqual(LIFE_RULES,server)
 assert.deepEqual(LIFE_RULES.rewards.map(r=>r.flowers),[3,5,10,15,20,30])
 for(let i=1;i<LIFE_RULES.rewards.length;i++)assert.ok(LIFE_RULES.rewards[i].coins>LIFE_RULES.rewards[i-1].coins)
})
test('Legacy garden retains its resources and receives the starter decorations only once',()=>{
 const legacy=freshGarden(1800000000000);delete legacy.decorations;delete legacy.peach
 const migrated=restoreGarden(legacy,1800000000000)
 assert.equal(migrated.coins,legacy.coins);assert.deepEqual(migrated.plots,legacy.plots)
 const recalled=localAction(migrated,{type:'recall_decorations',layoutRevision:0},1800000000000).state
 const reopened=restoreGarden(recalled,1800000000000)
 assert.equal(reopened.decorations.placed.length,0);assert.equal(reopened.decorations.bag.peach_pond,1)
})
test('Quarter-turn placement swaps the footprint, and map hit coordinates survive panning and viewport changes',()=>{
 const item=decorationFor('bamboo_fence')
 assert.deepEqual(decorationCells(item,3,4,0),[{x:3,y:4},{x:4,y:4},{x:5,y:4}])
 assert.deepEqual(decorationCells(item,3,4,1),[{x:3,y:4},{x:3,y:5},{x:3,y:6}])
 for(const [x,y] of [[0,0],[10,12],[23,19]]){
  const p=lifePoint(x,y);assert.deepEqual(lifeCell(p.x,p.y),{x,y})
 }
})
test('Local placement and recall conserve ownership; invalid overlap cannot consume anything',()=>{
 const original=freshGarden(1800000000000),item=decorationFor('bonsai'),p=firstDecorationSpace(original.decorations,item)
 const placed=localAction(original,{type:'place_decoration',item:item.id,...p,rotation:0,layoutRevision:0},1800000000000).state
 assert.equal(original.decorations.bag.bonsai,1);assert.equal(placed.decorations.bag.bonsai,0)
 assert.equal(placementValid(placed.decorations,decorationFor('grass'),p.x,p.y,0),false)
 const snapshot=JSON.stringify(placed)
 assert.throws(()=>localAction(placed,{type:'place_decoration',item:'grass',...p,rotation:0,layoutRevision:1},1800000000000),/不能放置/)
 assert.equal(JSON.stringify(placed),snapshot)
 const recalled=localAction(placed,{type:'recall_decoration',instance:placed.decorations.placed.at(-1).id,layoutRevision:1},1800000000000).state
 assert.deepEqual(recalled.decorations.bag,original.decorations.bag)
})
test('All flower tiers are additive and claimed once without deducting received flowers',()=>{
 let state=freshGarden(1800000000000);state.peach.received=30
 const coins=state.coins
 for(const reward of LIFE_RULES.rewards){
  state=localAction(state,{type:'claim_flowers',threshold:reward.flowers},1800000000000).state
  assert.equal(state.peach.received,30)
  assert.throws(()=>localAction(state,{type:'claim_flowers',threshold:reward.flowers},1800000000000),/已经领取/)
 }
 assert.equal(state.coins,coins+LIFE_RULES.rewards.reduce((n,r)=>n+r.coins,0))
 assert.equal(state.peach.claimed.length,6)
 assert.equal(state.decorations.bag.tea_seat,1)
 assert.throws(()=>localAction(freshGarden(),{type:'claim_flowers',threshold:3}),/尚未达到/)
})


test('Editable cells reserve every crop plot across supported phone and tablet viewports',()=>{
 for(const [w,h,top,bottom]of[[320,568,20,0],[390,844,47,34],[430,932,47,34],[650,1000,24,20]]){
  const map=sceneGeometry(w,h,true)
  for(const tile of farmLayout(w,h,top,bottom)){
   const p=lifeCell((tile.x+fieldShiftX(w)-map.x)/map.width,(tile.y-map.y)/map.height)
   assert.equal(freeLifeCell(p.x,p.y),false)
  }
 }
 const initial=freshGarden().decorations,pond=initial.placed[0]
 assert.equal(placementValid(initial,decorationFor(pond.item),pond.x,pond.y,pond.rotation,pond.id),true)
})
