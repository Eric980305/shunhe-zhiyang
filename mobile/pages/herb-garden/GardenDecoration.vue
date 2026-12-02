<template><view :class="{'garden-en':isGardenEnglish}" class="decoration-art" :style="{ width:size+'px',height:size+'px',transform:rotation % 2 ? 'scaleX(-1)' : 'none' }"><GardenPharmacyArt :src="rotation >= 2 && back ? back : src" :index="item.sprite" :width="size" :height="size" :columns="4" :rows="3" @error="$emit('error',rotation >= 2 && back ? 'decorationsBack' : 'decorationsFront')" /></view></template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenPharmacyArt from './GardenPharmacyArt.vue'
export default {
 mixins:[gardenCopyMixin], components:{GardenPharmacyArt},emits:['error'],props:{item:{type:Object,required:true},src:{type:String,default:''},back:{type:String,default:''},rotation:{type:Number,default:0},size:{type:Number,default:80}} }
</script>
<style scoped>.decoration-art {pointer-events:none;flex-shrink:0;}</style>
