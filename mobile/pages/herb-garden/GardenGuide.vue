<template>
 <view :class="{'garden-en':isGardenEnglish}" class="guide-mask" @touchmove.stop.prevent @click.stop>
  <view v-for="(shade,i) in layout.shades" :key="i" class="guide-shade" :style="rectStyle(shade)"></view>
  <view v-if="layout.hole" class="guide-focus" :style="rectStyle(layout.hole)" aria-hidden="true"></view>
  <view class="guide-card" :style="rectStyle(layout.card)" role="dialog" :aria-label="g('药园指引，第'+(index+1)+'步：'+step.title)">
   <view v-if="layout.hole" class="guide-pointer" :class="layout.placement" :style="{left:(layout.arrowLeft-8)+'px'}"></view>
   <view class="guide-heading"><text class="guide-counter">{{ g('初入药园 · {0} / {1}', [g(index+1),g(total)]) }}</text><button class="guide-skip" :aria-label="g('跳过首次指引')" @click.stop="$emit('finish')">{{ g('跳过') }}</button></view>
   <text class="guide-title">{{ g(step.title) }}</text>
   <scroll-view scroll-y class="guide-copy" :style="{height:Math.max(32,layout.card.height-(isGardenEnglish?148:128))+'px'}" @touchmove.stop><text class="guide-copy-text" role="status">{{ g(error || (pending?'正在定位操作区域…':step.text)) }}</text></scroll-view>
   <view class="guide-actions"><button v-if="index>0" class="guide-previous" :class="{'guide-disabled':pending}" :disabled="pending" @click.stop="$emit('previous')">{{ g('上一步') }}</button><button v-if="error" class="guide-next" @click.stop="$emit('retry')">{{ g('重新定位') }}</button><button v-else class="guide-next" :class="{'guide-disabled':pending}" :disabled="pending" @click.stop="$emit('next')">{{ g(index===total-1?'完成':'下一步') }}</button></view>
  </view>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
export default {
 mixins:[gardenCopyMixin],
 emits:['next','previous','finish','retry'],
 props:{step:Object,index:Number,total:Number,layout:Object,pending:Boolean,error:String},
 methods:{rectStyle(rect){return {left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'}}}
}
</script>
<style scoped>
.guide-mask {position:fixed;top:0;right:0;bottom:0;left:0;z-index:490;pointer-events:auto;}.guide-shade {position:absolute;background:#152314bd;pointer-events:none;}.guide-focus {position:absolute;box-sizing:border-box;border:2px solid #ffe6a0;border-radius:12px;box-shadow:0 0 0 2px #fff8d966,0 0 14px #ffe3a477;pointer-events:none;}.guide-card {position:absolute;box-sizing:border-box;padding:13px 15px;border:2px solid #c7a65e;border-radius:16px;background:#fff5d9;color:#795b35;box-shadow:0 4px 16px #13200f38;display:flex;flex-direction:column;gap:8px;}.guide-pointer {position:absolute;width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;}.guide-pointer.below {top:-8px;border-bottom:8px solid #fff5d9;}.guide-pointer.above {bottom:-8px;border-top:8px solid #fff5d9;}.guide-heading {display:flex;align-items:center;justify-content:space-between;flex-shrink:0;gap:8px;height:20px;}.guide-counter {font-size:11px;color:#9b855a;}.guide-card .guide-skip {margin:0;padding:0 2px;background:transparent;color:#998561;font-size:12px;line-height:20px;min-height:20px;}.guide-skip::after,.guide-next::after,.guide-previous::after {border:0;}.guide-title {display:block;font-weight:750;font-size:18px;line-height:24px;flex-shrink:0;}.guide-copy {flex:1;min-height:26px;font-size:13px;line-height:1.7;}.guide-copy-text {display:block;}.guide-actions {display:flex;gap:9px;flex-shrink:0;}.guide-card .guide-next,.guide-card .guide-previous {flex:1;margin:0;padding:7px 5px;font-size:14px;line-height:23px;border-radius:10px;}.guide-card .guide-next {background:#849d56;color:#fffbe7;}.guide-card .guide-previous {background:#ecddb5;color:#8e7446;}.guide-card .guide-disabled {opacity:.5;}@media(max-width:350px){.guide-card {padding:10px 12px;gap:6px;}.guide-title {font-size:17px;}.guide-copy {font-size:12px;}}
</style>

<style scoped>
.garden-en .guide-title {font-family:Georgia,serif;font-size:17px;line-height:21px;}
.garden-en .guide-copy {font-size:12px;line-height:1.6;}
.garden-en .guide-counter {font-size:11px;}
</style>
