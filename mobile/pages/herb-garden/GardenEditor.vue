<template>
 <view :class="{'garden-en':isGardenEnglish}" class="garden-editor" :style="{ width:width+'px',paddingBottom:safeBottom+'px' }">
  <view class="editor-heading"><button class="editor-heading-action" :class="{muted:blocked || !placed}" :disabled="blocked || !placed" @click="$emit('recall-all')"><GardenActionIcon type="recall" :size="20" /><text>{{ g('全部收回') }}</text></button><view class="editor-wallet"><view class="editor-balances"><button class="editor-balance" :disabled="blocked || !ready" :aria-label="g('编辑包铜钱'+coins+'，用元宝兑换铜钱')" @click="$emit('exchange','coins')">{{ g('铜钱 {0}', [g(currencyText(coins))]) }}</button><text aria-hidden="true">·</text><button class="editor-balance" :disabled="blocked || !ready" :aria-label="g('编辑包元宝'+ingots+'，用铜钱兑换元宝')" @click="$emit('exchange','ingots')">{{ g('元宝 {0}', [g(currencyText(ingots))]) }}</button></view><button class="editor-exchange" :disabled="blocked || !ready" @click="$emit('exchange','ingots')">{{ g('货币兑换 ›') }}</button></view><button class="editor-heading-action" :class="{muted:blocked}" :disabled="blocked" @click="$emit('close')"><GardenActionIcon type="close" :size="22" /><text>{{ g('完成编辑') }}</text></button></view>
  <view class="editor-tabs" role="tablist"><button class="editor-tab" v-for="tab in tabs" :key="tab.id" role="tab" :aria-selected="active === tab.id" :class="{selected:active===tab.id}" @click="$emit('tab',tab.id)">{{ g(tab.name) }}</button></view>
  <scroll-view scroll-x class="editor-catalog"><view class="editor-items"><view v-for="item in items" :key="item.id" class="editor-item" :class="{ full: placedCount(item.id) >= item.limit }">
   <button class="item-place" :class="{muted:blocked || !(bag[item.id] > 0) || placedCount(item.id) >= item.limit}" :disabled="blocked || !(bag[item.id] > 0) || placedCount(item.id) >= item.limit" :aria-label="g('从编辑包放置'+item.name)" @click="$emit('select',item.id)"><text class="item-name">{{ g(item.name) }}</text><GardenDecoration :item="item" :src="artwork.decorationsFront" :size="72" @error="$emit('art-error',$event)" /><text class="item-owned">{{ g('包中 {0} · 已放 {1}/{2}', [g(bag[item.id] || 0),g(placedCount(item.id)),g(item.limit)]) }}</text></button>
   <text v-if="placedCount(item.id) >= item.limit" class="item-cap">{{ g('已到放置上限') }}</text><button v-else-if="item.price != null" class="item-buy" :class="{muted:blocked || ingots < item.price}" :disabled="blocked || ingots < item.price" :aria-label="g(item.price+'元宝购买一件'+item.name)" @click="$emit('buy',item.id)">{{ g('元宝 {0}', [g(item.price)]) }}</button><text v-else class="item-source">{{ g(item.reward ? item.reward+'朵桃花奖励' : '初始赠送 · 唯一') }}</text>
  </view></view></scroll-view>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenDecoration from './GardenDecoration.vue'
import GardenActionIcon from './GardenActionIcon.vue'
import {currencyText} from './garden-life.js'
export default {
 mixins:[gardenCopyMixin],
 components:{GardenDecoration,GardenActionIcon},emits:['recall-all','close','tab','select','buy','art-error','exchange'],
 props:{width:Number,safeBottom:Number,coins:Number,ingots:Number,ready:Boolean,blocked:Boolean,active:String,items:Array,bag:Object,placements:Array,artwork:Object},
 data(){return{tabs:[{id:'all',name:'全部'},{id:'production',name:'生产建筑'},{id:'plants',name:'草木'},{id:'decorations',name:'装饰建筑'}]}},
 computed:{placed(){return this.placements.length}},methods:{currencyText,placedCount(id){return this.placements.filter(p=>p.item===id).length}}
}
</script>
<style scoped>
.garden-editor {position:absolute;bottom:0;left:50%;transform:translateX(-50%);z-index:55;box-sizing:border-box;background:#fff2cf;border-top:3px solid #cfac62;box-shadow:0 -4px 14px #3e4c3920;color:#795b35;}.editor-heading {display:flex;align-items:center;justify-content:space-between;padding:7px 8px;font-size:11px;gap:4px;}.editor-heading-action {display:flex;align-items:center;gap:3px;padding:4px 5px;line-height:20px;font-size:11px;color:#77532b;background:transparent;margin:0;}.editor-heading-action::after,.editor-tab::after,.item-place::after {border:0;}.editor-wallet {display:flex;flex-direction:column;align-items:center;gap:2px;font-size:10px;}.garden-editor .editor-exchange {padding:0;margin:0;background:transparent;color:#917130;font-size:10px;line-height:19px;height:19px;}.editor-tabs {display:flex;padding:0 7px;gap:4px;}.editor-tab {flex:1;font-size:12px;line-height:31px;color:#f9e8b5;background:#a96337;border:1px solid #ba7649;border-radius:10px 10px 0 0;margin:0;padding:0 3px;}.editor-tabs .selected {background:#f9d26f;border-color:#c59c4d;color:#795326;font-weight:700;}.editor-catalog {white-space:nowrap;height:168px;}.editor-items {display:inline-flex;gap:8px;padding:8px;}.editor-item {width:108px;flex-shrink:0;position:relative;box-sizing:border-box;padding:5px 4px;background:#f1dfb5;border:1px solid #dec38e;border-radius:15px;white-space:normal;text-align:center;}.item-place {display:flex;align-items:center;flex-direction:column;background:transparent;margin:0;padding:0;line-height:1.4;color:#886a42;border:0;font-size:11px;}.item-name {font-size:13px;}.item-owned {font-size:10px;white-space:nowrap;}.item-buy {margin:5px 0 0;padding:0;line-height:27px;height:27px;border-radius:8px;border:1px solid #b98337;background:#edbb5c;font-size:12px;color:#fffbea;}.item-source {display:block;margin-top:9px;font-size:10px;color:#8b7350;}.item-cap {display:block;margin-top:8px;font-size:11px;color:#805c3a;}.full {background:#d8c9a7;}.item-place.muted {color:#8c795c;opacity:.85;}.item-buy.muted {background:#d4c298;color:#f8f1da;}.editor-heading-action.muted {opacity:.45;}
</style>

<style scoped>
.editor-balances {display:flex;align-items:center;justify-content:center;gap:3px;white-space:nowrap;}.garden-editor .editor-balance {display:flex;align-items:center;justify-content:center;font-size:10px;color:#795b35;background:transparent;border:0;padding:0 1px;margin:0;height:20px;line-height:20px;min-width:0;}.editor-balance::after {border:0;}
</style>

<style scoped>
.garden-en .editor-tab {font-size:11px;line-height:31px;}
.garden-en .editor-heading-action {font-size:10px;line-height:16px;gap:3px;padding:4px 2px;}
.garden-en .editor-heading-action>text {max-width:43px;white-space:normal;}
.garden-en .editor-wallet {min-width:0;}
.garden-en .editor-balances {gap:1px;}
.garden-en .editor-balance {font-size:9px;}
.garden-en .editor-item {width:120px;}
.garden-en .item-name {font-size:12px;line-height:15px;min-height:30px;display:flex;align-items:center;justify-content:center;}
.garden-en .item-owned {font-size:9px;}
.garden-en .item-source,.garden-en .item-cap {font-size:9px;line-height:13px;margin-top:5px;}
.garden-en .editor-catalog {height:184px;}
</style>
