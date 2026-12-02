import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { TOOLS, SHOP_RULES, matchesShopRules, purchaseMaximum, purchaseQuote } from '../../../mobile/pages/herb-garden/shop.js'
import { LAND } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, restoreGarden, localAction, jobReady } from '../../../mobile/pages/herb-garden/model.js'
const now=1800000000000

test('Purchase limits follow exact affordability, allow more than30 and retain30-unit sales/production', () => {
 let state=freshGarden(now); state.coins=10000
 assert.equal(purchaseMaximum(state.coins,12),833)
 assert.deepEqual(purchaseQuote('833',833,12),{valid:true,count:833,total:9996,error:''})
 for(const value of ['', '0','-1','1.5','1e2','834',true,'9007199254740992']) assert.equal(purchaseQuote(value,833,12).valid,false)
 state=localAction(state,{type:'buy',item:'bohe',count:833},now).state
 assert.equal(state.coins,4); assert.equal(state.seeds.bohe,839)
 const before=JSON.stringify(state)
 assert.throws(()=>localAction(state,{type:'buy',item:'bohe',count:1},now),/铜钱不足/)
 assert.equal(JSON.stringify(state),before)
 state.coins=1000
 state=localAction(state,{type:'buy_tool',item:'compost',count:100},now).state
 assert.equal(state.coins,0); assert.equal(state.tools.compost,100)
 for(const type of ['sell','produce','reserve']) assert.throws(()=>localAction(state,{type,item:'bohe',count:31},now),/1至30/)
 assert.equal(purchaseMaximum(0,12),0); assert.equal(purchaseMaximum(11,12),0)
})

test('One-click planting consumes mixed owned stock by seed price, following snake order without buying', () => {
 const state=freshGarden(now); state.level=6; state.coins=123
 state.seeds={bohe:10,zisuye:1,juhua:2,shanzha:1,huangqi:1,renshen:100}
 const starter=structuredClone(state.plots[0])
 const next=localAction(state,{type:'plant_all',item:'bohe'},now).state
 assert.deepEqual(LAND.order.slice(0,8).map(i=>next.plots[i].crop),['bohe','huangqi','shanzha','juhua','juhua','zisuye','bohe','bohe'])
 assert.deepEqual(next.plots[0],starter)
 assert.equal(next.coins,123); assert.equal(next.seeds.bohe,8); assert.equal(next.seeds.renshen,100)
 for(const id of ['huangqi','shanzha','juhua','zisuye']) assert.equal(next.seeds[id],0)
 assert.throws(()=>localAction(next,{type:'plant_all'},now),/空地/)
 const none=freshGarden(now); none.seeds={renshen:2}
 assert.throws(()=>localAction(none,{type:'plant_all'},now),/药苗不足/)
 assert.equal(none.coins,280)
 const one=freshGarden(now); one.seeds={bohe:1}
 const partial=localAction(one,{type:'plant_all'},now).state
 assert.equal(partial.plots[1].crop,'bohe'); assert.equal(partial.plots[2].crop,null)
})

test('New economy capability is explicit, and old or altered rules cannot trigger new spending semantics', () => {
 assert.equal(matchesShopRules(SHOP_RULES),true)
 assert.equal(matchesShopRules({revision:1,tools:TOOLS}),false)
 assert.equal(matchesShopRules({...SHOP_RULES,purchaseLimit:'30'}),false)
 assert.equal(matchesShopRules({...SHOP_RULES,autoPlant:'selected-item'}),false)
})

test('Existing saves retain inventory and balance while adding an empty optional tool bag', () => {
 const old=freshGarden(now); delete old.tools; old.coins=123; old.items.bohe=35
 const restored=restoreGarden(old,now)
 assert.equal(restored.coins,123); assert.equal(restored.items.bohe,35)
 assert.deepEqual(restored.tools,{})
 assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../server/catalog.json',import.meta.url))).tools,TOOLS)
})

test('Bought fertilizer is debited once, reduces the selected crop timer and cannot be wasted on ripe/empty land', () => {
 let state=freshGarden(now)
 state=localAction(state,{type:'buy_tool',item:'compost',count:2},now).state
 assert.equal(state.coins,260); assert.equal(state.tools.compost,2)
 state=localAction(state,{type:'plant',item:'zisuye',plot:1},now).state
 state=localAction(state,{type:'use_tool',item:'compost',plot:1},now).state
 assert.equal(state.plots[1].readyAt,now+5000); assert.equal(state.tools.compost,1)
 assert.throws(()=>localAction(state,{type:'use_tool',item:'compost',plot:2},now),/生长/)
 assert.throws(()=>localAction(state,{type:'use_tool',item:'compost',plot:1},now+5000),/生长/)
 assert.equal(state.tools.compost,1)
})

test('Workshop coupons advance a real batch, preserve partial collection and never create excess products', () => {
 let state=freshGarden(now); state.items.raw_bohe=10
 state=localAction(state,{type:'produce',item:'bohe',count:10},now).state
 state=localAction(state,{type:'buy_tool',item:'work_token',count:1},now).state
 const job=state.jobs[0].id
 state=localAction(state,{type:'use_tool',item:'work_token',job},now).state
 assert.equal(jobReady(state.jobs[0],now),2)
 assert.equal(state.tools.work_token,0)
 state=localAction(state,{type:'collect_all'},now).state
 assert.equal(state.items.bohe,2)
 state=localAction(state,{type:'collect_all'},now+200000).state
 assert.equal(state.items.bohe,10)
 assert.equal(state.jobs.length,0)
})
