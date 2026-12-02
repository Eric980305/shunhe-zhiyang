<template><view class="garden-badge" :class="[badge?badge.rarity:'common',{locked}]" :style="{width:size+'px',height:size+'px'}" role="img" :aria-label="label"><GardenArtCell v-if="frame" :frame="frame" :width="size" :height="size" :label="label" /><text v-else class="badge-fallback">{{ english?'G':'园' }}</text></view></template>
<script>
import GardenArtCell from './GardenArtCell.vue'
import {atlasFrame} from './product-art.js'
export default {components:{GardenArtCell},props:{badge:{type:Object,default:null},size:{type:Number,default:44},label:{type:String,default:'成就徽章'},locked:Boolean,english:Boolean},computed:{frame(){const col={level:0,learned:1,harvest:2,delivery:3,herb:4,order:5,rarity_harvest:4,rarity_delivery:5}[this.badge?.kind] ?? 0;return atlasFrame('badges',({common:0,rare:1,epic:2}[this.badge?.rarity] || 0)*6+col)}}}
</script>
<style scoped>.garden-badge{position:relative;flex-shrink:0;display:flex;align-items:center;justify-content:center;}.garden-badge.locked{opacity:.48;}.badge-fallback{color:#56745e;border:1px solid #b6bd9f;border-radius:50%;background:#e3ebdf;padding:5px;}</style>
