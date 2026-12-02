import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {CROPS,RAW_MATERIALS,PREPARED_ITEMS,OTHER_MATERIALS,MEDICINES,RECIPES,RAW_ITEMS,ECONOMY_RULES,itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {auditEconomy} from '../../../mobile/pages/herb-garden/economy.js'
import {freshGarden,localAction} from '../../../mobile/pages/herb-garden/model.js'
import {SHOP_RULES,matchesShopRules} from '../../../mobile/pages/herb-garden/shop.js'
const now=1800000000000
const act=(state,type,fields={})=>localAction(state,{type,...fields},now).state

test('every higher level has higher prices within all five resource categories; ties within a level are valid',()=>{
 for(const [items,field] of [[CROPS.filter(x=>x.acquisition!=='source'),'seedPrice'],[RAW_MATERIALS,'price'],[PREPARED_ITEMS,'price'],[OTHER_MATERIALS,'price'],[MEDICINES,'price']]){
  for(const lower of items)for(const higher of items)if(lower.unlock<higher.unlock)assert.ok(lower[field]<higher[field],`${lower.id}:${lower[field]} < ${higher.id}:${higher[field]}`)
 }
 const crops=structuredClone(CROPS),raw=structuredClone(RAW_ITEMS),recipes=structuredClone(RECIPES)
 assert.deepEqual(auditEconomy(recipes,raw,crops),ECONOMY_RULES,'auditing a second time must not inflate prices')
})

test('each cultivation and processing step earns more than selling its inputs, including same-level further preparation',()=>{
 for(const crop of CROPS.filter(x=>x.acquisition!=='source')){
  const raw=RAW_MATERIALS.find(x=>x.herbId===crop.id)
  assert.ok(raw.price*crop.yield>crop.seedPrice,crop.id+' cultivation margin')
 }
 for(const recipe of RECIPES){
  const input=Object.entries(recipe.ingredients).reduce((sum,[id,n])=>sum+itemFor(id).price*n,0)
  assert.ok(recipe.price>input+2,recipe.id+' processing margin')
  assert.equal(recipe.pricing.inputValue,input,recipe.id)
 }
 assert.equal(itemFor('prepared_paojiang').unlock,itemFor('ganjiang').unlock)
})

test('actual seed and other-material purchases and inventory sales use the displayed unit prices',()=>{
 for(const crop of CROPS.filter(x=>x.acquisition!=='source')){
  const s=Object.assign(freshGarden(now),{level:30,coins:100000});const out=act(s,'buy',{item:crop.id,count:2})
  assert.equal(out.coins,100000-2*crop.seedPrice,crop.id);assert.equal(out.seeds[crop.id],(s.seeds[crop.id]||0)+2)
 }
 for(const item of [...RAW_MATERIALS,...PREPARED_ITEMS,...OTHER_MATERIALS,...MEDICINES]){
  const s=Object.assign(freshGarden(now),{level:30,coins:100000,items:{[item.id]:2}})
  assert.equal(act(s,'sell',{item:item.id,count:2}).coins,100000+item.price*2,item.id)
 }
 const chicken=OTHER_MATERIALS.find(x=>x.id==='jineijin'),s=Object.assign(freshGarden(now),{level:30,coins:100000})
 assert.equal(act(s,'buy',{item:'jineijin',count:2}).coins,act(s,'buy_supply',{item:'jineijin',count:2}).coins)
 assert.equal(CROPS.find(x=>x.id==='jineijin').seedPrice,chicken.price)
})

test('shop rejects a stale or individually altered price table, and server catalog matches the whole client economy',()=>{
 assert.equal(matchesShopRules(SHOP_RULES),true)
 const stale=structuredClone(SHOP_RULES);delete stale.economy;assert.equal(matchesShopRules(stale),false)
 const altered=structuredClone(SHOP_RULES);altered.economy.prices[0].buy++;assert.equal(matchesShopRules(altered),false)
 const server=JSON.parse(fs.readFileSync(new URL('../server/catalog.json',import.meta.url)))
 assert.deepEqual(server.economy,ECONOMY_RULES)
})

test('all79 primary crop chains preserve seedling price ranks in harvested herbs and prepared forms',()=>{
 const rows=CROPS.filter(c=>c.acquisition!=='source').map(crop=>{
  const raw=RAW_MATERIALS.find(item=>item.herbId===crop.id)
  const prepared=PREPARED_ITEMS.find(item=>item.unlock===crop.unlock && Object.keys(item.ingredients).length===1 && item.ingredients[raw.id]===1)
  assert.ok(prepared,crop.id+' has one primary prepared form');return {crop,raw,prepared}
 })
 assert.equal(rows.length,79)
 for(const lower of rows)for(const higher of rows)if(lower.crop.seedPrice<higher.crop.seedPrice){
  assert.ok(lower.raw.price<higher.raw.price,lower.crop.id+' raw < '+higher.crop.id)
  assert.ok(lower.prepared.price<higher.prepared.price,lower.crop.id+' prepared < '+higher.crop.id)
 }
})
