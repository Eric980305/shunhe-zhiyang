import fs from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import {CROPS,RECIPES,FORMULA_SUPPLIES,RAW_ITEMS,itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {freshGarden,localAction} from '../../../mobile/pages/herb-garden/model.js'
import {currentOffers,orderAvailability} from '../../../mobile/pages/herb-garden/orders.js'
import {growthComputed,growthMethods} from '../../../mobile/pages/herb-garden/growth-ui.js'
import {GROWTH_RULES,awardBadges,selectedBadge} from '../../../mobile/pages/herb-garden/growth.js'
import {garden} from './garden-fixture.mjs'
const now=1800000000000
const folder=new URL('../../../mobile/pages/herb-garden/',import.meta.url)
test('all 42 identities use separate juvenile/mature/material cartoon atlas cells',()=>{
 const source=fs.readFileSync(new URL('sprite-art.js',folder),'utf8').replace(/\/\/ #ifndef MP-WEIXIN[\s\S]*?\/\/ #endif/,'').replace(/^import .*$/gm,'').replace('export function herbFrame','function herbFrame')
 const {HERB_FRAMES}=JSON.parse('{}');const frames=JSON.parse(fs.readFileSync(new URL('art-frames.js',folder),'utf8').replace('export const HERB_FRAMES = ',''));const ctx={HERB_CATALOG:CROPS.filter(c=>!c.supplyCrop),HERB_FRAMES:frames};runInNewContext(source+';this.frame=herbFrame',ctx)
 const seen=new Set()
 for(const crop of CROPS.filter(c=>!c.supplyCrop)){const frames=['seedling','mature','material'].map(stage=>ctx.frame(crop.sprite,stage));assert.ok(frames.every(f=>f.id===crop.id));assert.equal(new Set(frames.map(f=>f.column)).size,crop.acquisition==='source'?1:3);for(const frame of frames)seen.add([frame.src,frame.row,frame.column].join(':'))}
 assert.equal(seen.size,124)
 const component=fs.readFileSync(new URL('GardenSprite.vue',folder),'utf8');assert.doesNotMatch(component,/herbs-atlas\.jpg/);assert.match(component,/optionalFailed=true/)
})
test('a five-item shop row is compact and uses juvenile art while bag materials use harvested art',()=>{
 const {state}=garden();state.panel='shop';state.shopTab='seeds';assert.ok(state.shopTiles.length);assert.equal(state.shopTiles[0].kind,'seeds')
 state.shopTab='supplies';assert.deepEqual(new Set(state.shopTiles.map(t=>t.id)),new Set(RAW_ITEMS.filter(i=>i.acquisition==='source').map(i=>i.id)));assert.ok(state.shopTiles.every(t=>itemFor(t.id).stage==='other' && itemFor(t.id).acquisition==='source'))
 const page=fs.readFileSync(new URL('garden.vue',folder),'utf8');assert.match(page,/repeat\(5,minmax\(0,1fr\)\)/);assert.match(page,/stage="tile.kind==='seeds'/);assert.ok(page.includes(":stage=\"plotStatus(plot)==='growing'?'seedling':'mature'\""))
})
test('every eligible rarity appears and formula sourcing/production stays parity-safe',()=>{
 let state=freshGarden(now);state.level=30;state.coins=10000
 state=localAction(state,{type:'refresh_orders',generation:0},now).state
 assert.deepEqual(new Set(currentOffers(state).map(o=>o.rarity)),new Set(['common','rare','epic']))
 assert.ok(orderAvailability(state).every(t=>t.available))
 const supply=RAW_ITEMS.find(i=>i.id==='prepared_huashi');const before=state.coins;state=localAction(state,{type:'buy_supply',item:supply.id,count:35},now).state
 assert.equal(state.items[supply.id],35);assert.equal(state.coins,before-35*supply.price)
 assert.equal(state.seeds[supply.id],undefined)
 const recipe=RECIPES.find(r=>r.id==='case_qiyin');assert.equal(Object.keys(recipe.ingredients).length,14);assert.deepEqual(recipe.separateIngredients,['prepared_sanqi'])
})
test('six badge families stay compact while a historical equipped badge survives',()=>{
 const state=freshGarden(now);state.level=30;state.fulfilled=200;awardBadges(state,now)
 const view={state,badgeFilter:'earned',achievementDate:()=>'',badgeCondition:()=>''}
 const rows=growthComputed.badgeRows.call(view),active=rows.filter(b=>!b.historical);assert.equal(new Set(active.map(b=>b.kind)).size,6);assert.equal(active.length,18)
 assert.ok(rows.filter(b=>b.historical).every(b=>b.earned && state.growth.badges[b.id]!=null))
 state.growth.badges['order-patient-thirst']=1234;state.growth.selectedBadge='order-patient-thirst'
 assert.equal(selectedBadge(state).id,'order-patient-thirst');assert.equal(state.growth.badges['order-patient-thirst'],1234)
 assert.equal(GROWTH_RULES.badges.length,18)
})
test('the mentor invitation is gone without altering resumed-question routes',()=>{
 const source=fs.readFileSync(new URL('../../../mobile/components/ClinicWorkshop.vue',import.meta.url),'utf8')
 assert.doesNotMatch(source,/师傅这次请你找/);assert.match(source,/continueGathering|gatheringOuting/)
})

test('purchase details replace the quantity dialog and retain seed inventory semantics',()=>{
 const {state}=garden();state.purchaseKind='seeds';state.purchaseItemId='dihuang';state.state.seeds.dihuang=3
 state.showPurchaseDetail();assert.equal(state.purchaseItemId,'');assert.equal(state.usageSeedMode,true);assert.equal(state.usageItem.id,'dihuang')
 state.panel='patients';state.showDetail(itemFor('bohe'));assert.equal(state.usageSeedMode,false)
})
