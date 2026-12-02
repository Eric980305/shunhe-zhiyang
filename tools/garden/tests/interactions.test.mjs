import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import * as orders from '../../../mobile/pages/herb-garden/orders.js'
import * as model from '../../../mobile/pages/herb-garden/model.js'
import * as layout from '../../../mobile/pages/herb-garden/layout.js'
import * as interactions from '../../../mobile/pages/herb-garden/interactions.js'
import * as scene from '../../../mobile/pages/herb-garden/scene.js'
import * as shop from '../../../mobile/pages/herb-garden/shop.js'
import * as presentation from '../../../mobile/pages/herb-garden/presentation.js'
import * as workshop from '../../../mobile/pages/herb-garden/workshop.js'
import * as building from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import * as neighbors from '../../../mobile/pages/herb-garden/neighbors.js'
import * as progression from '../../../mobile/pages/herb-garden/progression.js'
import { visitMethods } from '../../../mobile/pages/herb-garden/visiting.js'
import * as life from '../../../mobile/pages/herb-garden/garden-life.js'
import { lifeData, lifeComputed, lifeMethods } from '../../../mobile/pages/herb-garden/garden-life-ui.js'

import {garden} from './garden-fixture.mjs'

const now = 1800000000000
test('An image decoding failure gates the entire garden and prevents transactions until recovery',async t=>{
 const view=garden().state;view.visible=true;t.after(()=>view.disposeEntry())
 const before=JSON.stringify(view.state)
 view.artworkError('world')
 assert.equal(view.blocked,true)
 assert.equal(await view.act({type:'buy',item:'bohe',count:1}),false)
 assert.equal(JSON.stringify(view.state),before)
})
const source = fs.readFileSync(new URL('../../../mobile/pages/herb-garden/garden.vue', import.meta.url), 'utf8')

test('Resized web windows never mistake off-screen display height for the home-indicator inset', () => {
 const resized = { windowWidth:320,windowHeight:568,screenHeight:900,safeArea:{top:0,bottom:568} }
 assert.equal(interactions.gardenWindowMetrics(resized,true).safeBottom,0)
 const phone = { windowWidth:390,windowHeight:844,screenHeight:844,statusBarHeight:44,safeArea:{top:44,bottom:810} }
 assert.equal(interactions.gardenWindowMetrics(phone).safeBottom,34)
 assert.equal(interactions.gardenWindowMetrics({...phone,safeAreaInsets:{bottom:0}}).safeBottom,0)
})


function publicScene(id, changes={}) {
 const plots=Array.from({length:12},(_,index)=>({index,...model.emptyPlot()}))
 plots[5]={index:5,crop:'zisuye',cropId:'public-'+id,plantedAt:now-35000,readyAt:now,harvestLeft:5,...changes}
 return {garden:{id,alias:'药友'+id,level:3,plots},serverNow:now,neighborRules:neighbors.NEIGHBOR_RULES}
}

test('Clinic refresh is capability gated, free and locked while its UUID awaits confirmation', async()=>{
 const commands=[]
 const view=garden(async(path,options)=>{
  commands.push(JSON.parse(JSON.stringify(options.data)))
  if(commands.length===1)throw Object.assign(new Error('Confirmation lost'),{status:500})
  const result=model.localAction(view.state.state,options.data.action,now)
  return {...result,shop:{orders:orders.ORDER_RULES}}
 })
 view.account.user={id:'orders-test'}
 const state=view.state;state.mode='online';state.serverOrdersReady=false;state.state.items={bohe:33}
 assert.equal(await state.refreshOrders(),false);assert.equal(commands.length,0)
 state.serverOrdersReady=true;state.panel='patients'
 const before=JSON.parse(JSON.stringify(state.state))
 assert.equal(await state.refreshOrders(),false);assert.equal(commands.length,1)
 assert.equal(await state.refreshOrders(),false);assert.equal(commands.length,1)
 await state.retryCommand();assert.equal(commands.length,2)
 assert.deepEqual(commands[0],commands[1]);assert.equal(state.pendingCommand,null)
 assert.equal(state.serverOrdersReady,true);assert.equal(state.state.clinicOrders.generation,1)
 assert.equal(state.ordersScrollTarget,'clinic-orders-top')
 assert.deepEqual(state.state.items,before.items);assert.equal(state.state.coins,before.coins)
})

test('The clinic controller delivers the observed quote and usage detail stays above the list', async()=>{
 const view=garden(),state=view.state;state.state.items={bohe:33}
 const offer=state.orders[0]
 state.openPanel('patients');state.showDetail(catalog.itemFor('bohe'))
 assert.equal(state.panel,'patients');assert.equal(state.usageItem.id,'bohe')
 state.usageItem=null
 assert.equal(await state.deliverOrder(offer.id),true)
 assert.equal(state.state.items.bohe,30);assert.equal(state.state.coins,364)
 assert.equal(state.orders[0].id===offer.id,false);assert.equal(state.panel,'patients')
})

test('A stale clinic quote recovers the latest board without retrying or debiting it',async()=>{
 const calls=[],latest=model.localAction(model.freshGarden(now),{type:'refresh_orders',generation:0},now).state
 const view=garden(async(path)=>{calls.push(path);if(path.endsWith('/actions'))throw Object.assign(new Error('订单已更新'),{status:409});return {state:latest,shop:{orders:orders.ORDER_RULES}}})
 view.account.user={id:'orders-test'}
 const state=view.state;state.mode='online';state.serverOrdersReady=true;state.panel='patients'
 assert.equal(await state.deliverOrder(state.orders[0].id),false)
 assert.deepEqual(calls,['/herb-garden/actions','/herb-garden/state'])
 assert.equal(state.pendingCommand,null);assert.equal(state.ordersScrollTarget,'clinic-orders-top')
 assert.equal(state.state,latest);assert.equal(state.state.fulfilled,0);assert.match(state.error,/订单已更新/)
})

test('Late clinic conflict recovery cannot overwrite a different account garden',async()=>{
 let resolve
 const view=garden(async(path)=>{if(path.endsWith('/actions'))throw Object.assign(new Error('订单已更新'),{status:409});return new Promise(done=>{resolve=done})})
 view.account.user={id:'old-owner'}
 const state=view.state;state.mode='online';state.serverOrdersReady=true;state.panel='patients'
 const pending=state.refreshOrders();await new Promise(done=>setImmediate(done))
 state.epoch++;view.account.user={id:'new-owner'};state.state=model.freshGarden(now);state.state.coins=777
 resolve({state:model.freshGarden(now),shop:{orders:orders.ORDER_RULES}})
 assert.equal(await pending,false);assert.equal(state.state.coins,777)
})

test('Pharmacy materials return to the independent upgrade tab and old servers cannot cancel', async () => {
 let requests = 0
 const {state}=garden(async()=>{ requests++; throw new Error('Unexpected request') })
 state.openPanel('pharmacy');state.openPharmacyAcceleration()
 assert.equal(state.panel,'toolUse');assert.equal(state.selectedTool,'work_token')
 state.closePanel();assert.equal(state.panel,'pharmacy')
 state.openPharmacyMaterials('timber');assert.equal(state.panel,'shop');assert.equal(state.shopTab,'materials')
 assert.equal(state.shopFocusId,'shop-material-timber');assert.equal(state.pharmacyTab,'upgrade')
 state.closePanel();assert.equal(state.panel,'pharmacy')
 state.openPanel('levels');state.closePanel();assert.equal(state.panel,'')
 state.mode='online';state.serverWorkshopCancelReady=false
 assert.equal(await state.cancelPharmacyJob('job-legacy'),false)
 assert.equal(requests,0);assert.match(state.message,/停止制作正在更新/)
})

test('An uncertain pharmacy start retries the same command and closes the selector only after confirmation', async () => {
 const commands=[]
 const view=garden(async(path,options)=>{
  commands.push(options.data)
  if(commands.length===1)throw Object.assign(new Error('Uncertain production'),{status:503})
  const state=model.freshGarden(now);state.jobs=[{id:'confirmed-job',item:'bohe',count:5,collected:0,startedAt:now,seconds:13}]
  return {state,notice:'已开工',serverNow:now,land:catalog.LAND,shop:{...shop.SHOP_RULES,workshop:workshop.WORKSHOP_RULES,pharmacy:building.PHARMACY_RULES}}
 })
 view.account.user={id:'player'};view.state.mode='online';view.state.serverWorkshopReady=true;view.state.serverPharmacyReady=true
 await view.state.startProduction(catalog.RECIPES[0],5)
 assert.equal(view.state.pharmacySuccess,0);assert.ok(view.state.pendingCommand)
 assert.match(view.state.error,/Uncertain production/)
 await view.state.retryCommand()
 assert.deepEqual(commands[0],commands[1]);assert.equal(commands.length,2)
 assert.equal(view.state.pendingCommand,null);assert.equal(view.state.pharmacySuccess,1)
 assert.equal(view.state.state.jobs[0].count,5)
})
function publicViewer(request) {
 const view=garden(request)
 view.account.user={id:'own-player'}; Object.assign(view.state,{visible:true,mode:'online',owner:'own-player',serverNeighborReady:true})
 view.state.state.public=true
 return view
}

test('Visiting changes only the displayed farm; home restores own crops, inventory and camera',async()=>{
 const {state}=publicViewer(async()=>publicScene('b'))
 state.cameraX=-10;state.cameraY=-20
 const before=JSON.stringify(state.state), camera={x:state.sceneX,y:state.sceneY}
 assert.equal(await state.visitGarden({id:'b'}),true)
 assert.equal(state.scenePlots[5].crop,'zisuye');assert.equal(state.displayLevel,3)
 assert.deepEqual(Array.from(state.activeBuildings,b=>b.panel),['patients']); assert.equal(JSON.stringify(state.state),before)
 state.openPanel('bag');assert.equal(state.panel,'')
 assert.equal(await state.act({type:'harvest',plot:5}),false)
 state.returnHome(false)
 assert.equal(state.visiting,null);assert.equal(state.scenePlots[0].crop,'bohe')
 assert.equal(JSON.stringify(state.state),before);assert.equal(state.sceneX,camera.x);assert.equal(state.sceneY,camera.y)
})

test('Returning home or switching account fences a late visit response',async()=>{
 let resolve
 const {state,account}=publicViewer(()=>new Promise(done=>{resolve=done}))
 state.cameraX=-12;state.cameraY=-25
 const pending=state.visitGarden({id:'b'});state.returnHome(false);resolve(publicScene('b'))
 assert.equal(await pending,false);assert.equal(state.visiting,null);assert.equal(state.cameraX,-12)
 const changed=state.visitGarden({id:'c'});account.user={id:'different-player'};resolve(publicScene('c'))
 assert.equal(await changed,false);assert.equal(state.visiting,null)
})

test('A later visit wins over an older request and a forced refresh cannot resurrect a stolen crop',async()=>{
 let resolveB
 const {state}=publicViewer(path=>path.endsWith('/b')?new Promise(done=>{resolveB=done}):Promise.resolve(publicScene('c')))
 const first=state.visitGarden({id:'b'});await state.visitGarden({id:'c'});resolveB(publicScene('b'));await first
 assert.equal(state.visiting.id,'c')
 let oldRefresh, calls=0
 state.neighborRequest=()=>++calls===1?new Promise(done=>{oldRefresh=done}):Promise.resolve(publicScene('c',{stolen:true,status:'stolen',harvestLeft:4}))
 const old=state.refreshVisit();await state.refreshVisit(true);oldRefresh(publicScene('c'));await old
 assert.equal(state.plotStatus(state.scenePlots[5]),'stolen');assert.equal(state.visitRefreshing,false)
})

test('Guest theft updates the own reward and foreign crop separately; already stolen/growing/low energy cost nothing',async()=>{
 let scene=publicScene('b'), actions=[]
 const {state}=publicViewer(async(path,options)=>{
  if(path.endsWith('/actions')) {
   actions.push(options.data.action)
   const own=JSON.parse(JSON.stringify(state.state));own.energy=100;own.items.zisuye=1;own.revision++
   scene=publicScene('b',{stolen:true,status:'stolen',harvestLeft:4})
   return {state:own,serverNow:now,land:catalog.LAND,shop:{...shop.SHOP_RULES,neighbors:neighbors.NEIGHBOR_RULES},notice:'偷到1份紫苏'}
  }
  return scene
 })
 state.neighborRequest=(path)=>path.endsWith('/state')?Promise.resolve({state:state.state,serverNow:now}):Promise.resolve(scene)
 await state.visitGarden({id:'b'});await state.stealVisited(5)
 assert.equal(state.state.energy,100);assert.equal(state.state.items.zisuye,1)
 assert.equal(state.state.plots[0].crop,'bohe');assert.equal(state.visiting.plots[5].harvestLeft,4)
 assert.deepEqual(JSON.parse(JSON.stringify(actions[0])),{type:'steal',target:'b',plot:5,cropId:'public-b'})
 await state.stealVisited(5);assert.equal(actions.length,1)
 scene=publicScene('b',{readyAt:now+10000});await state.refreshVisit(true);await state.stealVisited(5)
 assert.equal(actions.length,1)
 scene=publicScene('b');await state.refreshVisit(true);state.state.energy=19;await state.stealVisited(5)
 assert.equal(actions.length,1);assert.match(state.message,/体力不足/)
})

test('Continue visits uses actual neighbors, and revoking access returns home',async()=>{
 const {state}=publicViewer(async path=>path.endsWith('/neighbors')?{gardens:[{id:'b'},{id:'c'}],serverNow:now}:publicScene(path.split('/').at(-1)))
 await state.visitGarden({id:'b'});await state.continueVisit();assert.equal(state.visiting.id,'c')
 state.neighborRequest=async path=>{if(path.endsWith('/state'))return {state:state.state};throw Object.assign(new Error('closed'),{status:409})}
 await state.refreshVisit(true);assert.equal(state.visiting,null);assert.match(state.message,/已回家/)
})

test('Only active visible visits refresh every5seconds and old own snapshots never overwrite newer rewards',async()=>{
 let requests=0
 const {state,advance}=publicViewer(async()=>{requests++;return publicScene('b')})
 await state.visitGarden({id:'b'});assert.equal(requests,1)
 advance(4999);state.tick();assert.equal(requests,1)
 advance(1);state.tick();await Promise.resolve();assert.equal(requests,2)
 state.visible=false;advance(10000);state.tick();assert.equal(requests,2)
 state.visible=true;state.returnHome(false);state.state.revision=5;state.state.items.zisuye=9
 state.neighborRequest=async()=>({state:{...model.freshGarden(now),revision:4}})
 await state.refreshOwnGarden();assert.equal(state.state.items.zisuye,9)
})

test('All bag tabs and shop use unlocked unit values, with matching default selections and unchanged stock', () => {
 const {state}=garden(), before=JSON.stringify(state.state)
 state.openPanel('bag')
 assert.deepEqual(state.bagItems.slice(0,2).map(item=>item.id),['zisuye','bohe'])
 assert.equal(state.selectedId,'zisuye')
 state.selectBagTab('raw'); assert.equal(state.selectedId,'raw_zisuye')
 assert.deepEqual(Array.from(state.shopCrops,item=>item.id),Array.from(state.bagItems.filter(item=>item.unlock<=state.state.level),item=>item.herbId))
 assert.deepEqual(state.shopTools.map(item=>item.id),['work_token','compost'])
 state.selectBagTab('medicines'); assert.equal(state.selectedId,'yupingfeng')
 assert.equal(JSON.stringify(state.state),before)
 state.state.level=3; state.openPanel('bag'); state.selectBagTab('seeds')
 assert.equal(state.selectedId,'biandou')
 state.selectedId='bohe'; state.state.coins=1; state.state.seeds.bohe=999
 assert.equal(state.selectedId,'bohe'); assert.equal(state.bagItems[0].id,'biandou')
})

test('The pharmacy clock advances fractional progress while keeping collection integer-gated', async () => {
 const {state,advance}=garden(); state.state.items.raw_bohe=1; state.quantity=1
 await state.startProduction(catalog.RECIPES.find(item=>item.id==='bohe'))
 assert.equal(state.pharmacyTab,'produce'); assert.equal(state.state.jobs.length,1)
 const job=state.state.jobs[0]
 advance(6500); state.tick()
 assert.equal(state.progress(job),50); assert.equal(state.produced(job),0); assert.equal(state.ready(job),0)
 assert.equal(state.batchRemaining(job),6500)
 advance(6500); state.tick()
 assert.equal(state.progress(job),100); assert.equal(state.ready(job),1)
 await state.act({type:'collect',job:job.id})
 assert.equal(state.state.items.bohe,1); assert.equal(state.state.jobs.length,0)
})

test('The controller forwards the chosen second area instead of filling the first empty card', async()=>{
 const {state}=garden();state.state.items.raw_bohe=50
 await state.startProduction(catalog.RECIPES.find(item=>item.id==='bohe'),5,1)
 assert.equal(state.state.jobs.length,1)
 assert.equal(state.state.pharmacy.positions[state.state.jobs[0].id],1)
 assert.equal(building.pharmacyAreaRows(state.state)[0].job,null)
})

test('Pharmacy controller starts separate areas and collects exactly the selected card', async () => {
 const {state,advance}=garden(); state.state.items.raw_bohe=10; state.quantity=8
 state.state.pharmacy.level=2
 const recipe=catalog.RECIPES.find(item=>item.id==='bohe')
 await state.startProduction(recipe); advance(120000); state.tick()
 state.quantity=2; await state.startProduction(recipe)
 assert.equal(state.workshopJobs.length,2)
 let job=state.workshopJobs[0]
 assert.equal(job.count,8); assert.equal(state.produced(job),8); assert.equal(state.ready(job),8)
 assert.equal(state.progress(job),100); assert.equal(state.batchRemaining(job),0)
 await state.act({type:'collect',job:job.id})
 job=state.workshopJobs[0]
 assert.equal(state.state.items.bohe,8); assert.equal(job.collected,0); assert.equal(job.count,2)
 assert.equal(state.ready(job),0); assert.equal(state.progress(job),0)
})

test('Legacy server capability never sends unsupported material or independent-area commands', async () => {
 let requests=0
 const {state}=garden(async()=>{requests++; throw new Error('Should not send')})
 state.state.items.raw_bohe=10; state.mode='online'
 const recipe=catalog.RECIPES.find(item=>item.id==='bohe')
 assert.equal(state.workshopReady,false); assert.equal(state.pharmacyReady,false)
 for(const type of ['start_area','buy_material','upgrade_pharmacy'])assert.equal(await state.act({type,item:recipe.id,count:2}),false)
 assert.equal(requests,0); assert.match(state.message,/药坊扩建正在更新/)
 state.accept({state:state.state,land:catalog.LAND,shop:{...shop.SHOP_RULES,workshop:workshop.WORKSHOP_RULES},serverNow:now})
 assert.equal(state.workshopReady,true); assert.equal(state.pharmacyReady,false)
 state.accept({state:state.state,land:catalog.LAND,shop:{...shop.SHOP_RULES,workshop:workshop.WORKSHOP_RULES,pharmacy:building.PHARMACY_RULES,processing:catalog.MATERIAL_RULES.capability},serverNow:now})
 assert.equal(state.pharmacyReady,true)
})

test('Material purchase controls use the real price and stock, then upgrade without spending XP', async()=>{
 const {state}=garden();state.openPanel('pharmacy');state.openPharmacyMaterials('timber')
 state.openPurchase('timber','materials');state.purchaseQuantity='6';assert.equal(state.purchaseQuote.total,48)
 await state.confirmPurchase();assert.equal(state.state.pharmacy.materials.timber,6)
 state.openPurchase('stone','materials');state.purchaseQuantity='4';await state.confirmPurchase()
 state.closePanel();assert.equal(state.panel,'pharmacy');assert.equal(state.pharmacyTab,'upgrade')
 const coins=state.state.coins,xp=state.state.xp,level=state.state.level
 await state.upgradePharmacy()
 assert.equal(state.state.pharmacy.level,2);assert.equal(state.state.coins,coins)
 assert.equal(state.state.xp,xp);assert.equal(state.state.level,level)
 assert.equal(state.state.pharmacy.materials.timber,0);assert.equal(state.state.pharmacy.materials.stone,0)
})

test('Returning players do not receive the former drag tutorial toast, while action results still expire', () => {
 const {state,advance}=garden(); state.visible=true
 state.state.plots[0].readyAt=now+100000
 state.tick(); assert.equal(state.sceneNotice,'')
 advance(3500); state.tick(); assert.equal(state.sceneNotice,'')
 state.tick(); assert.equal(state.sceneNotice,'')
 state.announce('已种下紫苏苗'); advance(4000); state.tick()
 assert.equal(state.sceneNotice,'已种下紫苏苗')
 advance(500); state.tick(); assert.equal(state.sceneNotice,'')
})

test('Ripe hints expire without a close control, stay quiet for the same count and notify later waves', () => {
 const {state,advance}=garden(); state.visible=true
 state.state.plots[0].readyAt=now
 const before=JSON.stringify(state.state)
 state.tick(); assert.match(state.sceneNotice,/1畦药材成熟/)
 assert.ok(!source.includes('notice-dismiss')); assert.equal(state.readyCrops,1)
 advance(4000); state.tick(); assert.equal(state.sceneNotice,'')
 assert.equal(JSON.stringify(state.state),before)
 state.state.plots[1]={...state.state.plots[0],cropId:'second-wave',readyAt:now+5000}
 advance(1000); state.tick(); assert.match(state.sceneNotice,/2畦药材成熟/)
 advance(3500); state.tick(); assert.equal(state.sceneNotice,''); assert.equal(state.readyCrops,2)
 state.tick(); assert.equal(state.sceneNotice,'')
})

test('Scene hints yield to dragging and pickers while image recovery and loading stay actionable', () => {
 const {state}=garden(); state.visible=true; state.tick()
 state.sceneDragging=true; assert.equal(state.sceneNotice,'')
 state.sceneDragging=false; state.panel='bag'; assert.equal(state.sceneNotice,'')
 state.panel=''; state.seedPickerOpen=true; assert.equal(state.sceneNotice,'')
 state.seedPickerOpen=false; state.mode='loading'; assert.match(state.sceneNotice,/正在打开/)
 assert.match(state.sceneNotice,/正在打开/)
 state.mode='local'; state.assetIssue=true; assert.match(state.sceneNotice,/点此重试/)
 assert.equal(state.assetIssue,true); assert.match(state.sceneNotice,/点此重试/)
})

test('Loading the account garden replaces old transient guidance with its actual ripe state', async () => {
 const live=model.freshGarden(now); live.plots[0].readyAt=now
 const {state,account}=garden(async()=>({state:live,land:catalog.LAND,shop:shop.SHOP_RULES,serverNow:now}))
 state.visible=true; account.user={id:'synthetic-a'}
 state.announce('单指拖动画面，点建筑进入药坊或药堂。')
 await state.loadGame(); state.tick()
 assert.equal(state.mode,'online'); assert.match(state.sceneNotice,/1畦药材成熟/)
})

test('Eastward world shift keeps tile scale/IDs and a complete home view on phones and tablets', () => {
 const {state}=garden()
 for(const [width,height] of [[320,568],[390,844],[650,1000]]) {
  state.windowWidth=width; state.windowHeight=height; state.cameraX=null; state.cameraY=null
  const previous=layout.farmLayout(width,height,0,0)
  for(const tile of state.fieldTiles) {
   assert.equal(tile.index,previous[tile.index].index); assert.equal(tile.width,previous[tile.index].width)
   assert.ok(Math.abs(tile.x + state.mapSize.x - previous[tile.index].x - tile.width/3)<.000001)
   assert.ok(tile.x + state.sceneX - tile.width/2>=0)
   assert.ok(tile.x + state.sceneX + tile.width/2<=width-4+.000001)
  }
 }
})

test('Inventory usage opens above the current bag, returns to the same selection and routes seed buying to shop', () => {
 const {state,back}=garden(); state.openPanel('bag'); state.selectedId='zisuye'
 const before=JSON.stringify(state.state)
 state.showDetail(catalog.itemFor('zisuye'))
 assert.equal(state.panel,'bag'); assert.equal(state.usageItem.id,'zisuye')
 assert.equal(back(),true); assert.equal(state.usageItem,null); assert.equal(state.selectedId,'zisuye')
 state.goSeedShop('zisuye')
 assert.equal(state.panel,'shop'); assert.equal(state.shopTab,'seeds'); assert.equal(state.shopFocusId,'shop-seed-zisuye')
 assert.equal(JSON.stringify(state.state),before)
 state.openPanel('bag'); state.selectBagTab('medicines')
 state.showDetail(catalog.RECIPES[0]); state.detailNavigate({panel:'pharmacy'})
 assert.equal(state.panel,'pharmacy'); assert.equal(state.usageItem,null)
})

test('Custom purchase controls use current coin limits, reject invalid input and spend only after confirmation', async () => {
 const {state,back}=garden(); state.state.coins=10000
 state.openPurchase('bohe','seeds')
 assert.equal(state.purchaseMaximum,833)
 state.stepPurchaseQuantity(1); assert.equal(state.purchaseQuantity,'2')
 state.maximizePurchaseQuantity(); assert.equal(state.purchaseQuantity,'833')
 assert.equal(state.purchaseQuote.total,9996); assert.equal(state.canIncreasePurchase,false)
 state.slidePurchaseQuantity({detail:{value:50}}); assert.equal(state.purchaseQuantity,'50')
 assert.equal(state.state.coins,10000)
 for(const value of ['','0','1.5','-1','1e2','834']) { state.purchaseQuantity=value; await state.confirmPurchase(); assert.equal(state.state.coins,10000) }
 state.purchaseQuantity='833'; state.state.coins=24
 assert.equal(state.purchaseMaximum,2); assert.equal(state.purchaseQuote.valid,false)
 await state.confirmPurchase(); assert.equal(state.state.coins,24)
 state.maximizePurchaseQuantity(); await Promise.all([state.confirmPurchase(),state.confirmPurchase()])
 assert.equal(state.state.coins,0); assert.equal(state.state.seeds.bohe,8); assert.equal(state.purchaseItemId,'')
 state.state.coins=1000; state.openPurchase('compost','tools'); state.maximizePurchaseQuantity()
 assert.equal(state.purchaseQuantity,'100'); assert.equal(back(),true); assert.equal(state.purchaseItemId,'')
 assert.equal(state.state.coins,1000)
})

test('An uncertain purchase keeps the original command and freezes all controls until retry resolves it', async () => {
 let calls=0, result; const sent=[]
 const {state,account}=garden(async (_url,options) => { sent.push(JSON.parse(JSON.stringify(options.data))); calls++; if(calls===1) throw new Error('Synthetic response lost'); return result })
 account.user={id:'synthetic-a'}; state.mode='online'
 state.accept({state:state.state,land:catalog.LAND,shop:shop.SHOP_RULES,serverNow:now})
 state.openPurchase('bohe','seeds'); state.purchaseQuantity='5'
 result={...model.localAction(state.state,{type:'buy',item:'bohe',count:5},now),land:catalog.LAND,shop:shop.SHOP_RULES,serverNow:now}
 await state.confirmPurchase(); assert.ok(state.pendingCommand); assert.equal(state.purchaseItemId,'bohe')
 state.stepPurchaseQuantity(1); state.maximizePurchaseQuantity(); state.slidePurchaseQuantity({detail:{value:20}})
 assert.equal(state.purchaseQuantity,'5'); await state.confirmPurchase(); assert.equal(calls,1)
 await state.retryCommand(); assert.deepEqual(sent[0],sent[1]); assert.equal(state.purchaseItemId,''); assert.equal(state.state.coins,220)
})

test('One-click planting ignores the bag selection and uses the dearest owned unlocked seedlings', async () => {
 const {state}=garden(); state.openPanel('bag'); state.selectedId='bohe'
 await state.plantAll()
 assert.deepEqual(state.state.plots.slice(0,3).map(plot=>plot.crop),['bohe','zisuye','zisuye'])
 assert.equal(state.state.coins,280); assert.equal(state.panel,''); assert.equal(state.canPlantAll,false)
})

test('Plot choosers remain on-screen and point to the selected plot across phone/tablet sizes', () => {
 for (const [width,height,top,bottom] of [[320,568,20,0],[360,740,24,0],[390,844,88,34],[430,932,100,34],[650,1024,64,20]]) {
  for (const tile of layout.farmLayout(width,height,top < 60 ? top : top - 44,bottom)) for (const count of [0,2,13]) {
   const p = interactions.seedPickerLayout(tile,width,height,top,bottom,count)
   assert.ok(p.left >= 12 && p.left + p.width <= width - 12)
   assert.ok(p.top >= top + 8 && p.top + p.height <= height - bottom - 90)
   assert.equal(p.placement, 'above')
   assert.ok(Math.abs(p.left + p.arrowLeft - tile.x) <= 8)
   assert.ok(p.top + p.height < tile.y - 16, 'Popover leaves the target + visible')
   assert.ok(p.listHeight >= 52 && p.height <= 248)
  }
 }
})

test('Crop labels are centered four pixels above visible leaves, with a full-frame fallback', () => {
 for (const size of [49,61,73,78]) {
  const p = interactions.cropLabelPosition(size,0)
  assert.equal(p.bottom - (size * (1 - 39/192) - 5), 4)
  assert.ok(Math.abs(p.left - size * (111.5 / 192 - .5)) < .0001)
  assert.equal(interactions.cropLabelPosition(size,0,false).bottom - (size - 5),4)
 }
 const { state } = garden()
 assert.equal(parseFloat(state.cropLabelStyle(0).bottom) - (state.plantSize(0) - 5), 4)
})

test('The chooser opens at the tapped physical plot and cancels without consuming seedlings', async () => {
 const { state, back } = garden(), before = JSON.stringify(state.state)
 state.tapPlot(1)
 assert.equal(state.panel, '')
 assert.equal(state.selectedPlot, 1)
 assert.equal(state.seedPickerOpen, true)
 assert.deepEqual(state.plantableSeeds.map(c=>c.id), ['zisuye','bohe'])
 assert.equal(back(), true)
 assert.equal(state.seedPickerOpen, false)
 assert.equal(JSON.stringify(state.state), before)
 state.tapPlot(2)
 await Promise.all([state.plantFromPicker('zisuye'), state.plantFromPicker('zisuye')])
 assert.equal(state.state.plots[2].crop, 'zisuye')
 assert.equal(state.state.plots[1].crop, null)
 assert.equal(state.state.seeds.zisuye, 3)
 assert.equal(state.state.plots[2].readyAt - now, 35000)
 assert.equal(state.seedPickerOpen, false)
})

test('Locked/no-stock seedlings cannot be planted; failed requests keep the chooser open', async () => {
 const { state } = garden()
 state.tapPlot(5)
 assert.equal(state.panel, 'levels')
 assert.equal(state.seedPickerOpen, false)
 state.panel = ''; state.state.seeds = {}; state.tapPlot(1)
 assert.equal(state.plantableSeeds.length, 0)
 await state.plantFromPicker('renshen')
 assert.equal(state.state.plots[1].crop, null)
 state.openSeedBag()
 assert.equal(state.selectedPlot, 1, 'Restocking preserves the chosen plot')
 assert.equal(state.panel, 'shop')
 assert.equal(state.shopTab, 'seeds')
 state.panel = ''; state.state.seeds.bohe = 2; state.tapPlot(1)
 state.act = async () => false
 await state.plantFromPicker('bohe')
 assert.equal(state.seedPickerOpen, true)
 assert.equal(state.state.seeds.bohe, 2)
})

test('Sale dialog rejects invalid/over-stock values and cancel never mutates inventory', async () => {
 const { state, back } = garden(); state.state.items.bohe = 15
 const before = JSON.stringify(state.state)
 state.openSale('bohe')
 assert.equal(state.saleStock.maximum, 15)
 for (const value of ['', '0', '-1', '1.5', '1e1', 'abc', '16', '9999999999999999999']) {
  state.saleQuantity = value
  assert.equal(state.saleQuote.valid, false, value)
  await state.confirmSale()
  assert.equal(JSON.stringify(state.state), before)
 }
 assert.equal(back(), true)
 assert.equal(state.saleItemId, '')
 assert.equal(JSON.stringify(state.state), before)
})

test('A custom sale previews value, debits exactly once and rechecks changed stock', async () => {
 const { state } = garden(); state.state.items.raw_bohe = 15
 state.openSale('raw_bohe'); state.saleQuantity = '7'
 assert.equal(state.saleQuote.total, 28)
 await Promise.all([state.confirmSale(), state.confirmSale()])
 assert.equal(state.state.items.raw_bohe, 8)
 assert.equal(state.state.coins, 308)
 assert.equal(state.saleItemId, '')
 state.openSale('raw_bohe'); state.saleQuantity = '7'; state.state.items.raw_bohe = 1
 await state.confirmSale()
 assert.equal(state.state.items.raw_bohe, 1)
 assert.equal(state.saleItemId, 'raw_bohe')
 state.state.items.bohe = 2; state.openSale('bohe'); state.saleQuantity = '2'
 await state.confirmSale()
 assert.equal(state.state.items.bohe, 0)
 assert.equal(state.state.coins, 352)
})

test('Custom sales respect the deployed server cap and legacy protected stock', () => {
 const state = model.freshGarden(now); state.items.bohe = 80; state.reserved.bohe = 60
 assert.equal(interactions.saleAvailability(state,'bohe').maximum,20)
 state.reserved.bohe = 0
 assert.equal(interactions.saleAvailability(state,'bohe').maximum,30)
 assert.equal(interactions.saleQuote('31',30,8).valid,false)
})

test('Sale steppers and maximum update the quote, clamp to current stock/cap and never spend before confirmation', () => {
 const { state } = garden(); state.state.items.bohe = 35
 const original = JSON.stringify(state.state)
 state.openSale('bohe')
 assert.equal(state.saleQuantity,'1')
 assert.equal(state.canDecreaseSale,false)
 state.stepSaleQuantity(-1)
 assert.equal(state.saleQuantity,'1')
 state.stepSaleQuantity(1)
 assert.equal(state.saleQuantity,'2')
 assert.equal(state.saleQuote.total,44)
 state.saleQuantity = '17'; state.stepSaleQuantity(-1)
 assert.equal(state.saleQuantity,'16')
 state.maximizeSaleQuantity()
 assert.equal(state.saleQuantity,'30')
 assert.equal(state.saleQuote.total,660)
 assert.equal(state.canIncreaseSale,false)
 state.stepSaleQuantity(1)
 assert.equal(state.saleQuantity,'30')
 assert.equal(JSON.stringify(state.state),original)
 state.state.items.bohe = 9; state.state.reserved.bohe = 2
 state.maximizeSaleQuantity()
 assert.equal(state.saleQuantity,'7')
 assert.equal(state.saleQuote.total,154)
 state.state.items.bohe = 1; state.state.reserved.bohe = 0
 state.maximizeSaleQuantity()
 assert.equal(state.saleQuantity,'1')
 assert.equal(state.canDecreaseSale,false)
 assert.equal(state.canIncreaseSale,false)
})

test('Quantity shortcuts recover invalid input, respect in-flight locks and work for processed medicines', () => {
 const { state } = garden(); state.state.items.bohe = 4
 state.openSale('bohe')
 for(const value of ['', '0', '-5', 'abc']) {
  state.saleQuantity = value; state.stepSaleQuantity(1)
  assert.equal(state.saleQuantity,'1')
 }
 state.saleQuantity = '8'; state.stepSaleQuantity(-1)
 assert.equal(state.saleQuantity,'4')
 assert.equal(state.saleQuote.total,88)
 for(const lock of ['busy','saleSubmitting','pendingCommand']) {
  state.saleQuantity = '2'; state[lock] = lock === 'pendingCommand' ? {id:'synthetic'} : true
  state.stepSaleQuantity(1); state.maximizeSaleQuantity()
  assert.equal(state.saleQuantity,'2')
  assert.equal(state.canDecreaseSale,false)
  assert.equal(state.canIncreaseSale,false)
  state[lock] = lock === 'pendingCommand' ? null : false
 }
 state.maximizeSaleQuantity()
 assert.equal(state.saleQuantity,'4')
 assert.equal(state.state.items.bohe,4)
})

test('An uncertain network sale keeps its command ID, confirms the same sale on retry and closes the dialog', async () => {
 const sent = []; let result
 const { state, account } = garden(async (_url,options) => {
  sent.push(options.data)
  if(sent.length === 1) throw new Error('Synthetic connection interrupted after send')
  return result
 })
 state.state.items.bohe = 15; account.user = {id:'synthetic-a'}; state.mode = 'online'
 state.openSale('bohe'); state.saleQuantity = '7'
 result = {...model.localAction(state.state,{type:'sell',item:'bohe',count:7},now),land:catalog.LAND,serverNow:now}
 await state.confirmSale()
 assert.equal(state.state.items.bohe,15)
 assert.equal(state.saleItemId,'bohe')
 assert.equal(state.blocked,true)
 await state.confirmSale()
 assert.equal(sent.length,1,'A second click cannot create a new sale')
 await state.retryCommand()
 assert.equal(sent.length,2)
 assert.equal(sent[0].id,sent[1].id)
 assert.equal(state.state.items.bohe,8)
 assert.equal(state.state.coins,434)
 assert.equal(state.saleItemId,'')
 assert.equal(state.pendingCommand,null)
})

test('Every higher unlock level has a longer crop timer, exactly matching the server catalog', () => {
 for (const a of catalog.CROPS) for (const b of catalog.CROPS) if (b.unlock > a.unlock) assert.ok(b.seconds > a.seconds, a.id+' / '+b.id)
 assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../server/catalog.json',import.meta.url))).crops,catalog.CROPS)
})


test('Single-finger map drags suppress harvest/building taps, preserve world positions and then allow deliberate taps', () => {
 const {state,advance} = garden(); const before=JSON.stringify(state.state)
 const tile=state.fieldTiles[1], home={x:state.sceneX,y:state.sceneY}
 const previous=layout.farmLayout(state.worldWidth,state.worldHeight,0,0)[1]
 assert.ok(Math.abs(tile.x + state.mapSize.x - previous.x - previous.width/3)<.000001)
 state.sceneTouchStart({touches:[{clientX:200,clientY:400}]})
 state.sceneTouchMove({touches:[{clientX:150,clientY:350}]})
 assert.equal(state.sceneX,home.x-50)
 assert.equal(state.sceneY,home.y-50)
 state.sceneTouchEnd()
 state.tapPlot(1); state.openBuilding(scene.BUILDINGS[0])
 assert.equal(state.seedPickerOpen,false); assert.equal(state.panel,'')
 assert.equal(JSON.stringify(state.state),before)
 advance(301); state.tapPlot(1)
 assert.equal(state.seedPickerOpen,true)
 assert.ok(state.seedPicker.left>=12)
 state.closeSeedPicker(); state.openBuilding(scene.BUILDINGS[0]); assert.equal(state.panel,'pharmacy')
 state.openBuilding(scene.BUILDINGS[1]); assert.equal(state.panel,'patients')
 state.centerScene(); assert.equal(state.sceneX,state.homeCamera.x)
})

test('Camera bounds cover the viewport without exposing blank space at any tested device size', () => {
 for(const [width,height] of [[320,568],[390,844],[430,932],[650,1024]]) {
  const map=scene.sceneGeometry(width,height)
  assert.ok(map.width>width && map.height>height)
  for(const [x,y] of [[1000,1000],[-10000,-10000],[map.x,map.y]]) {
   const p=scene.clampCamera(x,y,width,height,map)
   assert.ok(p.x<=0 && p.y<=0 && p.x+map.width>=width && p.y+map.height>=height)
  }
  for(const building of scene.BUILDINGS) assert.ok(building.x>=0 && building.y>=0 && building.x+building.width<=1 && building.y+building.height<=1)
 }
})

test('An older online backend blocks new purchase and auto-plant semantics until matching rules arrive', async () => {
 const {state,account}=garden(); account.user={id:'synthetic-a'}; state.mode='online'
 assert.equal(state.toolShopReady,false)
 assert.equal(await state.act({type:'buy_tool',item:'compost',count:1}),false)
 assert.equal(state.pendingCommand,null)
 assert.equal(await state.act({type:'buy',item:'bohe',count:31}),false)
 assert.equal(await state.act({type:'plant_all'}),false)
 state.accept({state:state.state,land:catalog.LAND,shop:shop.SHOP_RULES,serverNow:now})
 assert.equal(state.toolShopReady,true)
})


test('Web resizing uses the actual viewport even when the platform window metrics are stale', () => {
 const {state,viewport} = garden()
 viewport.innerWidth=320; viewport.innerHeight=568
 state.measureWindow(); state.centerScene()
 assert.equal(state.worldWidth,320); assert.equal(state.worldHeight,568)
 for(const tile of state.fieldTiles) assert.ok(tile.x+state.sceneX>=0 && tile.x+state.sceneX<=320)
 assert.equal(state.sceneX,state.homeCamera.x)
})

test('Expanded world adds explorable edges while preserving physical crop projection and legacy fallback hit regions', () => {
 const {state} = garden()
 const original=state.mapSize
 assert.deepEqual(state.activeBuildings,scene.LEGACY_BUILDINGS)
 state.artwork.world='synthetic-expanded-world'
 assert.ok(state.mapSize.width>original.width && state.mapSize.height>original.height)
 assert.deepEqual(state.activeBuildings,scene.BUILDINGS)
 for(const tile of state.fieldTiles) {
  const onScreen=layout.farmLayout(state.worldWidth,state.worldHeight,0,0)[tile.index]
  assert.ok(Math.abs(tile.x + state.mapSize.x - onScreen.x - onScreen.width/3)<.000001)
  assert.ok(Math.abs(tile.y+state.sceneY-onScreen.y)<.000001)
  assert.equal(tile.width,onScreen.width)
 }
 const market=scene.BUILDINGS.find(x=>x.id==='market')
 state.openBuilding(market); assert.equal(state.panel,'shop')
})

test('Rewards return to levels with parent navigation intact, including the system back action',()=>{
 const view=garden();const state=view.state
 state.openPanel('levels');state.panel='rewards'
 assert.equal(view.back(),true);assert.equal(state.panel,'levels')
 state.closePanel();assert.equal(state.panel,'')
 state.panel='levels';state.previousPanel='manual';state.panel='rewards'
 state.closePanel();assert.equal(state.panel,'levels');assert.equal(state.previousPanel,'manual')
 state.closePanel();assert.equal(state.panel,'manual');assert.equal(state.previousPanel,'')
 state.state.level=21;assert.equal(state.currentGardenTier.id,'paradise')
 state.progressionActivity('pharmacy');assert.equal(state.panel,'pharmacy')
 state.progressionActivity('patients');assert.equal(state.panel,'patients')
 state.progressionActivity('field');assert.equal(state.panel,'')
})


test('Decoration editing previews, cancels, rotates, confirms and recalls without changing crops',async()=>{
 const {state}=garden();const before=JSON.stringify(state.state)
 await state.startGardenEdit();assert.equal(state.editingGarden,true)
 state.selectDecoration('bonsai');assert.ok(state.decorationDraft);assert.equal(JSON.stringify(state.state),before)
 for(let i=0;i<4;i++)state.rotateDecoration()
 assert.equal(state.decorationDraft.rotation,0)
 state.cancelDecoration();assert.equal(state.decorationDraft,null);assert.equal(JSON.stringify(state.state),before)
 state.selectDecoration('bonsai');await state.confirmDecoration()
 assert.equal(state.state.decorations.bag.bonsai,0);assert.equal(state.decorationDraft,null)
 const placed=state.state.decorations.placed.find(p=>p.item==='bonsai')
 state.selectPlacedDecoration(placed);assert.ok(state.decorationDraft.id)
 await state.recallDecoration();assert.equal(state.state.decorations.bag.bonsai,1)
 assert.equal(JSON.stringify(state.state.plots),JSON.stringify(JSON.parse(before).plots))
 state.hiddenGardenUI=true;assert.equal(state.sceneNotice,'')
 state.toggleGardenUI();assert.equal(state.hiddenGardenUI,false)
})

test('Recall all requires confirmation and a late dialog cannot affect another account',async()=>{
 const {state}=garden();await state.startGardenEdit()
 let dialog;state.confirmRecallDialog=options=>{dialog=options}
 const before=JSON.stringify(state.state)
 state.recallAllDecorations();await dialog.success({confirm:false});assert.equal(JSON.stringify(state.state),before)
 state.recallAllDecorations();state.epoch++;await dialog.success({confirm:true});assert.equal(JSON.stringify(state.state),before)
 state.recallAllDecorations();await dialog.success({confirm:true});assert.equal(state.state.decorations.placed.length,0)
 assert.equal(state.state.decorations.bag.peach_pond,1)
})

for(const recallAll of [false,true])test('A recalled peach pond can be placed again from the editor bag after '+(recallAll?'recall-all':'single recall'),async()=>{
 const {state}=garden();state.state.peach={received:30,claimed:[3]}
 const before=JSON.parse(JSON.stringify(state.state))
 await state.startGardenEdit()
 if(recallAll){let dialog;state.confirmRecallDialog=options=>{dialog=options};state.recallAllDecorations();await dialog.success({confirm:true})}
 else{state.selectPlacedDecoration(state.state.decorations.placed.find(p=>p.item==='peach_pond'));await state.recallDecoration()}
 assert.equal(state.state.decorations.bag.peach_pond,1)
 assert.equal(state.state.decorations.placed.some(p=>p.item==='peach_pond'),false)
 state.selectDecoration('peach_pond')
 assert.ok(state.decorationDraft,'the owned pond must open a placement preview after recall')
 assert.equal(state.decorationValid,true)
 await state.confirmDecoration()
 assert.equal(state.decorationDraft,null)
 assert.equal(state.state.decorations.bag.peach_pond,0)
 assert.equal(state.state.decorations.placed.filter(p=>p.item==='peach_pond').length,1)
 assert.deepEqual(state.state.peach,before.peach)
 assert.deepEqual(state.state.plots,before.plots)
 assert.deepEqual(state.state.jobs,before.jobs)
 assert.equal(state.state.coins,before.coins)
})

test('Wallet shortcuts open the clicked target currency and opening never spends either balance',()=>{
 const view=garden().state;view.state.coins=127;view.state.ingots=3
 const before=JSON.stringify(view.state)
 view.openIngotExchange('coins');assert.equal(view.exchangeOpen,true);assert.equal(view.exchangeDirection,'coins');assert.equal(view.ingotQuote.coins,20)
 view.exchangeQuantity='3';view.closeIngotExchange();view.openIngotExchange('ingots');assert.equal(view.exchangeDirection,'ingots');assert.equal(view.exchangeQuantity,'1')
 view.closeIngotExchange();view.openIngotExchange();assert.equal(view.exchangeDirection,'ingots')
 view.closeIngotExchange();view.visiting={id:'other'};view.openIngotExchange('coins');assert.equal(view.exchangeOpen,false)
 assert.equal(JSON.stringify(view.state),before)
})

test('Exchange direction resets quantity, confirms the correct pair and locks direction during an uncertain retry',async()=>{
 const commands=[];let view
 const f=garden(async(path,options)=>{commands.push(JSON.parse(JSON.stringify(options.data)));if(commands.length===1)throw Error('Synthetic response lost');return {...model.localAction(view.state,options.data.action,now),life:life.LIFE_RULES}})
 view=f.state;view.mode='online';view.serverLifeReady=true;f.account.user={id:'a'};view.state.coins=127;view.state.ingots=3
 view.openIngotExchange();view.exchangeQuantity='7';view.setExchangeDirection('coins');assert.equal(view.exchangeQuantity,'1')
 view.exchangeQuantity='2';assert.equal(view.ingotQuote.coins,40);await view.confirmIngotExchange()
 assert.ok(view.pendingCommand);view.setExchangeDirection('ingots');assert.equal(view.exchangeDirection,'coins')
 await view.retryCommand();assert.deepEqual(commands[0],commands[1]);assert.equal(view.state.coins,167);assert.equal(view.state.ingots,1)
 assert.equal(view.pendingCommand,null);view.setExchangeDirection('ingots');assert.equal(view.exchangeQuantity,'1');view.closeIngotExchange();assert.equal(view.exchangeOpen,false)
})

test('An uncertain decoration confirm locks its draft and retries the identical command once',async()=>{
 const commands=[];let view
 const f=garden(async(path,options)=>{
  if(path.endsWith('/actions')){
   commands.push(JSON.parse(JSON.stringify(options.data)))
   if(commands.length===1)throw Error('Synthetic response lost')
   return {...model.localAction(view.state,options.data.action,now),life:life.LIFE_RULES}
  }
  throw Error('Unexpected request')
 });view=f.state;view.mode='online';view.serverLifeReady=true;f.account.user={id:'a'}
 await view.startGardenEdit();view.selectDecoration('bonsai');await view.confirmDecoration()
 assert.ok(view.pendingCommand);const rotation=view.decorationDraft.rotation;view.rotateDecoration();assert.equal(view.decorationDraft.rotation,rotation)
 await view.retryCommand();assert.equal(commands[0].id,commands[1].id);assert.deepEqual(commands[0].action,commands[1].action)
 assert.equal(view.pendingCommand,null);assert.equal(view.decorationDraft,null);assert.equal(view.state.decorations.bag.bonsai,0)
})

test('Old servers gate the new editor, and stale visitor responses cannot cross accounts',async()=>{
 let resolve
 const f=garden(()=>new Promise(r=>{resolve=r})),v=f.state
 v.mode='online';v.serverLifeReady=false;await v.startGardenEdit();assert.equal(v.editingGarden,false)
 v.serverLifeReady=true;v.panel='peach';f.account.user={id:'a'}
 const request=v.loadPeachVisitors(2);v.epoch++;f.account.user={id:'b'};v.resetGardenLifeUI()
 resolve({visitors:[{alias:'wrong account'}],page:2,pages:2,total:15});await request
 assert.equal(v.peachVisitors.length,0);assert.equal(v.peachLoading,false)
})

test('Tapping another pond gifts once, updates its badge, and never spends own flowers',async()=>{
 let v,calls=0
 const f=garden(async(path,options)=>{
  if(path.endsWith('/actions')){calls++;return{state:v.state,life:life.LIFE_RULES}}
  if(path.includes('/neighbors/'))return{...publicScene('other'),garden:{...publicScene('other').garden,flowers:{received:11,giftedToday:true}}}
  throw Error('Unexpected request')
 });v=f.state;f.account.user={id:'a'};v.mode='online';v.visible=true;v.serverLifeReady=true;v.state.public=true;v.state.peach.received=5
 v.visiting={...publicScene('other').garden,flowers:{received:10,giftedToday:false}}
 await v.giveFlower();assert.equal(calls,1);assert.equal(v.flowerCount,11);assert.equal(v.state.peach.received,5)
 await v.giveFlower();assert.equal(calls,1)
})


test('Editor panning accounts for its tray, exit clamps the camera, and off-screen pond retains an entry',async()=>{
 const {state}=garden();await state.startGardenEdit();state.moveScene({detail:{x:-1000,y:-10000}})
 assert.ok(state.sceneY<=state.worldHeight-state.mapSize.height)
 state.finishGardenEdit();assert.ok(state.sceneY>=state.worldHeight-state.mapSize.height)
 state.centerScene();assert.equal(typeof state.pondBadgeVisible,'boolean')
 state.state.decorations.placed=[];assert.equal(state.pondBadgeVisible,false);assert.equal(state.pondPlacement,undefined)
})


test('Entering a garden records a POST visit while keeping the public GET projection read only',async()=>{
 const requests=[]
 const {state}=garden(async(path,options)=>{requests.push({path,options});return{recorded:true}})
 state.serverLifeReady=true
 await state.recordGardenVisit('garden-id')
 assert.equal(requests.length,1)
 assert.equal(requests[0].path,'/herb-garden/neighbors/garden-id/visits')
 assert.equal(requests[0].options.method,'POST')
})
