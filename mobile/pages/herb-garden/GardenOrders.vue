<template>
 <view :class="{'garden-en':isGardenEnglish}" class="clinic-orders">
  <text class="clinic-intro">{{ g('药师、药徒和故事病人会带来不同清单，备齐后可获得铜钱、元宝与历练。') }}</text>
  <text v-if="!friend" class="refresh-note">{{ g('刷新免费 · 更换全部3张订单 · 按当前等级接单') }}</text>
  <view v-if="!friend" class="order-tiers"><view v-for="tier in availability" :key="tier.rarity"><GardenRarity :value="tier.rarity" :english="isGardenEnglish" /><text>{{ tier.available ? (isGardenEnglish?'Available now':'已开放') : (!tier.levelReady?(isGardenEnglish?'Not open · reach garden Lv '+tier.level:'暂未开放 · 药园需达到'+tier.level+'级'):(isGardenEnglish?'Level reached · unlock required materials':'等级已达 · 还需解锁相关药材')) }}</text></view></view>
  <button class="order-appearance" @click="appearanceOpen=!appearanceOpen">{{ isGardenEnglish?'Hall & workshop appearance upgrades ›':'药堂与药坊外观：当前 / 下一级 ›' }}</button><GardenBuildingsGuide v-if="appearanceOpen" :expanded="true" :level="level" :english="isGardenEnglish" :artwork="artwork" />
  <text class="refresh-note">{{ isGardenEnglish?'Delivering one order or stealing one plot costs20 energy; failed attempts do not spend energy.':'交付一张订单、偷取一畦，各消耗20体力；操作未成功不扣体力。' }}</text><text class="refresh-note">{{ friend ? (isGardenEnglish?'Uses your backpack. You receive the reward; your friend’s order is replaced.':'使用自己的背包交付，奖励归你；好友订单同步换新。') : (isGardenEnglish?'Refresh includes each available rarity. New materials and recipes open higher tiers.':'刷新会包含已开放的各档订单；升级或识草解锁原料后，可接更高档订单。') }}</text>
  <text v-if="!ready" class="service-note" role="status">{{ g('药堂订单正在更新，稍后重新进入即可交付或刷新。') }}</text>
  <view v-for="order in orders" :key="order.id" class="clinic-card" :data-offer="order.id">
   <view class="visitor-heading">
    <GardenVisitor :src="artwork.visitors" :revision="revision" :index="order.visitorInfo.portrait" :label="g('{0} · {1}', [g(order.name), g(order.visitorInfo.role)])" @error="$emit('art-error', 'visitors')" />
    <view class="visitor-copy"><text class="visitor-name">{{ g(order.name) }}</text><view class="visitor-meta"><text class="role-badge">{{ g(order.visitorInfo.role) }}</text><GardenRarity :value="order.rarity || 'common'" :english="isGardenEnglish" /></view></view>
   </view>
   <text class="visitor-story">{{ g(order.text) }}</text>
   <view class="visitor-list">
    <text class="list-title">{{ g('访客清单 · {0}种物品', [g(order.needs.length)]) }}</text>
    <view v-for="row in order.needs" :key="row.item.id" class="need-row">
     <GardenSprite :src="artwork.sprites" :revision="revision" :index="row.item.sprite" :size="41" :label="g(row.item.name)" @error="$emit('art-error', 'sprites')" />
     <view class="need-copy"><view class="need-title"><text>{{ g(row.item.name) }}</text><button class="item-detail" :aria-label="g('查看' + row.item.name + '用途')" @click="$emit('detail', row.item)">{{ g('用途 ›') }}</button></view><text class="need-count">{{ g('访客需要 {0}份', [g(row.needed)]) }}</text><view class="owned-line"><text>{{ g('背包已有 {0}份', [g(row.owned)]) }}</text><text :class="row.missing ? 'missing' : 'complete'">{{ g(row.missing ? '还差' + row.missing + '份' : '已备齐') }}</text></view></view>
    </view>
   </view>
   <view class="reward-total"><text>{{ g('铜钱 +{0}', [g(order.total)]) }}</text><text v-if="currencyReady" class="order-ingots">{{ g('元宝 +{0}', [g(order.ingots)]) }}</text><text>{{ g('历练 +{0}', [g(order.xp)]) }}</text></view>
   <text class="reward-detail">{{ g('物品基础价 {0} + 额外奖励 {1}', [g(order.base),g(order.bonus)]) }}</text>
   <text v-if="order.priceChanged" class="refresh-note">{{ isGardenEnglish?(friend?'This saved quote keeps its original reward.':'This saved quote keeps its original reward. Refresh free to use current prices.'):(friend?'该清单保留原报价，按显示奖励结算。':'此清单保留原报价；可免费刷新，按当前物品价接单。') }}</text>
   <button class="deliver-order" :disabled="blocked || !ready || !order.ready" @click="$emit('deliver', order.id)">{{ g(!ready ? '药堂正在更新' : !order.unlocked ? order.level + '级可交付 · 可免费刷新' : !order.energyReady ? '体力不足 · 交付需20体力' : order.missingKinds ? '还缺' + order.missingKinds + '种物品 · 备齐后交付' : '交付清单并领奖 · 20体力') }}</button>
   <text class="story-note">{{ g(order.note) }}</text>
  </view>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenBuildingsGuide from './GardenBuildingsGuide.vue'
import GardenVisitor from './GardenVisitor.vue'
import GardenSprite from './GardenSprite.vue'
import GardenRarity from './GardenRarity.vue'
export default {
 mixins:[gardenCopyMixin],
 components: { GardenBuildingsGuide, GardenRarity, GardenVisitor, GardenSprite }, emits: ['detail', 'deliver', 'art-error'],
 data(){return{appearanceOpen:false}},
 props: { orders: { type: Array, required: true }, artwork: { type: Object, required: true }, revision: { type: Number, default: 0 }, blocked: Boolean, currencyReady: Boolean, ready: Boolean, availability:{type:Array,default:()=>[]}, friend:Boolean, level: { type: Number, required: true } }
}
</script>
<style scoped>
.order-tiers{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;}.order-tiers>view{display:flex;flex-direction:column;gap:3px;font-size:11px;color:#776951;}
.clinic-intro,.refresh-note,.service-note { display: block; font-size: 12px; line-height: 1.7; color: #88724e; }.refresh-note { margin: 5px 0 13px; color: #6c8052; font-size: 10px; }.service-note { margin-bottom: 12px; color: #a86943; }
.clinic-card { padding: 13px; margin-bottom: 13px; border: 1px solid #d3bf8d; border-radius: 15px; background: #fffbed; box-shadow: inset 0 1px #fff; }.visitor-heading { display: flex; align-items: center; gap: 11px; }.visitor-copy { min-width: 0; flex: 1; }.visitor-name { display: block; color: #694a2c; font-size: 17px; line-height: 1.45; font-weight: 750; }.visitor-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 5px; color: #99815b; font-size: 10px; }.role-badge { padding: 2px 6px; border-radius: 4px; background: #e9ecd5; color: #6b8051; }.visitor-story { display: block; margin: 12px 0; color: #8a7653; font-size: 12px; line-height: 1.75; }
.visitor-list { padding: 9px 10px 1px; background: #f4ecd6; border-radius: 10px; }.list-title { display: block; color: #785b35; font-size: 11px; font-weight: 700; padding-bottom: 2px; }.need-row { display: flex; align-items: center; gap: 7px; padding: 8px 0; border-bottom: 1px solid #dfd0a9; }.need-row:last-child { border-bottom: 0; }.need-copy { flex: 1; min-width: 0; }.need-title { display: flex; align-items: center; justify-content: space-between; gap: 5px; color: #695235; font-size: 13px; font-weight: 700; }.item-detail { flex-shrink: 0; padding: 0 0 0 4px; min-width: 38px; min-height: 25px; margin: 0; background: transparent; color: #64806a; font-size: 10px; line-height: 25px; border: none; }.item-detail::after,.deliver-order::after { border: 0; }.need-count { display: block; color: #705737; font-size: 12px; margin-top: 2px; }.owned-line { display: flex; flex-wrap: wrap; gap: 3px 8px; margin-top: 4px; color: #99805b; font-size: 11px; line-height: 1.5; }.complete { color: #648146; }.missing { color: #ac6548; font-weight: 700; }
.reward-total { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 5px; margin: 12px 0 4px; color: #7b5a2d; font-size: 17px; font-weight: 750; }.reward-total>text:last-child { color: #7a8c53; font-size: 12px; }.reward-detail { display: block; color: #a18a62; font-size: 10px; }.deliver-order { width: 100%; margin-top: 11px; padding: 9px 6px; min-height: 42px; border: 1px solid #60803f; border-radius: 9px; background: #7d9958; box-shadow: inset 0 1px #b5c78d,0 2px #72834225; color: #fffcea; font-size: 14px; font-weight: 750; line-height: 1.6; }.deliver-order[disabled] { background: #e6dcb9; color: #a1916a; border-color: #c5b789; box-shadow: none; }.story-note { display: block; margin-top: 10px; color: #9b8b6a; font-size: 10px; line-height: 1.7; }
@media(max-width:350px) { .clinic-card { padding: 10px; }.visitor-name { font-size: 15px; }.visitor-heading { gap: 8px; }.visitor-list { padding-left: 7px; padding-right: 7px; }.need-row { gap: 5px; }.need-title { font-size: 12px; } }
</style>

<style scoped>
.reward-total {flex-wrap:wrap;gap:6px 12px;align-items:center;}.reward-total .order-ingots {font-size:14px;color:#a87c28;font-weight:750;}
</style>

<style scoped>
.garden-en .visitor-name {font-family:Georgia,serif;font-size:17px;line-height:1.25;}
.garden-en .visitor-story {line-height:1.65;}
.garden-en .need-title {font-size:12px;}
.garden-en .need-title>text {min-width:0;}
.garden-en .need-title button {font-size:10px;flex-shrink:0;}
.garden-en .need-line {font-size:11px;line-height:1.5;}
.garden-en .reward-total {font-size:19px;}
.garden-en .deliver-order {line-height:1.35;white-space:normal;}
</style>

<style scoped>.order-tiers{display:block;}.order-tiers>view{flex-direction:row;align-items:center;gap:9px;padding:5px 0;font-size:13px;}.order-appearance{min-height:44px;width:100%;font-size:13px;color:#466e55;background:#edf0e2;border:1px solid #c8d1b7;border-radius:8px;margin:8px 0;}</style>
