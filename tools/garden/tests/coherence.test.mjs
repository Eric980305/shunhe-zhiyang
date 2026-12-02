import test from 'node:test'
import fs from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {RECIPES,itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {freshGarden,localAction,restoreGarden} from '../../../mobile/pages/herb-garden/model.js'
import {currentOffers} from '../../../mobile/pages/herb-garden/orders.js'
import {awardBadges,selectedBadge} from '../../../mobile/pages/herb-garden/growth.js'
const now=1800000000000
const act=(s,type,rest={})=>localAction(s,{type,...rest},now).state

test('friend delivery refuses an old server order contract before sending any command',async()=>{
 const {garden}=await import('./garden-fixture.mjs')
 let sent=0
 const {state}=garden(async()=>{sent++;throw Error('No command expected')})
 state.mode='online';state.serverNeighborReady=true;state.serverOrdersReady=false
 state.visiting={id:'synthetic-friend',friendDelivery:'visitor-inventory-single-reward-v1'}
 const before=JSON.stringify(state.state)
 assert.equal(state.ordersReady,false)
 assert.equal(await state.act({type:'deliver_friend_order',target:'synthetic-friend',offerId:'old-quote'}),false)
 assert.equal(sent,0);assert.equal(JSON.stringify(state.state),before)
 state.serverOrdersReady=true;assert.equal(state.ordersReady,true)
 state.visitStale=true;assert.equal(state.ordersReady,false)
})

test('actual Mini Program positions building art on a native view and selects every owner-level stage',()=>{
 const game=new URL('../../../mobile/pages/herb-garden/',import.meta.url)
 const source=fs.readFileSync(new URL('GardenBuildingSkin.vue',game),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
 const context={GardenArtCell:{},atlasFrame:(kind,index)=>({kind,index})}
 runInNewContext(source.replace(/^import .*$/gm,'').replace('export default','definition='),context)
 const {computed}=context.definition
 for(const [level,tier] of [[1,0],[5,0],[6,1],[10,1],[11,2],[20,2],[21,3],[30,3]]){
  for(const kind of ['pharmacy','clinic']){
   const view={level,kind};view.tier=computed.tier.call(view)
   assert.equal(view.tier,tier)
   assert.equal(computed.frame.call(view).index,tier*2+(kind==='pharmacy'?0:1))
  }
 }
 const native=fs.readFileSync(new URL('../../../.build/mobile/3.0.45/mp-weixin/pages/herb-garden/garden.wxml',import.meta.url),'utf8')
 assert.match(native,/<view\b[^>]*class="[^"]*building-skin-placement[^>]*style="[^"]+"[^>]*>\s*<garden-building-skin/)
 const css=fs.readFileSync(new URL('../../../.build/mobile/3.0.45/mp-weixin/pages/herb-garden/garden.wxss',import.meta.url),'utf8')
 assert.match(css,/\.building-skin-placement[^{}]*\{[^}]*position:absolute/)
})

test('new progress awards current ranks while preserving already-owned retired badges',async()=>{
 const {GROWTH_RULES}=await import('../../../mobile/pages/herb-garden/growth.js')
 const s=freshGarden(now),old=GROWTH_RULES.legacyBadges.find(b=>b.kind==='level');s.level=30;s.fulfilled=200
 awardBadges(s,now)
 assert.ok(GROWTH_RULES.legacyBadges.every(b=>s.growth.badges[b.id]===undefined))
 s.growth.badges[old.id]=now-1000;s.growth.selectedBadge=old.id
 awardBadges(s,now+1000)
 assert.equal(s.growth.badges[old.id],now-1000);assert.equal(selectedBadge(s).id,old.id)
})

test('higher-level case qi-yin medicine sells above Lian Li while both cover prepared inputs',()=>{
 const q=RECIPES.find(r=>r.id==='case_qiyin'), l=RECIPES.find(r=>r.id==='case_lianli')
 assert.ok(q.unlock>l.unlock)
 assert.ok(q.price>l.price,`qi-yin L${q.unlock}=${q.price}; Lian Li L${l.unlock}=${l.price}`)
})
test('delivery charges twenty energy and an insufficient attempt leaves the original state intact',()=>{
 let s=freshGarden(now);s.level=30
 const offer=currentOffers(s)[0];s.items={...offer.needs}
 const next=act(s,'fulfill_order',{offerId:offer.id})
 assert.equal(next.energy,100)
 s.energy=19;const before=structuredClone(s)
 assert.throws(()=>act(s,'fulfill_order',{offerId:offer.id}),/20|体力/)
 assert.deepEqual(s,before)
})
test('an earned badge can be removed, stays removed after restore, and remains owned',()=>{
 let s=freshGarden(now);s.level=3;awardBadges(s,now)
 const id=Object.keys(s.growth.badges)[0];assert.ok(id)
 s=act(s,'select_badge',{item:id});assert.equal(selectedBadge(s).id,id)
 const earned=structuredClone(s.growth.badges)
 s=act(s,'select_badge',{item:''})
 assert.equal(selectedBadge(s),null)
 s=restoreGarden(s,now);assert.equal(selectedBadge(s),null)
 assert.deepEqual(s.growth.badges,earned)
})

test('material and medicine areas accept only their own outputs and reserve the other side capacity',()=>{
 let s=freshGarden(now);s.level=30;s.coins=100000;s.items={raw_bohe:10,raw_juhua:10,huangqi:10,baizhu:10,fangfeng:10}
 s=act(s,'start_area',{area:0,item:'bohe'})
 const before=structuredClone(s)
 assert.throws(()=>act(s,'start_area',{area:1,item:'juhua'}),/药材加工区.*满|药材加工区.*占用/)
 assert.deepEqual(s,before)
 s=act(s,'start_area',{area:1,item:'yupingfeng'})
 assert.deepEqual(s.jobs.map(j=>j.item),['bohe','yupingfeng'])
})

test('all five reading additions retain exact forms and distinct finished-medicine illustrations',()=>{
 const expected={case_xiaoyao:12,case_wendan:17,case_wenjing:9,case_guipi:12,case_buzhong:14}
 const medicines=RECIPES.filter(r=>r.stage==='medicine')
 assert.equal(medicines.length,11);assert.equal(new Set(medicines.map(r=>r.sprite)).size,11)
 for(const [id,count] of Object.entries(expected)){
  const r=RECIPES.find(x=>x.id===id);assert.equal(Object.keys(r.ingredients).length,count)
  assert.ok(r.purpose.zh && r.purpose.en && r.caseId && r.source)
  for(const input of Object.keys(r.ingredients))assert.ok(['prepared','other'].includes(itemFor(input).stage))
 }
 const wen=RECIPES.find(r=>r.id==='case_wendan').ingredients
 assert.equal(wen.prepared_fabanxia,1);assert.equal(wen.prepared_shengjiang,1);assert.equal(wen.ganjiang,undefined)
 assert.equal(RECIPES.find(r=>r.id==='case_guipi').ingredients.prepared_chaobaizhu,1)
 assert.equal(RECIPES.find(r=>r.id==='case_xiaoyao').ingredients.prepared_chaoshanyao,1)
})
test('a removed retained badge remains selectable with its original timestamp',async()=>{
 const {growthComputed,growthMethods}=await import('../../../mobile/pages/herb-garden/growth-ui.js')
 const {GROWTH_RULES}=await import('../../../mobile/pages/herb-garden/growth.js')
 const old=GROWTH_RULES.legacyBadges[0];assert.ok(old)
 let s=freshGarden(now);s.growth.badges[old.id]=now-1000;s=act(s,'select_badge',{item:old.id})
 s=act(s,'select_badge',{item:''})
 const rows=growthComputed.badgeRows.call({state:s,...growthMethods,isGardenEnglish:false})
 assert.ok(rows.some(r=>r.id===old.id && r.earned && r.historical && !r.selected))
 s=act(s,'select_badge',{item:old.id});assert.equal(selectedBadge(s).id,old.id)
 assert.equal(s.growth.badges[old.id],now-1000)
})
