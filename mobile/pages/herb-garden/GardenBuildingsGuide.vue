<template>
 <view class="building-guide">
  <button class="building-guide-toggle" @click="open=!open"><text>{{ english?'Hall & workshop appearances':'药堂与药坊 · 外观进阶' }}</text><text>{{ open?'⌃':'⌄' }}</text></button>
  <view class="building-current"><text>{{ english?'Current: ':'当前：' }}{{ level }}{{ english?' Lv · ':'级 · ' }}{{ current.name[english?'en':'zh'] }}</text><text>{{ next ? (english?'Next change at garden Lv '+next.min:'下次焕新：药园'+next.min+'级') : (english?'Highest appearance reached':'已达最高外观') }}</text></view>
  <view v-if="open"><text class="building-guide-note">{{ english?'Both buildings change automatically at garden levels 1, 6, 11 and 21. No separate purchase. Workshop capacity uses a separate construction upgrade.':'药园达到1、6、11、21级时，两栋建筑自动一起换新貌，无需另买。药坊加工区数量另用建材扩建。' }}</text>
   <view v-for="tier in tiers" :key="tier.min" class="building-stage" :class="{current:current.min===tier.min}">
    <view class="building-stage-heading"><text>{{ tier.min }}{{ english?' Lv · ':'级 · ' }}{{ tier.name[english?'en':'zh'] }}</text><text>{{ current.min===tier.min?(english?'Current':'当前'):level>=tier.min?(english?'Unlocked':'已解锁'):(english?'Not yet':'待解锁') }}</text></view>
    <view class="building-preview-pair"><view><GardenBuildingSkin kind="pharmacy" :preview="true" :english="english" :level="tier.min" :width="112" :height="86" /><text>{{ english?'Workshop':'药坊' }}</text></view><view><GardenBuildingSkin kind="clinic" :preview="true" :english="english" :level="tier.min" :width="112" :height="86" /><text>{{ english?'Order hall':'药堂' }}</text></view></view>
   </view>
  </view>
 </view>
</template>
<script>
import {GROWTH_RULES} from './growth-rules.js'
import GardenBuildingSkin from './GardenBuildingSkin.vue'
export default {components:{GardenBuildingSkin},props:{level:{type:Number,required:true},expanded:Boolean,english:Boolean,artwork:Object},data(){return{open:this.expanded,tiers:GROWTH_RULES.tiers}},computed:{current(){return this.tiers.find(t=>this.level>=t.min && this.level<=t.max) || this.tiers[0]},next(){return this.tiers.find(t=>t.min>this.level)}}}
</script>
<style scoped>.building-guide{border:1px solid #c7bfa5;border-radius:10px;background:#faf7e9;margin:8px 0;color:#5d624b;overflow:hidden;}.building-guide-toggle{display:flex;align-items:center;justify-content:space-between;min-height:44px;padding:8px 11px;background:transparent;font-size:14px;color:#405c46;}.building-guide-toggle::after{border:0;}.building-current{display:flex;flex-direction:column;gap:3px;padding:0 11px 10px;font-size:13px;color:#75815d;}.building-guide-note{display:block;padding:3px 11px 10px;font-size:13px;line-height:1.7;}.building-stage{padding:10px;border-top:1px solid #e0dac7;}.building-stage.current{background:#eaf0e2;}.building-stage-heading{display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:14px;}.building-stage-heading>text:last-child{font-size:12px;color:#82816a;}.building-preview-pair{display:flex;align-items:center;justify-content:space-around;gap:8px;margin-top:8px;}.building-preview-pair>view{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:13px;color:#65724f;}</style>
