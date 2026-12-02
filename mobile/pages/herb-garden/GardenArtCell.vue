<template><view class="art-cell" :style="outer" aria-hidden="true"><view v-if="frame && !failed" class="art-clip" :style="clip"><image v-if="imageSource" :src="imageSource" mode="scaleToFill" :style="imageStyle" @error="imageError" /></view><text v-else class="art-fallback">{{ label.slice(0,1) }}</text></view></template>
<script>
export default {
 inject:{gardenArtworkSource:{default:null},gardenArtworkError:{default:null}},
 emits:['error'],props:{frame:Object,width:{type:Number,default:48},height:{type:Number,default:48},label:{type:String,default:''}},
 data(){return{failed:false}},watch:{frame(){this.failed=false},imageSource(){this.failed=false}},
 computed:{imageSource(){return this.frame?(this.gardenArtworkSource?this.gardenArtworkSource(this.frame.src):this.frame.src):''},outer(){return{width:this.width+'px',height:this.height+'px'}},scale(){return this.frame?Math.min(this.width/this.frame.w,this.height/this.frame.h):1},clip(){return{width:this.frame.w*this.scale+'px',height:this.frame.h*this.scale+'px',left:(this.width-this.frame.w*this.scale)/2+'px',top:(this.height-this.frame.h*this.scale)/2+'px'}},imageStyle(){return{width:this.frame.sheetWidth*this.scale+'px',height:this.frame.sheetHeight*this.scale+'px',left:-this.frame.x*this.scale+'px',top:-this.frame.y*this.scale+'px',maxWidth:'none',maxHeight:'none'}}},
 methods:{imageError(){this.failed=true;if(!this.gardenArtworkError?.(this.frame?.src))this.$emit('error')}}
}
</script>
<style scoped>.art-cell{position:relative;flex-shrink:0;overflow:hidden;pointer-events:none;}.art-clip{position:absolute;overflow:hidden;}.art-clip image{position:absolute;display:block;max-width:none;max-height:none;}.art-fallback{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#6c805e;font-size:16px;}</style>
