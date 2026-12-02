import {itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {herbUnlocked} from '../../../mobile/pages/herb-garden/growth.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { CROPS, RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, localAction, restoreGarden, refreshGarden } from '../../../mobile/pages/herb-garden/model.js'
import { ORDER_RULES, currentOffers, orderRows, orderGeneration, orderLevel, matchesOrderRules } from '../../../mobile/pages/herb-garden/orders.js'

const now = 1800000000000
const refresh = state => localAction(state, { type:'refresh_orders', generation:orderGeneration(state) }, now).state
const deliver = (state,id) => localAction(state, { type:'fulfill_order', offerId:id }, now).state
const withoutMetadata = state => { const copy=structuredClone(state); for (const key of ['clinicOrders','logs','revision','adDay']) delete copy[key];return copy }

test('The clinic catalog and capability exactly match Python, with distinct illustrated roles',()=>{
 assert.deepEqual(ORDER_RULES,JSON.parse(fs.readFileSync(new URL('../server/order-rules.json',import.meta.url))))
 assert.equal(matchesOrderRules(structuredClone(ORDER_RULES)),true)
 assert.equal(matchesOrderRules({...ORDER_RULES,delivery:'partial'}),false)
 assert.equal(matchesOrderRules(undefined),false)
 assert.equal(new Set(ORDER_RULES.visitors.map(v=>v.portrait)).size,9)
 assert.deepEqual(ORDER_RULES.visitors.map(v=>v.portrait).sort(),[0,1,2,3,4,5,6,7,8])
 for(const template of ORDER_RULES.templates) { assert.ok(template.xp>=15&&template.xp<=70);assert.ok(orderLevel(template)>=1);assert.ok(ORDER_RULES.visitors.some(v=>v.id===template.visitor)) }
})

test('Every level refreshes repeatedly into distinct unlocked offers without spending or progressing',()=>{
 for(let level=1;level<=30;level++) {
  let state=freshGarden(now);state.level=level;state.items={raw_bohe:33,bohe:9};state.reserved={raw_bohe:1};state.adDay='2027-01-15'
  refreshGarden(state,now);const before=withoutMetadata(state)
  for(let n=0;n<25;n++) {
   const previous=currentOffers(state),next=refresh(state),offers=currentOffers(next)
   assert.deepEqual(withoutMetadata(next),before)
   assert.equal(new Set(offers.map(o=>o.templateId)).size,3)
   assert.ok(offers.every(o=>orderLevel(o)<=level))
   for(const offer of offers.filter(o=>previous.some(old=>old.templateId===o.templateId))) {
    const otherFresh=ORDER_RULES.templates.filter(t=>t.rarity===offer.rarity && Object.keys(t.needs).every(id=>herbUnlocked(itemFor(id),state)) && !previous.some(old=>old.templateId===t.id) && !offers.some(o=>o.templateId===t.id))
    assert.equal(otherFresh.length,0,'prefer unseen offers within each eligible rarity')
   }
   assert.equal(orderGeneration(next),n+1);assert.deepEqual(next.orders,[0,1,2]);state=next
  }
 }
})

test('Old quotes survive restoration and first delivery preserves the other two offered rewards',()=>{
 let state=freshGarden(now);state.items={bohe:33};state.orders=[0,4,5]
 const offers=currentOffers(state),saved=structuredClone(state)
 assert.deepEqual(currentOffers(restoreGarden(state,now)),offers)
 assert.equal(state.clinicOrders,undefined)
 state=deliver(state,offers[0].id)
 assert.equal(state.items.bohe,30);assert.equal(state.coins,364);assert.equal(state.xp,15);assert.equal(state.fulfilled,1)
 assert.deepEqual(state.clinicOrders.offers.slice(1),offers.slice(1))
 assert.deepEqual(state.orders,saved.orders);assert.deepEqual(saved.items,{bohe:33})
 assert.throws(()=>localAction(state,{type:'order',slot:0},now),/按新清单/)
 assert.throws(()=>deliver(state,offers[0].id),/已更新/)
})

test('Mixed herbs and medicine orders check every item and level before any debit; complete once',()=>{
 let state=freshGarden(now);state.level=12;state.items=Object.fromEntries([...CROPS,...RECIPES].map(i=>[i.id,100]))
 for(let n=0;n<20&&!currentOffers(state).some(o=>Object.keys(o.needs).length>1);n++)state=refresh(state)
 const offer=currentOffers(state).find(o=>Object.keys(o.needs).length>1),entries=Object.entries(offer.needs)
 assert.ok(offer)
 const missing=structuredClone(state);missing.items[entries.at(-1)[0]]=entries.at(-1)[1]-1
 const before=structuredClone(missing)
 assert.throws(()=>deliver(missing,offer.id),/还差1份/);assert.deepEqual(missing,before)
 const locked=structuredClone(state);locked.level=orderLevel(offer)-1
 assert.throws(()=>deliver(locked,offer.id),/尚未解锁/)
 const done=deliver(state,offer.id)
 for(const[id,n]of entries)assert.equal(done.items[id],state.items[id]-n)
 assert.equal(done.coins,state.coins+offer.base+offer.bonus);assert.equal(done.xp,state.xp+offer.xp)
 const others=currentOffers(state).filter(o=>o.id!==offer.id)
 for(const other of others)assert.deepEqual(currentOffers(done).find(o=>o.id===other.id),other)
 assert.throws(()=>deliver(done,offer.id),/已更新/)
 assert.deepEqual(restoreGarden(done,now).clinicOrders,done.clinicOrders)
})

test('Demand, stock and shortfalls are separate, and stale generation or batch payloads cost nothing',()=>{
 const legacy=freshGarden(now);legacy.items={bohe:33}
 const row=orderRows(legacy)[0];assert.equal(row.needs[0].needed,3);assert.equal(row.needs[0].owned,33);assert.equal(row.needs[0].missing,0);assert.equal(row.total,84)
 const state=refresh(legacy),before=structuredClone(state)
 assert.throws(()=>localAction(state,{type:'refresh_orders',generation:0},now),/已更新/)
 assert.throws(()=>localAction(state,{type:'refresh_orders',generation:true},now),/已更新/)
 assert.throws(()=>localAction(state,{type:'refresh_orders',generation:1,count:2},now),/每次只能/)
 assert.throws(()=>deliver(state,'legacy-0-0'),/已更新/);assert.deepEqual(state,before)
})
