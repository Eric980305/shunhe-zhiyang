<template>
 <view class="achievements">
  <text class="achievement-intro">{{ english?'Six paths, three ranks in each. Earn each rank in order and wear one beside your avatar.':'六门雅藏，各有初阶、中阶、高阶。按初、中、高阶依次达成，选一枚佩戴在头像旁。' }}</text>
  <view class="rank-legend"><text class="common">{{ english?'I · Beginner':'初阶 · 蓝' }}</text><text class="rare">{{ english?'II · Accomplished':'中阶 · 紫' }}</text><text class="epic">{{ english?'III · Master':'高阶 · 金' }}</text></view>
  <view class="achievement-tabs"><button v-for="tab in tabs" :key="tab.id" :class="{active:filter===tab.id}" @click="$emit('filter',tab.id)">{{ english?tab.en:tab.zh }}</button></view>
  <text v-if="!available" class="achievement-note">{{ english?'The garden service needs an update. Progress is retained.':'药园服务待更新，已获得的成就与进度会保留。' }}</text>
  <view v-for="family in families" :key="family.kind" class="achievement-family">
   <view class="family-heading"><button v-if="family.kind==='history'" class="history-toggle" :aria-expanded="historyOpen" @click="historyOpen=!historyOpen">{{ english?family.en:family.zh }} {{ historyOpen?'⌃':'⌄' }}</button><text v-else>{{ english?family.en:family.zh }}</text><text>{{ family.earned }}/{{ family.total }}</text></view>
   <text class="family-goal">{{ family.next ? (english?'Next: ':'下一目标：')+family.next.conditionLabel : (family.kind==='history'?(english?'Original award retained':'原有佩戴与获得时间均已保留'):(english?'All ranks achieved':'三阶已齐，雅藏圆满')) }}</text>
   <view v-for="badge in family.rows" v-show="family.kind!=='history' || historyOpen" :key="badge.id" class="achievement-row" :class="{selected:badge.selected,next:family.next && badge.id===family.next.id}">
    <GardenBadge :badge="badge" :size="54" :locked="!badge.earned" :english="english" :label="badge.name[english?'en':'zh']" />
    <view class="achievement-copy"><text class="achievement-rank" :class="badge.rarity">{{ rankName(badge) }}</text><text class="achievement-name">{{ badge.name[english?'en':'zh'] }}</text><text>{{ badge.conditionLabel }}</text><text v-if="badge.prerequisiteMissing" class="achievement-progress">{{ english?'Earn the preceding rank first':'需先获得本门类前阶徽章' }}</text><text class="achievement-progress">{{ badge.earned ? (english?'Earned ':'获得于 ')+badge.dateLabel : badge.progress+' / '+badge.threshold }}</text></view>
    <button v-if="badge.earned" class="wear-button" :class="{wearing:badge.selected}" :disabled="blocked || !available" @click="$emit('wear',badge)">{{ badge.selected ? (english?'Remove':'取消佩戴') : (english?'Wear':'佩戴') }}</button>
   </view>
  </view>
  <text class="achievement-note">{{ english?'The learning path covers 39 herbs. Harvest records count your own collections, not stolen items; friend deliveries count for the helper.':'识草以寻百草39味为目标；采收记录只算亲自采收，偷取不计入。帮好友交付计入交付者的成就。' }}</text>
 </view>
</template>
<script>
import GardenBadge from './GardenBadge.vue'
const paths=[['level','园主进阶','Garden mastery'],['learned','本草通识','Herbal knowledge'],['harvest','百草丰收','Harvest collection'],['delivery','药堂交付','Hall deliveries'],['rarity_harvest','珍草雅藏','Rare harvests'],['rarity_delivery','珍笺雅集','Rare orders']]
export default {components:{GardenBadge},emits:['filter','wear'],props:{badges:{type:Array,default:()=>[]},filter:{type:String,default:'all'},count:Number,english:Boolean,available:{type:Boolean,default:true},blocked:Boolean},
 data(){return{historyOpen:false,tabs:[{id:'all',zh:'全部徽章',en:'All'},{id:'earned',zh:'已获得',en:'Earned'},{id:'next',zh:'待获得',en:'Goals'}]}},
 computed:{families(){return paths.map(([kind,zh,en])=>{const all=this.badges.filter(b=>b.kind===kind && !b.historical);const rows=all.filter(b=>this.filter==='all' || (this.filter==='earned'?b.earned:!b.earned));return{kind,zh,en,rows,total:3,earned:all.filter(b=>b.earned).length,next:all.find(b=>!b.earned)}}).filter(f=>f.rows.length).concat(this.filter!=='next' && this.badges.filter(b=>b.historical).length?[{kind:'history',zh:'旧版雅藏',en:'Retained collection',rows:this.badges.filter(b=>b.historical),total:this.badges.filter(b=>b.historical).length,earned:this.badges.filter(b=>b.historical).length,next:null}]:[])}},
 methods:{rankName(b){return this.english?({common:'I · Beginner',rare:'II · Accomplished',epic:'III · Master'})[b.rarity]:({common:'初阶',rare:'中阶',epic:'高阶'})[b.rarity]}}
}
</script>
<style scoped>
.achievements{color:#50604f;font-size:14px;line-height:1.6;}.achievement-intro,.achievement-note{display:block;margin:6px 0 14px;}.rank-legend{display:flex;gap:14px;padding:4px 0 13px;font-size:12px;}.common{color:#3774a3;}.rare{color:#81539b;}.epic{color:#a27a2f;}.achievement-tabs{display:flex;gap:8px;margin-bottom:14px;}.achievement-tabs button{flex:1;min-height:44px;background:#ebe8da;color:#6a725b;border-radius:8px;font-size:14px;}.achievement-tabs .active{background:#315646;color:#fff8e6;}.achievement-family{border:1px solid #d2cbb5;border-radius:12px;margin:14px 0;background:#faf8ee;overflow:hidden;}.family-heading{display:flex;justify-content:space-between;padding:12px 12px 3px;color:#2d4d3c;font-size:17px;font-weight:700;}.family-heading>text:last-child{font-size:13px;color:#8b8067;}.family-goal{display:block;margin:3px 12px 10px;color:#7f764e;font-size:12px;}.achievement-row{display:flex;align-items:center;gap:9px;padding:12px 9px;border-top:1px solid #e1dccb;}.achievement-row.next{background:#f0f3e9;}.achievement-row.selected{box-shadow:inset 3px 0 #3d6b53;}.achievement-copy{flex:1;min-width:0;}.achievement-copy>text{display:block;font-size:12px;line-height:1.6;}.achievement-copy>.achievement-name{font-size:15px;font-weight:700;color:#365542;}.achievement-rank{letter-spacing:1px;}.achievement-progress{color:#96907e;}.wear-button{flex-shrink:0;padding:4px 6px;min-width:50px;min-height:44px;border:1px solid #a5b39d;border-radius:8px;background:#385e4a;color:#f8f4df;font-size:12px;}.wear-button.wearing{background:transparent;color:#4b6d50;min-width:64px;}.achievement-note{font-size:12px;color:#8a8876;}
</style>

<style scoped>.history-toggle{font:inherit;font-weight:700;color:inherit;background:transparent;border:0;text-align:left;padding:0;min-height:38px;line-height:1.5;}.history-toggle::after{border:0;}</style>
