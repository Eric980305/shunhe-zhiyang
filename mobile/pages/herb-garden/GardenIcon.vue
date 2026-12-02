<template>
 <view :class="{'garden-en':isGardenEnglish}" class="garden-icon" :style="frameStyle" role="img" :aria-label="g(label)">
  <image v-if="src" :key="revision" :src="src" mode="scaleToFill" :style="imageStyle" @load="failed = false" @error="imageError" />
  <text v-if="failed || !src" class="icon-fallback">{{ g(label.slice(0, 1)) }}</text>
 </view>
</template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
export default {
 mixins:[gardenCopyMixin],
 emits: ['error'],
 props: { src: { type: String, default: '' }, revision: { type: Number, default: 0 }, index: { type: Number, default: 0 }, size: { type: Number, default: 40 }, label: { type: String, default: '' } },
 data() { return { failed: false } },
 computed: {
  frameStyle() { return { position: 'relative', overflow: 'hidden', width: this.size + 'px', height: this.size + 'px', flexShrink: 0 } },
  imageStyle() { return { position: 'absolute', display: 'block', width: this.size * 2 + 'px', height: this.size * 2 + 'px', left: -(this.index % 2) * this.size + 'px', top: -Math.floor(this.index / 2) * this.size + 'px', maxWidth: 'none' } }
 },
 methods: { imageError() { this.failed = true; this.$emit('error', { asset: 'icons.png', label: this.label }) } }
}
</script>
<style scoped>
.garden-icon { pointer-events: none; }.icon-fallback { display: flex; align-items: center; justify-content: center; height: 100%; color: #7d6039; font-size: 20px; }
</style>
