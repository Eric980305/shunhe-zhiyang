import test from 'node:test'
import assert from 'node:assert/strict'
import {freshGarden,localAction} from '../../../mobile/pages/herb-garden/model.js'
import {CROPS,RAW_ITEMS,itemFor} from '../../../mobile/pages/herb-garden/catalog.js'
import {herbUnlocked} from '../../../mobile/pages/herb-garden/growth.js'
import {RARE_RAW_MATERIALS,RARE_PREPARATIONS} from '../../../mobile/pages/herb-garden/rare-materials.js'
import {ORDER_RULES} from '../../../mobile/pages/herb-garden/order-rules.js'
import {garden} from './garden-fixture.mjs'
const now=1800000000000
const act=(s,type,extra={},at=now)=>localAction(s,{type,...extra},at).state
test('noncultivated materials are purchased as usable stock and retain material stock orders',()=>{
 for(const item of RAW_ITEMS.filter(i=>i.stage==='other')){
  let s=freshGarden(now);s.level=30;s.coins=10000
  assert.throws(()=>act(s,'plant',{item:item.id,plot:1}))
  s=act(s,'buy_supply',{item:item.id,count:2})
  assert.equal(s.items[item.id],2);assert.equal(s.coins,10000-item.price*2)
  assert.equal(itemFor(item.id).stage,'other')
 }
})
test('an unlocked raw shop card opens a real quantity purchase and adds raw stock exactly once',async()=>{
 const {state:s}=garden();s.state.level=4;s.openPanel('shop');s.shopTab='supplies'
 const tile=s.shopTiles.find(t=>t.id==='prepared_huashi')
 assert.ok(tile.unlocked);assert.equal(s.shopTiles[0].id,tile.id)
 const coins=s.state.coins
 s.tapShopTile(tile);assert.equal(s.purchaseItemId,tile.id);assert.equal(s.panel,'shop')
 s.purchaseQuantity='2';await s.confirmPurchase()
 assert.equal(s.state.items.prepared_huashi,2);assert.equal(s.state.coins,coins-tile.price*2)
 assert.equal(s.purchaseItemId,'');await s.confirmPurchase();assert.equal(s.state.items.prepared_huashi,2)
 const unavailable=s.shopTiles.find(t=>t.id==='prepared_lubian')
 s.tapShopTile(unavailable);assert.equal(s.purchaseItemId,'');assert.equal(s.panel,'detail')
 assert.match(s.message,/16级解锁购买/)
})

test('raw source ordering follows actual qualifications then descending unlocked level and ascending locked level for every garden level',()=>{
 const {state:s}=garden();s.openPanel('shop');s.shopTab='supplies'
 const original=JSON.stringify(RAW_ITEMS)
 for(let level=1;level<=30;level++)for(const learned of [[],['jineijin']]){
  s.state.level=level;s.state.growth.learned=learned
  const rows=s.shopTiles
  assert.equal(rows.length,7)
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i],ao=herbUnlocked(a,s.state),bo=herbUnlocked(b,s.state)
   assert.ok(ao || !bo)
   if(ao===bo){assert.ok(ao?a.unlock>=b.unlock:a.unlock<=b.unlock);if(a.unlock===b.unlock)assert.ok(ao?a.price>=b.price:a.price<=b.price)}
  }
 }
 assert.equal(JSON.stringify(RAW_ITEMS),original)
})

test('purchase detail return restores the same product and quantity without sending a purchase',async()=>{
 const {state:s}=garden();s.state.level=4;s.openPanel('shop');s.shopTab='supplies'
 s.tapShopTile(s.shopTiles.find(t=>t.id==='prepared_huashi'));s.purchaseQuantity='3'
 const before=JSON.stringify(s.state)
 s.showPurchaseDetail();assert.equal(s.usageItem.id,'prepared_huashi');assert.equal(s.purchaseItemId,'')
 s.closeUsageDetail();assert.equal(s.usageItem,null);assert.equal(s.purchaseDetailContext,null)
 assert.equal(s.purchaseItemId,'prepared_huashi');assert.equal(s.purchaseKind,'supplies');assert.equal(s.purchaseQuantity,'3')
 assert.equal(JSON.stringify(s.state),before)
 await s.confirmPurchase();assert.equal(s.state.items.prepared_huashi,3);assert.equal(s.state.coins,280-itemFor('prepared_huashi').price*3)
 s.openPurchase('prepared_huashi','supplies');s.showPurchaseDetail();s.owner='different-account';s.closeUsageDetail()
 assert.equal(s.purchaseItemId,'');assert.equal(s.purchaseDetailContext,null)
})

test('locked-source details return to the same shop category and retained browse position',()=>{
 const {state:s}=garden();s.state.level=4;s.openPanel('shop');s.shopTab='supplies'
 s.onSheetScroll({detail:{scrollTop:632}})
 s.tapShopTile(s.shopTiles.find(t=>t.id==='prepared_lubian'))
 assert.equal(s.panel,'detail');assert.equal(s.detailHasParent,true);assert.equal(s.detailBackLabel,'返回药园商城')
 s.onSheetScroll({detail:{scrollTop:0}});assert.equal(s.shopScrollTop,632)
 const before=JSON.stringify(s.state);s.closePanel()
 assert.equal(s.panel,'shop');assert.equal(s.shopTab,'supplies');assert.equal(s.shopScrollRequest,632)
 assert.equal(JSON.stringify(s.state),before)
})
