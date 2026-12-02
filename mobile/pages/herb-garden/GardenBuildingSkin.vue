<template><view class="building-skin-frame" :class="{preview}" :style="{width:width+'px',height:height+'px'}" aria-hidden="true"><GardenArtCell :frame="frame" :width="width" :height="height" :label="english?(kind==='pharmacy'?'Workshop':'Hall'):(kind==='pharmacy'?'药坊':'药堂')" /></view></template>
<script>
import GardenArtCell from './GardenArtCell.vue'
import {atlasFrame} from './product-art.js'
export default {components:{GardenArtCell},props:{kind:{type:String,required:true},level:{type:Number,default:1},width:{type:Number,required:true},height:{type:Number,required:true},preview:Boolean,english:Boolean},computed:{tier(){return this.level>=21?3:this.level>=11?2:this.level>=6?1:0},frame(){return atlasFrame(this.english?'buildingsEn':'buildings',this.tier*2+(this.kind==='pharmacy'?0:1))}}}
</script>
<style scoped>.building-skin-frame{position:absolute;overflow:hidden;pointer-events:none;z-index:8;}.building-skin-frame.preview{position:relative;z-index:0;}</style>
