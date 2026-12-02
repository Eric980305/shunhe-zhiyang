import assert from 'node:assert/strict'
import test from 'node:test'
import { CROPS, TIERS, unlockedPlots } from '../../../mobile/pages/herb-garden/catalog.js'
import { gardenTier, gardenUpgrade, tierUnlocks, EXPERIENCE_SOURCES } from '../../../mobile/pages/herb-garden/progression.js'
import { freshGarden, localAction } from '../../../mobile/pages/herb-garden/model.js'

const now = 1800000000000

test('The annotated level2 account clearly has enough cumulative XP and lacks one coin',()=>{
 const state=Object.assign(freshGarden(now),{level:2,xp:77,coins:139})
 const shown=gardenUpgrade(state)
 assert.equal(shown.target,3);assert.equal(shown.experience,40);assert.equal(shown.experiencePercent,100)
 assert.equal(shown.xpMissing,0);assert.equal(shown.cost,140);assert.equal(shown.coinsMissing,1)
 assert.equal(shown.canUpgrade,false);assert.equal(shown.button,'还差1铜钱')
 assert.deepEqual(shown.crops.map(crop=>crop.id),['shanzha','biandou']);assert.equal(shown.newPlots,2)
 const before=structuredClone(state);assert.throws(()=>localAction(state,{type:'upgrade'},now),/铜钱不足/);assert.deepEqual(state,before)
 state.coins=140;state.jobs=[{id:'existing',item:'bohe',count:1,collected:0,startedAt:now,seconds:13}]
 const after=localAction(state,{type:'upgrade'},now).state
 assert.equal(after.level,3);assert.equal(after.coins,30);assert.equal(after.xp,77)
 assert.equal(after.seeds.shanzha,3);assert.equal(unlockedPlots(after.level),5);assert.deepEqual(after.jobs,state.jobs)
})

test('Distinct garden images follow every tier boundary; promotion and maximum never promise false rewards',()=>{
 const expected=[[1,0],[5,0],[6,1],[10,1],[11,2],[20,2],[21,3],[30,3]]
 for(const [level,index] of expected)assert.equal(gardenTier(level).index,index)
 for(const tier of TIERS)assert.equal(gardenTier(tier.min).name,tier.name)
 const state=Object.assign(freshGarden(now),{level:5,xp:1000,coins:99999})
 assert.equal(gardenUpgrade(state).nextTier.name,'百草新园')
 state.level=20;assert.equal(gardenUpgrade(state).nextTier.name,'本草桃源')
 state.level=30;const last=gardenUpgrade(state)
 assert.equal(last.maximum,true);assert.equal(last.canUpgrade,false);assert.equal(last.cost,0)
 assert.equal(last.experience,0);assert.equal(last.newPlots,0);assert.equal(last.nextTier,null)
 assert.deepEqual(last.crops,[]);assert.equal(last.target,30);assert.equal(last.button,'已达最高等级')
})

test('Reward history distinguishes initial unlocks, later seed gifts and fungus packages',()=>{
 const first=tierUnlocks(TIERS[0]);assert.equal(first.find(crop=>crop.id==='bohe').gift,'开园即可种植')
 assert.equal(first.find(crop=>crop.id==='zisuye').gift,'开园即可种植')
 assert.equal(first.find(crop=>crop.id==='shanzha').gift,'解锁种植 · 赠送3株')
 assert.equal(tierUnlocks(TIERS[1]).find(crop=>crop.id==='fuling').gift,'解锁种植 · 赠送3包')
 assert.deepEqual(TIERS.flatMap(tier=>tierUnlocks(tier).map(crop=>crop.id)).sort(),CROPS.map(crop=>crop.id).sort())
 assert.ok(tierUnlocks(TIERS[3]).some(crop=>crop.id==='qianshi'))
})

test('Experience explanations match real harvested, collected and order earnings',()=>{
 let state=freshGarden(now);state.plots[0].readyAt=now
 state=localAction(state,{type:'harvest',plot:0},now).state;assert.equal(state.xp,5)
 state=localAction(state,{type:'start_area',area:0,item:'bohe',count:1},now).state
 assert.equal(state.xp,5)
 state=localAction(state,{type:'collect',job:state.jobs[0].id},now+13000).state;assert.equal(state.xp,8)
 state.items.bohe=3
 state=localAction(state,{type:'order',slot:0,order:state.orders[0]},now+12000).state;assert.equal(state.xp,23)
 assert.match(EXPERIENCE_SOURCES[0].amount,/每收获1份.*1/)
 assert.match(EXPERIENCE_SOURCES[1].amount,/每领取1份.*3/)
 assert.match(EXPERIENCE_SOURCES[2].amount,/15～55/)
})
