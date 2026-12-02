<template><text class="garden-action-icon" :style="{ fontFamily:'garden-uniicons',fontSize:size+'px',width:size+'px',height:size+'px' }" aria-hidden="true">{{ glyph }}</text></template>
<script>
// DCloud uni-icons2.0.9 glyphs, from the installed HBuilderX uni-ui sample.
// Icons are language-neutral. A parent's scoped English .garden-en rule also
// matches child roots in App/H5; keep text localization off this root and pin
// the icon font inline so ordinary page typography cannot replace its PUA font.
const icons = { close:'\ue66c', check:'\ue65c', recall:'\ue68d', rotate:'\ue6bf', eye:'\ue651', hide:'\ue6b3', edit:'\ue67f', gift:'\ue6a4', flower:'\ue641', back:'\ue6b9', forward:'\ue6ba' }
export default {
 props:{ type:{type:String,default:'edit'},size:{type:Number,default:24} },computed:{glyph(){return icons[this.type] || icons.edit}} }
</script>
<style scoped>
@font-face { font-family:garden-uniicons;src:url('./assets/uniicons.ttf'); }
.garden-action-icon { font-family:garden-uniicons;line-height:1;display:flex;align-items:center;justify-content:center;flex-shrink:0;pointer-events:none;font-weight:normal; }
</style>
