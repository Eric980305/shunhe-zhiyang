<template><view :class="{'garden-en':isGardenEnglish}" class="pharmacy-art" :style="frameStyle"><image v-if="src" :src="src" :style="imageStyle" mode="scaleToFill" @error="$emit('error')" /></view></template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
export default {
 mixins:[gardenCopyMixin],
 emits: ['error'],
 props: { src: { type: String, default: '' }, index: { type: Number, default: 0 }, width: { type: Number, required: true }, height: { type: Number, required: true }, columns: { type: Number, default: 4 }, rows: { type: Number, default: 4 }, trimY: { type: Number, default: 0 }, trimX: { type: Number, default: 0 }, trimTop: { type: Number, default: -1 }, trimBottom: { type: Number, default: -1 } },
 computed: {
  frameStyle() { return { width: this.width + 'px', height: this.height + 'px' } },
  imageStyle() { const top = this.trimTop < 0 ? this.trimY : this.trimTop, bottom = this.trimBottom < 0 ? this.trimY : this.trimBottom, unitHeight = this.height / (1 - top - bottom), unitWidth = this.width / (1 - 2 * this.trimX); return { width: unitWidth * this.columns + 'px', height: unitHeight * this.rows + 'px', left: -(this.index % this.columns + this.trimX) * unitWidth + 'px', top: -(Math.floor(this.index / this.columns) + top) * unitHeight + 'px' } }
 }
}
</script>
<style scoped>.pharmacy-art { position: relative; flex-shrink: 0; overflow: hidden; pointer-events: none; }.pharmacy-art image { position: absolute; display: block; max-width: none; }</style>
