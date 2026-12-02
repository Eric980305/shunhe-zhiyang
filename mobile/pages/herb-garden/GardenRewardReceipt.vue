<template>
 <view class="reward-receipt-overlay" :class="{'garden-en':isGardenEnglish}" :style="safeStyle" @click="$emit('close')" @touchmove.stop.prevent>
  <view class="reward-receipt-content" role="dialog" aria-modal="true" :aria-label="g(receipt.title)" @click.stop>
   <view class="receipt-heading"><view class="heading-rule"></view><text class="receipt-title">{{ g(receipt.title) }}</text><view class="heading-rule"></view></view>
   <text class="receipt-source">{{ receipt.level ? g(receipt.levelLabel,[receipt.level]) : g(receipt.source) }}</text>
   <scroll-view scroll-y class="receipt-scroll" :style="{maxHeight:listHeight+'px'}">
    <view class="receipt-items" :class="{'receipt-items-pair':receipt.entries.length===2}">
     <view v-for="entry in receipt.entries" :key="entry.id" class="receipt-item" :aria-label="g('{0}，获得{1}',[g(entry.name),entry.count])">
      <view class="receipt-art" :class="'receipt-art-'+entry.kind">
       <GardenSprite v-if="entry.kind==='medicine' || entry.kind==='seed' || entry.kind==='material'" :src="artwork.sprites" :revision="revision" :index="entry.sprite" :stage="entry.kind==='seed'?'seedling':entry.artStage || 'material'" :size="spriteSize" :label="g(entry.name)" @error="$emit('art-error','sprites')" />
       <GardenBadge v-else-if="entry.kind==='badge'" :badge="entry.badge" :size="spriteSize" :english="isGardenEnglish" :label="g(entry.name)" /><view v-else-if="entry.kind==='coins'" class="receipt-coin" aria-hidden="true"><view class="coin-hole"></view></view>
       <view v-else-if="entry.kind==='ingots'" class="receipt-ingot" aria-hidden="true"><view class="ingot-wing ingot-wing-left"></view><view class="ingot-wing ingot-wing-right"></view><view class="ingot-center"></view><view class="ingot-bowl"></view></view>
       <view v-else class="receipt-xp" aria-hidden="true"><view class="xp-leaf xp-leaf-left"></view><view class="xp-leaf xp-leaf-right"></view><view class="xp-stem"></view></view>
      </view>
      <text class="receipt-count">+{{ entry.count }}</text><text class="receipt-item-name">{{ g(entry.name) }}</text>
     </view>
    </view>
   </scroll-view>
   <text v-for="gift in receipt.compensation || []" :key="gift.herb" class="receipt-compensation">{{ g('识草已提前解锁，原药苗礼包等价换为{0}元宝＋{1}铜钱',[gift.ingots,gift.coins]) }}</text>
  </view>
  <button class="receipt-dismiss" :aria-label="g('关闭获得奖励弹层')" @click.stop="$emit('close')">{{ g('点击空白处关闭') }}</button>
 </view>
</template>

<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenSprite from './GardenSprite.vue'
import GardenBadge from './GardenBadge.vue'
export default {
 mixins:[gardenCopyMixin], components:{GardenSprite,GardenBadge}, emits:['close','art-error'],
 props:{receipt:{type:Object,required:true},artwork:{type:Object,required:true},revision:{type:Number,default:0},width:{type:Number,default:390},height:{type:Number,default:844},safeTop:{type:Number,default:0},safeBottom:{type:Number,default:0}},
 computed:{
  safeStyle(){return {paddingTop:(this.safeTop+24)+'px',paddingBottom:(this.safeBottom+28)+'px'}},
  listHeight(){return Math.max(120,this.height-this.safeTop-this.safeBottom-210)},
  spriteSize(){return this.width<350?64:76}
 }
}
</script>

<style scoped>
.reward-receipt-overlay {position:fixed;top:0;right:0;bottom:0;left:0;z-index:9000;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(10,17,12,.85);color:#fff5d7;animation:receipt-appear .2s ease-out;}
.reward-receipt-content {width:calc(100% - 36px);max-width:480px;box-sizing:border-box;text-align:center;animation:receipt-rise .24s ease-out;}
.receipt-heading {display:flex;align-items:center;justify-content:center;gap:12px;padding:5px 0;}.receipt-title {font-family:'Songti SC','Noto Serif CJK SC',serif;font-size:40px;font-weight:800;line-height:1.3;letter-spacing:4px;color:#ffe5a2;text-shadow:0 2px 0 #8c612c,0 0 18px #d2a44e99;white-space:nowrap;}.heading-rule {width:30px;height:1px;background:#d2a559;box-shadow:0 0 8px #edc66b;}.receipt-source {display:block;margin:12px 0 26px;color:#e1c98c;font-size:12px;letter-spacing:2px;line-height:1.5;}
.receipt-scroll {width:100%;}.receipt-items {display:flex;flex-wrap:wrap;justify-content:center;gap:25px 14px;padding:6px 4px 14px;box-sizing:border-box;}.receipt-item {width:calc((100% - 28px)/3);max-width:120px;min-width:0;display:flex;flex-direction:column;align-items:center;}.receipt-items-pair {gap:28px;}.receipt-items-pair .receipt-item {width:calc((100% - 56px)/2);}.receipt-art {width:88px;height:88px;box-sizing:border-box;border:1px solid #dfb55e;border-radius:12px;display:flex;align-items:center;justify-content:center;background:linear-gradient(145deg,#574327,#29261c);box-shadow:inset 0 0 16px #bd90442e,0 0 13px #d4af5520;}.receipt-art-medicine {border-color:#acc477;background:linear-gradient(145deg,#43563a,#222e22);}.receipt-art-xp {border-color:#bad491;background:linear-gradient(145deg,#4a5937,#272f20);}.receipt-count {display:block;color:#ffe8ae;font-family:Georgia,serif;font-size:23px;line-height:1.3;font-weight:700;margin-top:8px;max-width:100%;overflow-wrap:anywhere;}.receipt-item-name {display:block;color:#fff4d4;font-size:13px;line-height:1.5;margin-top:4px;max-width:100%;overflow-wrap:break-word;}
.receipt-coin {width:57px;height:57px;box-sizing:border-box;border:5px solid #f7d57c;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#e8af47;box-shadow:inset 0 0 0 2px #b98130,0 3px 0 #97642a,0 0 12px #f8d67540;}.coin-hole {width:16px;height:16px;border:2px solid #f9db95;background:#6a4f2a;box-shadow:inset 1px 1px #ad752b;}
.receipt-ingot {width:66px;height:52px;position:relative;}.ingot-wing {position:absolute;width:29px;height:26px;top:12px;background:#ffe09a;border:2px solid #ce923a;border-radius:5px 5px 16px 16px;}.ingot-wing-left {left:0;transform:rotate(26deg);}.ingot-wing-right {right:0;transform:rotate(-26deg);}.ingot-center {position:absolute;left:18px;top:5px;width:30px;height:25px;border-radius:50%;background:#ffe9ae;border:2px solid #dca449;box-shadow:inset 0 -7px #efc05e;}.ingot-bowl {position:absolute;left:8px;right:8px;bottom:0;height:26px;box-sizing:border-box;border:2px solid #e4ae4e;border-radius:4px 4px 24px 24px;background:linear-gradient(#f7d37e,#dc9c35);box-shadow:0 3px #98652b;}
.receipt-xp {width:62px;height:62px;position:relative;box-sizing:border-box;border:2px solid #a8c77a;border-radius:50%;background:#576d38;box-shadow:inset 0 0 0 4px #3d502b;}.xp-leaf {position:absolute;top:13px;width:19px;height:29px;background:#cee69b;border:1px solid #91b467;border-radius:2px 20px 3px 20px;}.xp-leaf-left {left:9px;transform:rotate(-12deg);}.xp-leaf-right {right:9px;transform:rotate(87deg);}.xp-stem {position:absolute;left:28px;bottom:10px;width:3px;height:24px;border-radius:3px;background:#e1ebb0;}
.receipt-dismiss {flex-shrink:0;display:block;margin:36px 0 0;padding:10px 20px;min-height:44px;line-height:24px;border:0;border-radius:22px;background:transparent;color:#dfd8bf;font-size:13px;letter-spacing:1px;}.receipt-dismiss::after {border:0;}.garden-en .receipt-title {font-family:Georgia,serif;font-size:33px;letter-spacing:0;white-space:normal;}.garden-en .receipt-source {letter-spacing:.5px;}.garden-en .receipt-item-name {font-family:Arial,Helvetica,sans-serif;font-size:12px;}
@media(max-width:350px){.receipt-title {font-size:34px;letter-spacing:2px;}.heading-rule {width:18px;}.receipt-art {width:76px;height:76px;}.receipt-items {gap:20px 10px;}.receipt-item {width:calc((100% - 20px)/3);}.receipt-count {font-size:20px;}.receipt-source {margin-bottom:20px;}.garden-en .receipt-title {font-size:29px;}}
@keyframes receipt-appear {from{opacity:0}to{opacity:1}}@keyframes receipt-rise {from{opacity:.5;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@media(prefers-reduced-motion:reduce){.reward-receipt-overlay,.reward-receipt-content {animation:none;}}
</style>

<style scoped>.receipt-compensation{display:block;font-size:12px;line-height:1.6;margin:8px 12px;color:#e7d49b;}</style>
