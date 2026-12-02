import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import {CLINIC_TIMING,clinicActor,clinicPoint,clinicProfile,reconcileClinicActors,createClinicService} from '../../../mobile/pages/herb-garden/clinic-scene.js'
import {CLINIC_ARTWORK_META,CLINIC_ARTWORK_KEYS} from '../../../mobile/pages/herb-garden/clinic-artwork.js'
import {ENTRY_ARTWORK_KEYS} from '../../../mobile/pages/herb-garden/garden-entry.js'
import {currentOffers} from '../../../mobile/pages/herb-garden/orders.js'
import {garden} from './garden-fixture.mjs'
const flush=()=>new Promise(resolve=>setImmediate(resolve))
function control(options={}) {
 let now=0,next=1;const timers=new Map(),events=[],calls=[],paid=[]
 const order={id:'stable-quote',ready:true,...options.order}
 const service=createClinicService({orderFor:id=>id===order.id?order:null,blocked:()=>false,submit:async(id,retry)=>{calls.push({id,retry});return options.result || {ok:true}},phase:(id,stage)=>events.push(stage),settled:(id,result)=>paid.push({id,result}),clock:()=>now,schedule:(fn,ms)=>{const id=next++;timers.set(id,{at:now+ms,fn});return id},cancelTimer:id=>timers.delete(id),...options})
 return{service,order,events,calls,paid,async step(ms){now+=ms;for(const [id,t] of timers)if(t.at<=now){timers.delete(id);t.fn()}await flush()}}
}

test('the person reaches the desk before one submission, then leaves before one reward presentation',async()=>{
 const c=control(),first=c.service.serve(c.order.id)
 assert.deepEqual(c.events,['approaching']);assert.equal(c.calls.length,0)
 assert.equal(await c.service.serve(c.order.id),false,'a second tap cannot submit')
 await c.step(CLINIC_TIMING.approach-1);assert.equal(c.calls.length,0)
 await c.step(1);assert.equal(c.calls.length,1);assert.deepEqual(c.events,['approaching','submitting','handoff']);assert.equal(c.paid.length,0)
 await c.step(CLINIC_TIMING.handoff);assert.equal(c.events.at(-1),'leaving');assert.equal(c.paid.length,0)
 await c.step(CLINIC_TIMING.leave);assert.equal(await first,true);assert.equal(c.paid.length,1);assert.equal(c.events.at(-1),'done');assert.equal(c.calls.length,1)
})
test('hiding or closing before the desk cancels all presentation timers without submitting',async()=>{
 const c=control(),pending=c.service.serve(c.order.id);c.service.cancel();assert.equal(await pending,false);await c.step(100000);assert.equal(c.calls.length,0);assert.equal(c.paid.length,0)
})
test('a changed quote or missing stock during the walk prevents the action and returns the visitor',async()=>{
 const c=control(),pending=c.service.serve(c.order.id);c.order.ready=false;await c.step(CLINIC_TIMING.approach);assert.equal(c.events.at(-1),'returning');assert.equal(c.calls.length,0);await c.step(CLINIC_TIMING.return);assert.equal(await pending,false);assert.equal(c.paid.length,0)
})
test('insufficient energy or a blocked scene never starts walking or submits',async()=>{
 for(const options of [{order:{ready:false}},{blocked:()=>true}]){const c=control(options);assert.equal(await c.service.serve(c.order.id),false);assert.equal(c.calls.length,0);assert.deepEqual(c.events,[])}
})
test('a pending result is not a success and retry goes straight to the same quote confirmation',async()=>{
 const c=control({result:{ok:false,pending:true}}),pending=c.service.serve(c.order.id);await c.step(CLINIC_TIMING.approach);assert.equal(await pending,false);assert.equal(c.events.at(-1),'confirmation');assert.equal(c.paid.length,0)
 const retried=c.service.serve(c.order.id,true);await flush();assert.equal(await retried,false);assert.deepEqual(c.calls,[{id:c.order.id,retry:false},{id:c.order.id,retry:true}]);assert.equal(c.events.filter(x=>x==='approaching').length,1)
})
test('closing after actual settlement still presents its one earned receipt without another submission',async()=>{
 const c=control(),pending=c.service.serve(c.order.id);await c.step(CLINIC_TIMING.approach);assert.equal(c.events.at(-1),'handoff');c.service.cancel();assert.equal(await pending,true);assert.equal(c.calls.length,1);assert.equal(c.paid.length,1)
})
test('an outgoing paid visitor holds their slot until departure and replacement cannot duplicate them',()=>{
 const orders=[0,1,2].map(slot=>({id:'quote-'+slot,visitor:'apprentice',needs:[],name:'小禾'+slot})),actors=orders.map((o,i)=>({...clinicActor(o,i,0),stage:'waiting'}))
 const updated=[{...orders[0],id:'replacement'},orders[1],orders[2]],held=reconcileClinicActors(actors,updated,2000,'quote-0')
 assert.equal(held.length,3);assert.equal(held[0].id,'quote-0');assert.ok(!held.some(a=>a.id==='replacement'))
 held[0]={...held[0],stage:'leaving',phaseAt:2000,from:{x:52,y:74}}
 assert.ok(!reconcileClinicActors(held,updated,3499).some(a=>a.id==='replacement'))
 const arrived=reconcileClinicActors(held,updated,3500);assert.equal(arrived.length,3);assert.equal(arrived.find(a=>a.slot===0).id,'replacement');assert.equal(new Set(arrived.map(a=>a.id)).size,3)
})
test('a new quote refills every departed seat even when its visitor name matches someone still waiting',()=>{
 const people=[{visitor:'elder',name:'林伯'},{visitor:'apprentice',name:'小禾'},{visitor:'master',name:'顾师傅'}]
 for(let slot=0;slot<3;slot++){
  const orders=people.map((person,i)=>({...person,id:'clinic-1-'+i+'-original',templateId:'original-'+i,needs:{bohe:1}}))
  const actors=orders.map((order,i)=>({...clinicActor(order,i,0),stage:'waiting'}))
  const replacement={...orders[(slot+1)%3],id:'clinic-2-'+slot+'-replacement',templateId:'new-template-'+slot,needs:{bohe:2}}
  const updated=orders.map((order,i)=>i===slot?replacement:order),before=JSON.stringify(updated)
  actors[slot]={...actors[slot],stage:'leaving',phaseAt:2000,from:{x:52,y:74}}
  assert.ok(!reconcileClinicActors(actors,updated,3499).some(a=>a.id===replacement.id),'Do not overlap the departing visitor')
  let next=reconcileClinicActors(actors,updated,3500)
  assert.equal(next.length,3,'A matching display name on another quote must not leave this seat empty')
  assert.equal(next.find(actor=>actor.slot===slot)?.id,replacement.id)
  for(let time=3680;time<8000;time+=180)next=reconcileClinicActors(next,updated,time)
  assert.equal(next.find(actor=>actor.id===replacement.id)?.stage,'waiting')
  assert.equal(new Set(next.map(actor=>actor.slot)).size,3)
  assert.equal(new Set(next.map(actor=>actor.id)).size,3)
  assert.equal(JSON.stringify(updated),before,'Rendering must not rewrite or refresh real orders')
 }
})
test('refreshing changes only actor projections, and unserved people leave without earning a receipt',()=>{
 const order={id:'old',visitor:'elder',needs:{bohe:3},name:'林伯'},original=JSON.stringify(order),a=clinicActor(order,0,0)
 const actors=reconcileClinicActors([a],[{...order,id:'new'}],2300);assert.equal(actors[0].stage,'leaving');assert.equal(JSON.stringify(order),original)
 for(const stage of ['entering','waiting','approaching','submitting','handoff','leaving','returning']){const p=clinicPoint({...a,stage,phaseAt:0},900);assert.ok(p.x>=0&&p.x<=100&&p.y>=0&&p.y<=100)}
})
test('matching visitor labels keep independent stable quotes visible and refill only after departure',()=>{
 const person={visitor:'master',name:'顾师傅',needs:{bohe:2}},orders=[{...person,id:'clinic-7-0-new'},{...person,id:'clinic-5-1-old'},{...person,visitor:'pharmacist',name:'沈娘',id:'clinic-5-2-other'}]
 const actors=reconcileClinicActors([],orders,0);assert.equal(actors.length,3);assert.ok(actors.some(a=>a.id==='clinic-5-1-old'));assert.ok(actors.some(a=>a.id==='clinic-7-0-new'));assert.equal(new Set(actors.map(a=>a.id)).size,3);assert.equal(orders.length,3)
 const old=actors.find(a=>a.id==='clinic-5-1-old');old.stage='leaving';old.phaseAt=2000
 const updated=[orders[0],{...person,id:'clinic-8-1-later'},orders[2]]
 assert.ok(!reconcileClinicActors(actors,updated,3499).some(a=>a.id==='clinic-8-1-later'))
 const arrived=reconcileClinicActors(actors,updated,3500)
 assert.ok(arrived.some(a=>a.id==='clinic-8-1-later'));assert.ok(arrived.some(a=>a.id==='clinic-7-0-new'));assert.equal(arrived.length,3)
})
test('three matching appointment templates get distinct stable guests without hiding any quote',()=>{
 const orders=[0,1,2].map(i=>({id:'clinic-duplicates-'+i,visitor:'apprentice',name:'药徒 · 小禾',text:'小禾带着药单来备药。',needs:{bohe:i+1}})),original=JSON.stringify(orders)
 let actors=reconcileClinicActors([],orders,0)
 const guests=list=>list.map(actor=>actor.guest || {name:actor.order.name,sprite:clinicProfile(actor.order).sprite})
 assert.equal(actors.length,3)
 assert.equal(new Set(guests(actors).map(guest=>guest.name)).size,3,'Simultaneous visitors must not share the same name')
 assert.equal(new Set(guests(actors).map(guest=>guest.sprite)).size,3,'Simultaneous visitors must have distinct character sprites')
 const identities=JSON.stringify(guests(actors))
 for(let now=180;now<4000;now+=180)actors=reconcileClinicActors(actors,orders.map(order=>({...order,energyReady:true})),now)
 assert.equal(JSON.stringify(guests(actors)),identities,'Quantities/energy ticks must not change a waiting visitor identity')
 assert.equal(JSON.stringify(orders),original,'Presentation must preserve stored quotes and story text')
 assert.deepEqual(actors.map(actor=>actor.id),orders.map(order=>order.id))
})
test('demand mood is independent of rank while the scene distinguishes pharmacy roles and gentry',()=>{
 const a={visitor:'thirst',name:'许先生',needs:{bohe:3}};assert.deepEqual(clinicProfile({...a,rarity:'common'}).mood,clinicProfile({...a,rarity:'epic'}).mood)
 assert.equal(clinicProfile({...a,rarity:'epic'}).status,'仕宦来客');assert.equal(clinicProfile({...a,visitor:'apprentice'}).status,'药徒');assert.equal(clinicProfile({...a,visitor:'master'}).status,'药师')
})
test('the parent handover uses the original action, spends20 once and defers only its actual receipt',async()=>{
 const f=garden(),v=f.state;v.visible=true;v.panel='clinic-interior';v.state.items.bohe=3
 const offer=currentOffers(v.state)[0],before={coins:v.state.coins,energy:v.state.energy,fulfilled:v.state.fulfilled},result=await v.deliverClinicOrder(offer.id)
 assert.equal(result.ok,true);assert.equal(v.state.energy,before.energy-20);assert.equal(v.state.coins,before.coins+offer.base+offer.bonus);assert.equal(v.state.fulfilled,before.fulfilled+1);assert.equal(v.state.items.bohe,0)
 assert.equal(v.rewardReceipt,null);assert.equal(v.clinicReceipt.offerId,offer.id)
 v.finishClinicDelivery({id:'another-quote'});assert.equal(v.rewardReceipt,null)
 v.finishClinicDelivery({id:offer.id});const receipt=v.rewardReceipt;assert.ok(receipt);assert.equal(v.clinicReceipt,null);v.finishClinicDelivery({id:offer.id});assert.equal(v.rewardReceipt,receipt);assert.equal(v.state.fulfilled,before.fulfilled+1)
 v.disposeEntry()
})
test('failed handover and foreign pending retries never mutate stock, energy or rewards',async()=>{
 const f=garden(),v=f.state;v.visible=true;v.panel='clinic-interior';const offer=currentOffers(v.state)[0],before=JSON.stringify(v.state)
 assert.equal((await v.deliverClinicOrder(offer.id,true)).ok,false);assert.equal(JSON.stringify(v.state),before)
 assert.equal((await v.deliverClinicOrder(offer.id)).ok,false);assert.equal(JSON.stringify(v.state),before);assert.equal(v.clinicReceipt,null);v.disposeEntry()
})
test('the three unchanged scene images retain transparency and are predecoded before garden entry',()=>{
 let total=0
 for(const key of CLINIC_ARTWORK_KEYS){const spec=CLINIC_ARTWORK_META[key],data=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/'+spec.file,import.meta.url));total+=data.length;assert.equal(data.length,spec.bytes);assert.equal(crypto.createHash('sha256').update(data).digest('hex'),spec.sha256);assert.ok(ENTRY_ARTWORK_KEYS.includes(key));assert.ok(data.length<200000)
  if(spec.file.endsWith('.png')){let trns=false;for(let i=8;i<data.length;){const n=data.readUInt32BE(i),kind=data.toString('ascii',i+4,i+8);if(kind==='tRNS'){trns=true;assert.ok(data.subarray(i+8,i+8+n).includes(0))}i+=n+12}assert.ok(trns,'sprite atlas must keep real transparent pixels')}
 }
 assert.ok(total<600000)
})
