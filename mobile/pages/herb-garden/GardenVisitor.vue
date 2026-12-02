<template><view :class="{'garden-en':isGardenEnglish}" class="visitor-portrait" :style="{ width: size + 'px', height: size + 'px' }" role="img" :aria-label="g(label)"><GardenPharmacyArt :key="src + ':' + revision" :src="src" :index="index" :width="size" :height="size" :columns="3" :rows="3" @error="$emit('error')" /></view></template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenPharmacyArt from './GardenPharmacyArt.vue'
export default {
 mixins:[gardenCopyMixin],
 components: { GardenPharmacyArt }, emits: ['error'],
 props: { src: { type: String, default: '' }, index: { type: Number, default: 0 }, size: { type: Number, default: 60 }, revision: { type: Number, default: 0 }, label: { type: String, default: '药堂访客' } }
}
</script>
<style scoped>.visitor-portrait { flex-shrink: 0; overflow: hidden; border-radius: 50%; border: 1px solid #cbb480; background: #f3e5bc; box-shadow: 0 2px 5px #8a62351a; }</style>
