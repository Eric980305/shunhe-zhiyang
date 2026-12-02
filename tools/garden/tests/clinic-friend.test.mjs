import test from 'node:test'
import assert from 'node:assert/strict'
import {garden} from './garden-fixture.mjs'
import {currentOffers,orderRows} from '../../../mobile/pages/herb-garden/orders.js'
import {rewardSnapshot} from '../../../mobile/pages/herb-garden/reward-receipt.js'

function friendFixture(){
 const fixture=garden(),v=fixture.state
 Object.assign(v,{visible:true,mode:'online',serverOrdersReady:true,panel:'patients',visiting:{id:'friend-a',level:12,orders:currentOffers(v.state),friendDelivery:'visitor-inventory-single-reward-v1'}})
 return {fixture,v}
}
test('the current friend capability opens the same interactive room without changing the visit or inventory',()=>{
 const {v}=friendFixture(),before=JSON.stringify(v.state),visit=v.visiting
 v.openClinicInterior();assert.equal(v.panel,'clinic-interior');assert.equal(v.visiting,visit);assert.equal(JSON.stringify(v.state),before)
 v.disposeEntry()
})
test('friend quote eligibility follows the host response and preparing supplies returns to the visitors own workshop',()=>{
 const {v}=friendFixture(),offer=v.visiting.orders[0]
 v.state.level=30;for(const id of Object.keys(offer.needs))v.state.items[id]=100
 assert.equal(orderRows(v.state,[{...offer,deliverable:false}])[0].unlocked,false)
 assert.equal(orderRows(v.state,[{...offer,deliverable:true}])[0].unlocked,true)
 v.panel='clinic-interior';v.prepareClinicStock();assert.equal(v.visiting,null);assert.equal(v.panel,'pharmacy');assert.equal(v.clinicReturn,false)
 v.disposeEntry()
})
test('friend clinic routing and pending retries stay tied to the same host and quote',async()=>{
 const {v}=friendFixture(),calls=[];let refreshes=0;v.panel='clinic-interior'
 v.act=async(action,retry)=>{calls.push({action,retry});return true};v.refreshVisit=async()=>{refreshes++;return true}
 const id=v.visiting.orders[0].id
 assert.equal((await v.deliverClinicOrder(id)).ok,true)
 assert.deepEqual({...calls[0].action},{type:'deliver_friend_order',target:'friend-a',offerId:id})
 v.pendingCommand={id:'same-turn',action:calls[0].action}
 assert.equal((await v.deliverClinicOrder(id,true)).ok,true)
 assert.equal(calls[1].retry,true);assert.equal(calls[1].action,v.pendingCommand.action)
 assert.equal(refreshes,2,'A successful pending retry also replaces the host projection, including an initial pre-settlement failure')
 v.pendingCommand.action={...calls[0].action,target:'friend-b'}
 assert.equal((await v.deliverClinicOrder(id,true)).ok,false)
 v.disposeEntry()
})
test('a confirmed friend reward waits for its own host handoff and does not replay from another hall',()=>{
 const {v}=friendFixture();v.panel='clinic-interior'
 const action={type:'deliver_friend_order',target:'friend-a',offerId:v.visiting.orders[0].id},before=rewardSnapshot(v.state,action)
 assert.ok(before,'Friend rewards must use the same authoritative before/after receipt boundary')
 const after={...v.state,revision:v.state.revision+1,coins:v.state.coins+84,ingots:v.state.ingots+1,xp:v.state.xp+15}
 v.presentActionResult(action,before,{state:after},'one-turn')
 assert.equal(v.rewardReceipt,null);assert.equal(v.clinicReceipt.target,'friend-a')
 v.finishClinicDelivery({id:action.offerId,target:'friend-b'});assert.equal(v.rewardReceipt,null)
 v.finishClinicDelivery({id:action.offerId,target:'friend-a'});assert.ok(v.rewardReceipt);assert.equal(v.clinicReceipt,null)
 const receipt=v.rewardReceipt;v.finishClinicDelivery({id:action.offerId,target:'friend-a'});assert.equal(v.rewardReceipt,receipt)
 v.disposeEntry()
})
