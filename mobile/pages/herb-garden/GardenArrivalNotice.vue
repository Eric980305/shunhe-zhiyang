<template>
 <view class="arrival-overlay">
  <view class="arrival-dialog" role="dialog" :aria-label="english?'New learning unlocks':'新增识草解锁'">
   <text class="arrival-kicker">{{ english ? 'Learning joins your garden' : '识草成果带进药园了' }}</text>
   <text class="arrival-title">{{ english ? herbs.length+' materials unlocked' : herbs.length+'种本草已解锁' }}</text>
   <scroll-view scroll-y class="arrival-body" :style="{height:Math.min(herbs.length*(english?84:64)+(english?160:110),Math.max(160,height-260))+'px'}">
    <text class="arrival-copy">{{ english ? 'Collected in learning. Their growing resources or sourced materials are now available here.' : '这些本草已在寻百草收集，现在可以在药园购买培育资源或采办材料。' }}</text>
    <view class="arrival-list"><view v-for="herb in herbs" :key="herb.id" class="arrival-herb"><text>{{ english?herb.names.en:herb.name }}</text><text>{{ english ? (herb.acquisition==='source'?'Source material':'Growing resource available') : (herb.acquisition==='source'?'可采办材料':'可购买'+herb.seedName) }}</text></view></view>
    <text class="arrival-note">{{ english ? 'Already shown unlocks will not be announced again.' : '只提示新变化，已告知过的不再重复提示。' }}</text>
   </scroll-view>
   <view class="arrival-actions"><button class="arrival-later" @click="$emit('acknowledge',false)">{{ english?'Got it':'知道了' }}</button><button class="arrival-shop" @click="$emit('acknowledge',true)">{{ english?'Open shop':'去看看' }}</button></view>
  </view>
 </view>
</template>
<script>
export default { props:{herbs:{type:Array,default:()=>[]},english:{type:Boolean,default:false},height:{type:Number,default:568}},emits:['acknowledge'] }
</script>
<style scoped>
.arrival-overlay{position:fixed;inset:0;z-index:320;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:#233c2f80;}.arrival-dialog{width:100%;max-width:400px;max-height:94vh;box-sizing:border-box;overflow:hidden;border:2px solid #c9b888;border-radius:24px;background:#fff8e3;color:#3c5540;padding:22px 20px;}.arrival-copy,.arrival-note,.arrival-dialog>text{display:block;}.arrival-kicker{font-size:13px;color:#7f8c65;}.arrival-title{font-size:23px;font-weight:700;margin:5px 0 12px;line-height:1.5;}.arrival-copy{font-size:15px;line-height:1.7;}.arrival-list{margin:12px 0;border-top:1px solid #e2dac0;border-bottom:1px solid #e2dac0;}.arrival-herb{padding:10px 0;}.arrival-herb>text{display:block;line-height:1.6;}.arrival-herb>text:first-child{font-size:17px;font-weight:600;}.arrival-herb>text:last-child{font-size:13px;color:#7a8068;}.arrival-note{font-size:12px;color:#8a8d76;line-height:1.7;}.arrival-actions{display:flex;gap:12px;margin-top:16px;}.arrival-actions button{flex:1;min-height:46px;padding:8px;border-radius:12px;font-size:16px;display:flex;align-items:center;justify-content:center;}.arrival-later{background:#eae8d8;color:#66755a;}.arrival-shop{background:#355c43;color:#fff8e3;}
</style>
