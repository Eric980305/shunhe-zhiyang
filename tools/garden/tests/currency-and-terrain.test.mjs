import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {runInNewContext} from 'node:vm'
import {freshGarden,localAction,restoreGarden} from '../../../mobile/pages/herb-garden/model.js'
import {currentOffers,orderRows} from '../../../mobile/pages/herb-garden/orders.js'
import {LIFE_RULES,lifeCell,freeLifeCell,decorationFor,placementValid,firstDecorationSpace,ingotExchangeQuote,coinExchangeQuote} from '../../../mobile/pages/herb-garden/garden-life.js'

const now=1800000000000
test('The newly marked east field margin and bridge-side leaves are forbidden without closing the south lawn',()=>{
 const at=(x,y)=>{const p=lifeCell(x/1024,y/1536);return freeLifeCell(p.x,p.y)}
 for(const p of [[630,775],[640,780],[550,1330],[560,1330]])assert.equal(at(...p),false,'marked exclusion '+p)
 for(const p of [[500,1300],[490,1285],[520,1300]])assert.equal(at(...p),true,'retained lawn '+p)
})
test('The newly marked lower-left plain lawn permits a complete grass footprint while the rock edge stays protected',()=>{
 const state=freshGarden(now),at=(x,y)=>lifeCell(x/1024,y/1536)
 for(const p of [[450,1260],[460,1260],[460,1275]]){const c=at(...p);assert.equal(placementValid(state.decorations,decorationFor('grass'),c.x,c.y,0),true,'clear lawn '+p)}
 const rock=at(405,1265);assert.equal(freeLifeCell(rock.x,rock.y),false)
})
test('Reverse exchange converts each owned ingot to20coins and a round trip cannot create currency',()=>{
 const state=freshGarden(now);state.coins=127;state.ingots=3
 const coins=localAction(state,{type:'exchange_coins',currency:'coins',count:2},now).state
 assert.equal(coins.coins,167);assert.equal(coins.ingots,1)
 const returned=localAction(coins,{type:'exchange_ingots',currency:'ingots',count:2},now).state
 assert.equal(returned.coins,state.coins);assert.equal(returned.ingots,state.ingots)
 assert.deepEqual(returned.decorations,state.decorations);assert.deepEqual(returned.peach,state.peach)
})
test('Reverse quotes cap by owned ingots and receiving-wallet capacity, never allowing fractional or invalid amounts',()=>{
 assert.deepEqual(coinExchangeQuote(3,'2',127),{valid:true,count:2,coins:40,maximum:3,error:''})
 for(const count of [0,-1,true,1.5,'1e3',4])assert.equal(coinExchangeQuote(3,count,127).valid,false)
 assert.equal(coinExchangeQuote(1,1,Number.MAX_SAFE_INTEGER-10).valid,false)
 const state=freshGarden(now);state.ingots=1;const before=structuredClone(state)
 assert.throws(()=>localAction(state,{type:'exchange_coins',currency:'ingots',count:1},now),/方向/)
 assert.throws(()=>localAction(state,{type:'exchange_coins',currency:'coins',count:2},now),/元宝不足/)
 assert.deepEqual(state,before)
})
test('Follow-up blue-circle south lawn accepts decorations without opening riverbank plants',()=>{
 const at=(x,y)=>{const p=lifeCell(x/1024,y/1536);return freeLifeCell(p.x,p.y)}
 for(const p of [[500,1300],[490,1285],[520,1300]])assert.equal(at(...p),true,'blue lawn '+p)
 for(const p of [[405,1265],[580,1180],[600,1340]])assert.equal(at(...p),false,'riverbank plants '+p)
})
test('Follow-up red-circle west-field flowers and clinic-pot gap have no buildable cells',()=>{
 const at=(x,y)=>{const p=lifeCell(x/1024,y/1536);return freeLifeCell(p.x,p.y)}
 for(const p of [[187,804],[193,880],[460,1100],[470,1125]])assert.equal(at(...p),false,'red scenery '+p)
 for(const p of [[230,625],[675,600],[580,900]])assert.equal(at(...p),true,'previously approved lawn '+p)
})
test('Old balances, ownership and claimed flowers survive adding an empty ingot wallet',()=>{
 const old=freshGarden(now);old.coins=147;old.peach={received:15,claimed:[3,5]};delete old.ingots
 const copy=restoreGarden(old,now);assert.equal(copy.ingots,0);assert.equal(copy.coins,147);assert.deepEqual(copy.peach,old.peach);assert.deepEqual(copy.decorations,old.decorations)
})
test('Exchange quotes20coins per ingot, preserves remainders and rejects invalid or unaffordable quantities',()=>{
 const state=freshGarden(now);state.coins=147
 assert.deepEqual(ingotExchangeQuote(147,'7'),{valid:true,count:7,coins:140,maximum:7,error:''})
 const done=localAction(state,{type:'exchange_ingots',currency:'ingots',count:7},now).state
 assert.equal(done.coins,7);assert.equal(done.ingots,7);assert.deepEqual(done.decorations,state.decorations)
 for(const count of [0,-1,1.5,true,Number.MAX_SAFE_INTEGER])assert.throws(()=>localAction(state,{type:'exchange_ingots',currency:'ingots',count},now))
 assert.throws(()=>localAction(state,{type:'exchange_ingots',count:1},now),/更新客户端/)
 assert.equal(state.coins,147);assert.equal(state.ingots,0)
})
test('Decoration purchases debit only explicitly selected ingots; coins cannot pay the old command',()=>{
 const state=freshGarden(now);state.coins=700
 const exchanged=localAction(state,{type:'exchange_ingots',currency:'ingots',count:35},now).state
 const bought=localAction(exchanged,{type:'buy_decoration',currency:'ingots',item:'grass',layoutRevision:0},now).state
 assert.equal(bought.coins,0);assert.equal(bought.ingots,5);assert.equal(bought.decorations.bag.grass,5)
 assert.throws(()=>localAction(state,{type:'buy_decoration',item:'grass',layoutRevision:0},now),/改用元宝/)
 assert.throws(()=>localAction(state,{type:'buy_decoration',currency:'ingots',item:'grass',layoutRevision:0},now),/元宝不足/)
})
test('Clinic quotes show1–3ingots, preserve their coin reward and cannot be delivered twice',()=>{
 let state=freshGarden(now);state.items={bohe:33};const offer=currentOffers(state)[0],row=orderRows(state)[0]
 assert.equal(row.ingots,1)
 const done=localAction(state,{type:'fulfill_order',offerId:offer.id},now).state
 assert.equal(done.ingots,1);assert.equal(done.coins,state.coins+row.total);assert.equal(done.xp,state.xp+row.xp)
 assert.throws(()=>localAction(done,{type:'fulfill_order',offerId:offer.id},now),/已更新/)
})
test('Annotated lawn areas are usable while purple flowers, fences, river rocks and clinic pots reject cells',()=>{
 const at=(x,y)=>{const p=lifeCell(x/1024,y/1536);return freeLifeCell(p.x,p.y)}
 for(const p of [[230,625],[675,600],[580,900]])assert.equal(at(...p),true,'clear lawn '+p)
 for(const p of [[930,735],[585,1090],[400,1170],[405,1265],[810,790],[580,1180]])assert.equal(at(...p),false,'fixed scenery '+p)
 const state=freshGarden(now);state.decorations.placed=[]
 for(const item of LIFE_RULES.items){const p=firstDecorationSpace(state.decorations,item);assert.ok(p,item.id+' needs a legal area');assert.equal(placementValid(state.decorations,item,p.x,p.y,0),true)}
})
test('Personal-center entry delegates to the shared authenticated garden navigation',()=>{
 const source=fs.readFileSync(new URL('../../../mobile/pages/profile/profile.vue',import.meta.url),'utf8')
 assert.match(source,/@click="openGarden"/);assert.match(source,/进入我的本草药园/)
 const calls=[],context={AppMeta:{},AppIcon:{},AppUpdate:{},tr:a=>a,openOwnGarden:()=>calls.push('guarded-garden-entry'),uni:{navigateTo:()=>{throw Error('Unprotected navigation')}}}
 runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import .*$/gm,'').replace('export default','definition ='),context)
 context.definition.methods.openGarden.call({})
 assert.deepEqual(calls,['guarded-garden-entry'])
})
