<template>
 <view :class="{'garden-en':isGardenEnglish}" class="garden-sprite" :style="frameStyle" role="img" :aria-label="g(label)">
  <GardenArtCell v-if="artFrame" :frame="artFrame" :width="size" :height="size" :label="g(label)" @error="optionalFailed=true" />
  <view v-else-if="imageSource" class="legacy-cell" :style="frameStyle"><image :key="revision+':'+index" :src="imageSource" mode="scaleToFill" :style="imageStyle" @load="failed=false" @error="imageError" /></view>
  <text v-else class="sprite-fallback">{{ g(resolvedLabel ? resolvedLabel.slice(0,1) : '草') }}</text>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import { HERB_CATALOG } from './herb-catalog.js'
import { supplySeedlingFrame } from './seedling-art.js'
import { herbFrame } from './sprite-art.js'
import { productFrame } from './product-art.js'
import GardenArtCell from './GardenArtCell.vue'
export default {
 mixins:[gardenCopyMixin],components:{GardenArtCell},emits:['error'],
 props:{src:{type:String,default:''},revision:{type:Number,default:0},stage:{type:String,default:'material'},legacy:Boolean,index:{type:Number,default:0},size:{type:Number,default:56},label:{type:String,default:''}},
 data(){return{failed:false,optionalFailed:false}},watch:{index(){this.failed=false;this.optionalFailed=false},revision(){this.failed=false;this.optionalFailed=false},stage(){this.optionalFailed=false}},
 computed:{frameStyle(){return{position:'relative',overflow:'hidden',width:this.size+'px',height:this.size+'px',flexShrink:0}},artFrame(){return this.legacy || this.optionalFailed?null:supplySeedlingFrame(this.index,this.stage) || herbFrame(this.index,this.stage) || productFrame(this.index)},imageSource(){return !this.failed && this.index<100?this.src:''},resolvedLabel(){return this.label || HERB_CATALOG.find(i=>i.sprite===this.index)?.name || ''},imageStyle(){return{position:'absolute',display:'block',width:this.size*4+'px',height:this.size*4+'px',left:-(this.index%4)*this.size+'px',top:-Math.floor(this.index/4)*this.size+'px',maxWidth:'none',maxHeight:'none'}}},
 methods:{imageError(){this.failed=true;this.$emit('error',{asset:'sprites.png',label:this.resolvedLabel})}}
}
</script>
<style scoped>.garden-sprite{pointer-events:none;}.legacy-cell{overflow:hidden;}.sprite-fallback{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#526339;font-size:17px;}
</style>
