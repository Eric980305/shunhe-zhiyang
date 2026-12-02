import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { CROPS, RECIPES } from '../../../mobile/pages/herb-garden/catalog.js'
import { CLINIC_HERBS } from '../../../mobile/common/clinic-herbs.js'
import { freshWorkshop, clinicQuestion, startGathering, workshopAction } from '../../../mobile/common/clinic-workshop.js'
import { freshGarden, localAction } from '../../../mobile/pages/herb-garden/model.js'
import { enterGarden, leaveGarden, acknowledgeNotice, herbUnlocked, effectiveUnlocks } from '../../../mobile/pages/herb-garden/growth.js'
import { readStudyProgress, saveStudyProgress, importLegacyStudy, collectedForGarden, confirmLegacyStudy } from '../../../mobile/common/clinic-workshop-storage.js'
import { rememberArrivalNotice, readArrivalReceipts } from '../../../mobile/pages/herb-garden/arrival-receipts.js'
import { growthData, growthMethods } from '../../../mobile/pages/herb-garden/growth-ui.js'
import { ORDER_RULES, currentOffers } from '../../../mobile/pages/herb-garden/orders.js'
import { garden } from './garden-fixture.mjs'

const storage = () => { const values = new Map();return {values,getStorageSync:key=>values.get(key),setStorageSync:(key,value)=>values.set(key,structuredClone(value))} }
test('garden and learning expose the exact same 42 identities and names',()=>{
 assert.equal(CROPS.filter(c=>!c.supplyCrop).length,42);assert.equal(CLINIC_HERBS.length,42)
 assert.deepEqual(CROPS.filter(c=>!c.supplyCrop).map(h=>[h.id,h.name]).sort(),CLINIC_HERBS.map(h=>[h.id,h.name.zh]).sort())
 assert.equal(CROPS.filter(h=>h.acquisition==='source').length,1)
 assert.equal(CROPS.find(h=>h.id==='jineijin').acquisition,'source')
 assert.equal(CROPS.find(h=>h.id==='fuling').seedName,'茯苓菌种包')
 assert.equal(CROPS.find(h=>h.id==='chenpi').seedName,'橘树苗')
 assert.equal(CROPS.find(h=>h.id==='maiya').seedName,'大麦种子')
})
test('every old paused prompt retains its original four choices after catalog expansion',()=>{
 const cases=JSON.parse(fs.readFileSync(new URL('./fixtures/clinic-39-choices.json',import.meta.url)))
 assert.equal(cases.length,156)
 for(const sample of cases){const q=clinicQuestion({serial:57,choiceVersion:2,choiceSeed:305419896,questions:[sample.id],index:0,answers:[]});assert.deepEqual(q.options.map(o=>o.id),sample.options,sample.id);assert.equal(q.answer,sample.answer)}
})
test('all 42 materials can be learned; farm permission never awards collection',()=>{
 for(const herb of CLINIC_HERBS){const study=startGathering(freshWorkshop(),herb.id,()=>.3),q=clinicQuestion(study.run);assert.ok(q.prompt.zh&&q.prompt.en,herb.id);assert.equal(new Set(q.options.map(o=>o.id)).size,4);const answered=workshopAction(study,{type:'answer',option:q.answer,serial:study.run.serial,index:study.run.index,revision:0});assert.ok(answered.collected.includes(herb.id),herb.id)}
 const study=freshWorkshop(),farm=freshGarden(1000);farm.level=30;assert.equal(effectiveUnlocks(farm).length,80);assert.deepEqual(study.collected,[])
})
test('an account must explicitly own legacy learning; another account and guest cannot inherit it',()=>{
 const disk=storage(),legacy={...freshWorkshop(),correct:3,xp:30,collected:['baizhu']};disk.setStorageSync('shunhe_clinic_workshop_v1',legacy)
 assert.equal(readStudyProgress(disk,'a').needsImport,true);assert.deepEqual(collectedForGarden(disk,'a'),[])
 importLegacyStudy(disk,'a');assert.deepEqual(collectedForGarden(disk,'a'),['baizhu']);assert.deepEqual(collectedForGarden(disk,'b'),[]);assert.deepEqual(readStudyProgress(disk).progress.collected,[])
 assert.throws(()=>importLegacyStudy(disk,'b'));assert.deepEqual(disk.getStorageSync('shunhe_clinic_workshop_v1'),legacy)
 saveStudyProgress(disk,'b',{...freshWorkshop(),correct:1,xp:10,collected:['bohe']});assert.deepEqual(collectedForGarden(disk,'a'),['baizhu']);assert.deepEqual(collectedForGarden(disk,'b'),['bohe'])
})
test('a stale legacy-import callback cannot claim progress after an account switch',async()=>{
 const disk=storage();disk.setStorageSync('shunhe_clinic_workshop_v1',{...freshWorkshop(),collected:['baizhu']});let callback,current=true
 const pending=confirmLegacyStudy(disk,'a',options=>{callback=options.success},false,()=>current);current=false;callback({confirm:true});await pending
 assert.deepEqual(collectedForGarden(disk,'a'),[]);assert.equal(readStudyProgress(disk,'b').needsImport,true)
})
test('a failed legacy-import write is reported while the original learning remains recoverable',async()=>{
 const disk=storage(),legacy={...freshWorkshop(),collected:['baizhu']};disk.setStorageSync('shunhe_clinic_workshop_v1',legacy)
 const save=disk.setStorageSync;disk.setStorageSync=(key,value)=>{if(key.includes(':account:'))throw Error('Storage full');save(key,value)}
 await assert.rejects(confirmLegacyStudy(disk,'a',options=>options.success({confirm:true})),/Storage full/)
 assert.deepEqual(disk.getStorageSync('shunhe_clinic_workshop_v1'),legacy)
 assert.deepEqual(collectedForGarden(disk,'a'),['baizhu']);assert.deepEqual(collectedForGarden(disk,'b'),[])
})
test('the real page opens purchases for an early learning unlock and its seed picker ignores shop searches',()=>{
 const {state:page}=garden();enterGarden(page.state,['baizhu','jineijin'],'visit',1000,'notice')
 page.openPanel('shop');page.seedSearch='baizhu';page.openPurchase('baizhu','seeds')
 assert.equal(page.purchaseItemId,'baizhu');page.closePurchase()
 page.openPurchase('jineijin','seeds');assert.equal(page.purchaseItemId,'jineijin');page.closePurchase()
 page.state.seeds.baizhu=2;page.seedSearch='nothing-matches'
 assert.equal(page.shopCrops.length,0);assert.ok(page.plantableSeeds.some(crop=>crop.id==='baizhu'))
 assert.ok(page.plantableSeeds.some(crop=>crop.id==='bohe'));assert.ok(page.plantableSeeds.every(crop=>crop.acquisition!=='source'))
})
test('learning unlocks do not add materials and only unseen departure changes are announced',()=>{
 const state=freshGarden(1000),before=structuredClone(state)
 enterGarden(state,[],'first',1000,'one');leaveGarden(state,'first',1200)
 const notice=enterGarden(state,['baizhu','bohe'],'second',2000,'two');assert.deepEqual(notice.herbs,['baizhu']);assert.deepEqual(state.seeds,before.seeds);assert.deepEqual(state.items,before.items)
 acknowledgeNotice(state,'two');leaveGarden(state,'second',2100);assert.equal(enterGarden(state,['baizhu','bohe'],'third',2200,'three'),null)
 assert.equal(leaveGarden(state,'second',2300),false)
})
test('white herb compensation and procurement behave the same in local play',()=>{
 let state=freshGarden(1000);state.level=6;state.coins=10000;state.xp=1000;enterGarden(state,['baizhu'],'visit',1000,'notice')
 state=localAction(state,{type:'upgrade'},2000).state
 assert.equal(state.ingots,9);assert.equal(state.coins,10000-(80+36*15)+30+12);assert.equal(state.seeds.baizhu||0,0)
 enterGarden(state,['jineijin'],'v2',2100,'n2');const obtained=localAction(state,{type:'buy_supply',item:'jineijin',count:2},2200).state
 assert.equal(obtained.items.jineijin,2);assert.equal(obtained.seeds.jineijin||0,0);assert.throws(()=>localAction(obtained,{type:'plant',item:'jineijin',plot:1},2300))
})
test('early raw-material orders are eligible while locked formula prerequisites stay locked',()=>{
 let state=freshGarden(1000);enterGarden(state,['huangqi','baizhu','fangfeng'],'v1',1000,'n1')
 assert.ok(CROPS.filter(h=>['huangqi','baizhu','fangfeng'].includes(h.id)).every(h=>herbUnlocked(h,state)))
 assert.equal(herbUnlocked(RECIPES.find(r=>r.id==='yupingfeng'),state),false)
 for(let i=0;i<20;i++){state=localAction(state,{type:'refresh_orders',generation:state.clinicOrders?.generation||0},2000+i).state;for(const offer of currentOffers(state))for(const id of Object.keys(offer.needs))assert.ok(herbUnlocked([...CROPS,...RECIPES].find(h=>h.id===id),state))}
 assert.ok(ORDER_RULES.templates.some(o=>o.id==='botany-jineijin'))
})
test('display receipts survive lost network and are isolated by account',()=>{
 const disk=storage(),id='12345678-1234-1234-1234-123456789abc';rememberArrivalNotice(disk,'a',{id,herbs:['baizhu']});assert.deepEqual(readArrivalReceipts(disk,'a').seen,['baizhu']);assert.deepEqual(readArrivalReceipts(disk,'b').seen,[])
})
test('a notice is durably marked only after its actual rendered frame and cannot leak to a new owner',()=>{
 const disk=storage();globalThis.uni=disk;let next,frame,acks=0
 const view={...growthData(),visible:true,entryReady:true,visiting:null,guideOpen:false,panel:'',rewardReceipt:null,busy:false,pendingCommand:null,owner:'a',user:{id:'a'},epoch:1,mode:'online',arrivalNotice:{id:'12345678-1234-1234-1234-123456789abc',herbs:['baizhu']},$nextTick:callback=>{next=callback},commitEntryFrame:callback=>{frame=callback},sendArrivalAcknowledgement:()=>{acks++}}
 for(const key of ['presentGrowthNotice','rememberGrowthNoticeShown'])view[key]=growthMethods[key].bind(view)
 view.presentGrowthNotice();assert.equal(acks,0);next();assert.equal(acks,0);frame(true);assert.equal(acks,1);assert.deepEqual(readArrivalReceipts(disk,'a').seen,['baizhu'])
 view.growthNoticeOpen=false;view.arrivalNotice={id:'22345678-1234-1234-1234-123456789abc',herbs:['renshen']};view.presentGrowthNotice();next();view.user={id:'b'};view.owner='b';frame(true);assert.equal(acks,1);assert.deepEqual(readArrivalReceipts(disk,'b').seen,[])
 delete globalThis.uni
})
