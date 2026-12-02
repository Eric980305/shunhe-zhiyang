<template>
 <view :class="{'garden-en':isGardenEnglish}" class="garden-loading" :style="{paddingTop:safeTop+'px',paddingBottom:safeBottom+'px'}" role="dialog" :aria-label="g('药园加载中')">
  <button class="loading-back" :aria-label="g('退出药园加载')" @click="$emit('back')">{{ g('‹ 返回') }}</button>
  <view class="loading-content"><view class="loading-emblem" aria-hidden="true">{{ g('本草') }}</view><text class="loading-title">{{ g('本草药园') }}</text><text class="loading-subtitle">{{ g('一畦药草，一点本草') }}</text>
   <text class="loading-heading">{{ g(offline?'无网络':error?'加载遇到问题':'正在加载中') }}</text><text class="loading-caption" role="status">{{ g(caption) }}</text>
   <view class="loading-progress" role="progressbar" :aria-label="g('药园加载进度')" :aria-valuenow="progress" :aria-valuemin="0" :aria-valuemax="100"><view class="loading-progress-fill" :style="{width:progress+'%'}"></view></view><text class="loading-percent">{{ g(progress) }}%</text>
   <text v-if="error && !offline" class="loading-error" role="alert">{{ g(error) }}</text><template v-if="error && !offline"><button class="loading-retry" :disabled="busy" @click="$emit('retry')">{{ g(busy?'正在自动重试…':'重新加载') }}</button><button v-if="canPlayLocal" class="loading-local" @click="$emit('local')">{{ g('先进入本机药园') }}</button><text v-if="canPlayLocal" class="loading-tip">{{ g('本机药园与云端存档分开。') }}</text></template>
   <text class="loading-tip">{{ g(offline?'请连接网络，恢复后将自动重新加载。':error?'加载完成后再进入药园。':'正在准备风景、药草与药园进度，请稍候。') }}</text>
  </view>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
export default {
 mixins:[gardenCopyMixin],emits:['retry','back','local'],props:{progress:Number,caption:String,error:String,safeTop:Number,safeBottom:Number,canPlayLocal:Boolean,busy:Boolean,offline:Boolean}}
</script>
<style scoped>
.garden-loading {position:fixed;top:0;right:0;bottom:0;left:0;z-index:500;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 36%,#fff7d9 0%,#f5e9bf 62%,#e5d7a3 100%);color:#725936;}.garden-loading .loading-back {position:absolute;left:17px;top:calc(16px + var(--garden-top,0px));margin:0;padding:7px 10px;background:#fff8df;color:#7c6640;border:1px solid #cfb779;border-radius:18px;font-size:13px;line-height:20px;}.loading-back::after,.loading-retry::after,.loading-local::after {border:0;}.loading-content {width:100%;max-width:340px;box-sizing:border-box;padding:24px 30px;text-align:center;}.loading-emblem {display:flex;align-items:center;justify-content:center;width:76px;height:76px;margin:0 auto 18px;border:2px solid #b7b77a;outline:5px solid #e5e4ba;border-radius:50%;background:#eef0d1;color:#73834a;font-size:24px;letter-spacing:3px;}.loading-title,.loading-subtitle,.loading-heading,.loading-caption,.loading-percent,.loading-error,.loading-tip {display:block;}.loading-title {font-size:30px;font-weight:750;letter-spacing:4px;}.loading-subtitle {margin-top:9px;font-size:12px;color:#97845d;}.loading-heading {margin-top:38px;font-size:17px;font-weight:650;}.loading-caption {min-height:37px;margin-top:12px;font-size:12px;line-height:1.6;color:#93825b;}.loading-progress {height:11px;border:1px solid #cbb77f;border-radius:9px;background:#e4d8b2;overflow:hidden;}.loading-progress-fill {height:100%;border-radius:7px;background:linear-gradient(90deg,#a4b573,#7e984c);transition:width .15s linear;}.loading-percent {margin-top:9px;font-size:13px;color:#7c8a50;}.loading-error {margin-top:14px;font-size:13px;line-height:1.7;color:#a06842;}.garden-loading .loading-retry {margin:17px 0 0;padding:9px;border-radius:12px;background:#859d59;color:#fffbe6;font-size:15px;line-height:23px;}.garden-loading .loading-local {margin:10px 0 0;padding:5px;background:transparent;color:#8c7546;font-size:12px;line-height:22px;}.garden-loading .loading-retry[disabled] {opacity:.65;}.loading-tip {margin-top:24px;font-size:11px;line-height:1.8;color:#a08d67;}@media(max-height:600px){.loading-content {padding-top:35px;padding-bottom:12px;}.loading-emblem {width:54px;height:54px;margin-bottom:11px;font-size:20px;}.loading-title {font-size:25px;}.loading-heading {margin-top:21px;}.loading-tip {margin-top:13px;}}
</style>

<style scoped>
.garden-en .loading-emblem {font-size:15px;letter-spacing:1px;}
.garden-en .loading-title {font-family:Georgia,serif;font-size:29px;letter-spacing:1px;}
.garden-en .loading-subtitle {line-height:1.5;}
.garden-en .loading-heading {font-size:17px;}
.garden-en .loading-caption {min-height:48px;}
</style>
