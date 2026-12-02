import assert from 'node:assert/strict'
import test from 'node:test'
import { freshGarden, localAction, refreshGarden } from '../../../mobile/pages/herb-garden/model.js'
import { CROPS, upgradeCost } from '../../../mobile/pages/herb-garden/catalog.js'
import { PHARMACY_RULES } from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import { orderRows } from '../../../mobile/pages/herb-garden/orders.js'
import { rewardSnapshot, rewardReceipt } from '../../../mobile/pages/herb-garden/reward-receipt.js'
import { gardenText } from '../../../mobile/pages/herb-garden/garden-i18n.js'
import { garden } from './garden-fixture.mjs'

const now=1800000000000, plain=value=>JSON.parse(JSON.stringify(value))
const rich=()=>refreshGarden(Object.assign(freshGarden(now),{coins:100000,xp:100000,level:3,items:{raw_bohe:100,raw_juhua:100}}),now)
const start=(state,item,count,at=now)=>localAction(state,{type:'start_area',item,count},at).state
const twoMaterialAreas=()=>{const state=rich();state.pharmacy.level=2;return state}
function receive(before,action,at=now){
 const snapshot=rewardSnapshot(before,action), original=structuredClone(before)
 const result=localAction(before,action,at),receipt=rewardReceipt(action,snapshot,result)
 assert.deepEqual(before,original,'Presentation must never change the original save')
 return {result,receipt}
}

test('Partial Collect All merges identical medicines and uses the confirmed units only',()=>{
 let before=start(twoMaterialAreas(),'bohe',10)
 before=start(before,'bohe',5,now+1000)
 const action={type:'collect_all'},snapshot=rewardSnapshot(before,action)
 const original=structuredClone(snapshot),result=localAction(before,action,now+27000)
 const receipt=rewardReceipt(action,snapshot,result)
 assert.deepEqual(receipt.entries.map(row=>[row.id,row.count]),[['bohe',4],['xp',12]])
 assert.equal(receipt.source,'一键领取');assert.equal(receipt.title,'恭喜获得')
 assert.equal(result.state.jobs.length,2,'Unfinished work remains in its areas')
 assert.deepEqual(snapshot,original)
})
test('A single-area claim excludes another ready area, even for the same medicine',()=>{
 let before=start(twoMaterialAreas(),'bohe',3);before=start(before,'bohe',5)
 const {result,receipt}=receive(before,{type:'collect',job:before.jobs[0].id},now+60000)
 assert.deepEqual(receipt.entries.map(row=>[row.id,row.count]),[['bohe',3],['xp',9]])
 assert.equal(result.state.jobs.length,1);assert.equal(result.state.jobs[0].collected,0)
})
test('Collect All keeps different products as separate illustrated entries',()=>{
 let before=start(twoMaterialAreas(),'bohe',2);before=start(before,'juhua',3)
 const {receipt}=receive(before,{type:'collect_all'},now+120000)
 assert.deepEqual(receipt.entries.map(row=>[row.id,row.count]),[['bohe',2],['juhua',3],['xp',15]])
 assert.ok(receipt.entries.slice(0,2).every(row=>Number.isInteger(row.sprite)&&row.kind==='medicine'))
})
test('Clinic delivery displays actual Coins, Ingots and XP, never the consumed checklist',()=>{
 const before=rich(),offer=orderRows(before)[0]
 for(const row of offer.needs)before.items[row.item.id]=row.needed
 const {result,receipt}=receive(before,{type:'fulfill_order',offerId:offer.id})
 assert.deepEqual(receipt.entries.map(row=>[row.id,row.count]),[['coins',result.state.coins-before.coins],['ingots',result.state.ingots-before.ingots],['xp',result.state.xp-before.xp]])
 assert.ok(receipt.entries.every(row=>row.count>0&&row.kind!=='medicine'))
 assert.equal(receipt.source,'清单交付')
})
test('Garden upgrade separates its existing debit from actual bonus Coins and seedlings',()=>{
 const before=rich();before.level=1
 const {result,receipt}=receive(before,{type:'upgrade'})
 assert.ok(result.state.coins<before.coins)
 assert.equal(before.coins-result.state.coins,upgradeCost(1)-30)
 assert.equal(receipt.title,'升级啦');assert.equal(receipt.level,2)
 assert.deepEqual(receipt.entries.map(row=>[row.id,row.count]),[['coins',30],['seed-juhua',3],['seed-dihuang',3]])
 assert.equal(receipt.entries[1].kind,'seed')
})
test('Every actual garden level grant is visible, with no invented seed grant after unlocks end',()=>{
 for(let level=1;level<30;level++){
  const before=rich();before.level=level
  const {result,receipt}=receive(before,{type:'upgrade'})
  assert.equal(receipt.entries.find(row=>row.id==='coins').count,30)
  for(const crop of CROPS){
   const granted=(result.state.seeds[crop.id]||0)-(before.seeds[crop.id]||0)
   assert.equal(receipt.entries.find(row=>row.id==='seed-'+crop.id)?.count||0,granted)
  }
 }
})
test('A material-only Workshop upgrade has no reward popup, and costs stay unchanged',()=>{
 const before=rich(),next=PHARMACY_RULES.levels[1]
 before.pharmacy.materials={...next.cost}
 const {result,receipt}=receive(before,{type:'upgrade_pharmacy'})
 assert.equal(result.state.pharmacy.level,2);assert.equal(receipt,null)
 assert.equal(result.state.coins,before.coins);assert.equal(result.state.xp,before.xp)
 assert.ok(Object.values(result.state.pharmacy.materials).every(n=>n===0))
})
test('A successful level change without a grant does not show empty congratulations',()=>{
 const before=rich(),action={type:'upgrade'},snapshot=rewardSnapshot(before,action),after=structuredClone(before)
 after.level++;after.revision++;after.coins-=upgradeCost(before.level)
 assert.equal(rewardReceipt(action,snapshot,{state:after}),null)
})
test('Empty, already accepted, unsupported and mismatched confirmations never create rewards',()=>{
 const before=start(rich(),'bohe',1),action={type:'collect_all'},snapshot=rewardSnapshot(before,action)
 assert.throws(()=>localAction(before,action,now),/没有已完成/)
 assert.equal(rewardReceipt(action,snapshot,null),null)
 assert.equal(rewardReceipt(action,snapshot,{state:before}),null)
 assert.equal(rewardSnapshot(before,{type:'buy'}),null)
 const result=localAction(before,action,now+20000)
 assert.equal(rewardReceipt({type:'collect'},snapshot,result),null)
 assert.equal(rewardReceipt(action,rewardSnapshot(result.state,action),{...result,replayed:true}),null)
 const concurrent=structuredClone(result);concurrent.state.revision++;concurrent.state.items.bohe+=20
 assert.equal(rewardReceipt(action,snapshot,concurrent),null,'Do not attribute a second device action to this collection')
})
test('Real page collection opens once, blocks a second action, and Back only dismisses the receipt',async()=>{
 const f=garden(),page=f.state
 page.state=start(rich(),'bohe',2,now-30000);page.panel='pharmacy'
 assert.equal(await page.collectPharmacyJob(page.state.jobs[0].id),true)
 assert.deepEqual(plain(page.rewardReceipt.entries.map(row=>[row.id,row.count])),[['bohe',2],['xp',6]])
 assert.equal(page.blocked,true);assert.equal(page.message,'')
 const after=plain(page.state),receipt=page.rewardReceipt
 assert.equal(await page.act({type:'collect_all'}),false);assert.equal(page.rewardReceipt,receipt)
 assert.equal(f.back(),true);assert.equal(page.rewardReceipt,null);assert.equal(page.panel,'pharmacy')
 assert.deepEqual(plain(page.state),after);assert.equal(page.blocked,false)
})
test('Real page upgrade shows its grant while a reward-free Workshop expansion stays on the panel',async()=>{
 const f=garden(),page=f.state;page.state=rich();page.state.level=1;page.panel='levels'
 assert.equal(await page.act({type:'upgrade'}),true)
 assert.equal(page.rewardReceipt.title,'升级啦');assert.equal(page.rewardReceipt.level,2)
 page.dismissRewardReceipt();page.panel='pharmacy'
 page.state.pharmacy.materials={...PHARMACY_RULES.levels[1].cost}
 assert.equal(await page.upgradePharmacy(),true)
 assert.equal(page.rewardReceipt,null);assert.equal(page.panel,'pharmacy');assert.equal(page.state.pharmacy.level,2)
})
test('Network uncertainty retains the original snapshot; replay acknowledgement shows one actual receipt',async()=>{
 const before=start(rich(),'bohe',3,now-40000),action={type:'collect_all'}
 const committed=localAction(before,action,now),sent=[]
 const f=garden(async(path,options)=>{sent.push(plain(options.data));if(sent.length===1)throw Error('Network response lost');return {...committed,replayed:true,serverNow:now}})
 const page=f.state;f.account.user={id:'synthetic-reward-owner'};page.state=before;page.panel='pharmacy';page.mode='online';page.visible=true
 assert.equal(await page.act(action),false);assert.equal(page.rewardReceipt,null)
 assert.ok(page.pendingReward);assert.ok(page.pendingCommand)
 // A state refresh may already include the original commit before the retry.
 page.accept({...committed,serverNow:now})
 await page.retryCommand()
 assert.deepEqual(sent,[{id:'synthetic-command',action,processingRevision:2,economyRevision:2},{id:'synthetic-command',action,processingRevision:2,economyRevision:2}])
 assert.deepEqual(plain(page.rewardReceipt.entries.map(row=>[row.id,row.count])),[['bohe',3],['xp',9]])
 assert.equal(page.pendingReward,null);assert.equal(page.pendingCommand,null)
 const after=plain(page.state);page.dismissRewardReceipt();await page.retryCommand()
 assert.equal(sent.length,2);assert.deepEqual(plain(page.state),after)
})
test('Rejected and stale account responses cannot show congratulations',async()=>{
 const f=garden(async()=>{throw Object.assign(Error('Nothing ready'),{status:400})}),page=f.state
 f.account.user={id:'synthetic-reward-owner'};page.state=start(rich(),'bohe',1);page.mode='online'
 assert.equal(await page.act({type:'collect_all'}),false);assert.equal(page.rewardReceipt,null);assert.equal(page.pendingReward,null)
 let resolve
 const delayed=garden(()=>new Promise(done=>{resolve=done})),other=delayed.state
 delayed.account.user={id:'synthetic-reward-owner'};other.state=start(rich(),'bohe',2,now-30000);other.mode='online';other.panel='pharmacy'
 const committed=localAction(other.state,{type:'collect_all'},now),pending=other.act({type:'collect_all'})
 delayed.account.user={id:'different-owner'};other.epoch++;resolve(committed)
 assert.equal(await pending,false);assert.equal(other.rewardReceipt,null)
})
test('New reward titles, item labels and level copy have authored English editions',()=>{
 for(const text of ['恭喜获得','升级啦','药坊领取','清单交付','点击空白处关闭','关闭获得奖励弹层'])assert.doesNotMatch(gardenText(text,'en-US'),/[\u3400-\u9fff]/)
 assert.equal(gardenText('药园升至{0}级','en-US',[2]),'Garden Level 2')
 assert.equal(gardenText('{0}，获得{1}','en-US',['Mint slices',3]),'Mint slices: +3')
})
