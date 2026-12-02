import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {CLINIC_TIMING as timing} from '../../../mobile/pages/herb-garden/clinic-scene.js'

test('Actual emitted clinic keeps distinct guests and one delivery through hide/restore and matching-label refill',async()=>{
 const root=path.resolve(import.meta.dirname,'../../..'),release=JSON.parse(fs.readFileSync(path.join(root,'tools/garden/release.json')))
 const build=path.resolve(process.env.CLINIC_REFILL_BUILD || path.join(root,'.build/mobile',release.version,'mp-weixin'))
 let now=1800000000000,serial=0,definition
 const timers=new Map(),modules=new Map(),events=[],submissions=[]
 const schedule=(fn,ms,repeat=false)=>{const id=++serial;timers.set(id,{fn,at:now+ms,repeat:repeat?ms:0});return id}
 const context=vm.createContext({console,Date:class extends Date{static now(){return now}},setTimeout:(fn,ms)=>schedule(fn,ms),clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>schedule(fn,ms,true),clearInterval:id=>timers.delete(id),wx:{createComponent:value=>{definition=value}}})
 const vendor={reactive:value=>value,_export_sfc:(value,fields)=>Object.assign(value,Object.fromEntries(fields))}
 function load(relative){
  const file=path.resolve(build,relative)
  if(file===path.join(build,'common/vendor.js'))return vendor
  if(file===path.join(build,'common/i18n.js'))return {localeState:{current:'zh-CN'},tr:zh=>zh}
  if(modules.has(file))return modules.get(file).exports
  const module={exports:{}};modules.set(file,module)
  const execute=vm.runInContext('(function(require,module,exports){'+fs.readFileSync(file,'utf8')+'\n})',context,{filename:file})
  execute(name=>load(path.relative(build,path.resolve(path.dirname(file),name))),module,module.exports)
  return module.exports
 }
 const model=load('pages/herb-garden/model.js'),orders=load('pages/herb-garden/orders.js'),rules=load('pages/herb-garden/order-rules.js').ORDER_RULES
 let state=model.freshGarden(now);state.level=30
 for(const template of rules.templates)for(const id of Object.keys(template.needs))state.items[id]=1000
 let scenario
 for(let generation=0;generation<100&&!scenario;generation++){
  state=model.localAction(state,{type:'refresh_orders',generation:state.clinicOrders?.generation || 0},now).state
  const before=orders.orderRows(state),label=o=>o.visitor+'|'+o.name
  if(new Set(before.map(label)).size!==3)continue
  for(let slot=0;slot<3;slot++){
   const next=model.localAction(state,{type:'fulfill_order',offerId:before[slot].id},now).state,after=orders.orderRows(next)
   if(before.some((o,i)=>i!==slot&&label(o)===label(after[slot]))){scenario={slot,id:before[slot].id,replacementId:after[slot].id};break}
  }
 }
 assert.ok(scenario,'The real rules must exercise a replacement sharing a waiting visitor label')
 load('pages/herb-garden/GardenClinicInterior.js');assert.ok(definition)
 const view=definition.data()
 Object.assign(view,{orders:orders.orderRows(state),active:true,ready:true,blocked:false,pendingOfferId:'',width:390,height:844,safeTop:0,safeBottom:0,isGardenEnglish:false,$emit:(name,value)=>events.push({name,value}),delivery:async id=>{
  submissions.push(id);state=model.localAction(state,{type:'fulfill_order',offerId:id},now).state;view.orders=orders.orderRows(state);definition.watch.orders.call(view);return {ok:true,receipt:{offerId:id}}
 }})
 for(const [name,method] of Object.entries(Object.assign({},...(definition.mixins || []).map(mixin=>mixin.methods),definition.methods)))view[name]=method.bind(view)
 for(const [name,getter] of Object.entries(definition.computed))Object.defineProperty(view,name,{get:()=>getter.call(view)})
 const advance=async duration=>{
  const target=now+duration
  for(;;){
   let selected
   for(const entry of timers)if(entry[1].at<=target&&(!selected||entry[1].at<selected[1].at))selected=entry
   if(!selected)break
   const [id,timer]=selected;now=timer.at
   if(timer.repeat)timer.at+=timer.repeat;else timers.delete(id)
   timer.fn();await new Promise(setImmediate)
  }
  now=target;await new Promise(setImmediate)
 }
 try{
  definition.mounted.call(view);await advance(3000);assert.equal(view.actors.length,3)
  const cameraCommand=JSON.stringify(view.roomCamera)
  for(const source of ['touch','touch-out-of-bounds','friction']){
   view.moveRoom({detail:{x:-32.45,y:-70.28,source}})
   assert.equal(JSON.stringify(view.roomCamera),cameraCommand,'Native movement must not feed back into the bound x/y commands')
  }
  view.roomTouchStart({touches:[{clientX:100,clientY:100}]});view.roomTouchEnd({changedTouches:[{clientX:100,clientY:100}]})
  const guests=()=>view.actors.map(actor=>({id:actor.id,name:view.shortName(actor.order),sprite:view.personImageStyle(actor)}))
  assert.equal(new Set(guests().map(guest=>guest.name)).size,3)
  assert.equal(new Set(guests().map(guest=>JSON.stringify(guest.sprite))).size,3)
  const visibleHeight=view.viewportHeight,identity=JSON.stringify(guests()),timer=view.sceneTimer
  view.toggleClinicUI();definition.watch.cameraLayoutKey.call(view)
  assert.equal(view.hiddenClinicUI,true);assert.equal(view.viewportHeight,visibleHeight+128)
  assert.equal(JSON.stringify(guests()),identity);assert.equal(view.sceneTimer,timer)
  const before={energy:state.energy,coins:state.coins,fulfilled:state.fulfilled},served=view.orders.find(o=>o.id===scenario.id),pending=view.serve(scenario.id)
  await advance(timing.approach);assert.equal(submissions.length,1);assert.equal(view.serviceStage,'handoff')
  view.toggleClinicUI();definition.watch.cameraLayoutKey.call(view)
  assert.equal(view.hiddenClinicUI,false);assert.equal(view.viewportHeight,visibleHeight)
  assert.equal(JSON.stringify(guests()),identity);assert.equal(view.sceneTimer,timer)
  await advance(timing.handoff+timing.leave-1)
  assert.ok(!view.actors.some(a=>a.id===scenario.replacementId),'Keep the old visit until its final departure frame')
  await advance(1);await pending
  assert.equal(view.actors.length,3,'Every real quote must still have a visible visitor after departure')
  assert.equal(view.actors.find(a=>a.slot===scenario.slot)?.id,scenario.replacementId)
  await advance(timing.enter+1000)
  assert.equal(view.actors.find(a=>a.id===scenario.replacementId)?.stage,'waiting')
  assert.equal(view.canServe(view.orders.find(o=>o.id===scenario.replacementId)),true)
  assert.equal(new Set(guests().map(guest=>guest.name)).size,3,'Repeated quote labels must have distinct guest names')
  assert.equal(new Set(guests().map(guest=>JSON.stringify(guest.sprite))).size,3,'Repeated quote labels must have distinct sprites')
  assert.equal(state.energy,before.energy-20);assert.equal(state.coins,before.coins+served.total);assert.equal(state.fulfilled,before.fulfilled+1)
  assert.equal(submissions.length,1);assert.equal(events.filter(e=>e.name==='settled').length,1)
  assert.equal(new Set(view.actors.map(a=>a.id)).size,3)
 }finally{definition.beforeUnmount.call(view)}
 assert.equal(timers.size,0)
})
