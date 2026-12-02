<template>
 <view class="lesson-picture" :style="{ width: size + 'px', height: size + 'px' }" role="img" :aria-label="label">
  <image class="lesson-picture-sheet" :src="imageFailed ? fallback : source" :style="{ left: -(cell % 4) * 100 + '%', top: -Math.floor(cell / 4) * 100 + '%' }" mode="scaleToFill" aria-hidden="true" @error="imageFailed = true" />
 </view>
</template>

<script>
 let source = '/static/clinic/processing-symbols.png'
 // #ifndef MP-WEIXIN
 import hdArtwork from '../assets/clinic-processing-hd.jpg'
 source = hdArtwork
 // #endif
 export default {
  props: { cell: { type: Number, required: true }, size: { type: Number, default: 128 }, label: { type: String, required: true } },
  data() { return { source, fallback: '/static/clinic/processing-symbols.png', imageFailed: false } }
 }
</script>

<style scoped>
 .lesson-picture { position: relative; overflow: hidden; flex-shrink: 0; border-radius: 12px; background: #fff8e7; }
 .lesson-picture-sheet { position: absolute; display: block; width: 400%; height: 200%; max-width: none; }
</style>
