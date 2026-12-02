<template><view :class="{'garden-en':isGardenEnglish}" class="garden-tier-art" role="img" :aria-label="g(tier.name + '药园')" :style="{ width: width + 'px', height: height + 'px' }"><GardenPharmacyArt :key="revision" :src="src" :index="tier.index" :width="width" :height="height" :columns="2" :rows="2" @error="$emit('error')" /></view></template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenPharmacyArt from './GardenPharmacyArt.vue'
import { gardenTier } from './progression.js'
export default {
 mixins:[gardenCopyMixin],
 components: { GardenPharmacyArt }, emits: ['error'],
 props: { src: { type: String, default: '' }, level: { type: Number, default: 1 }, width: { type: Number, default: 168 }, height: { type: Number, default: 112 }, revision: { type: Number, default: 0 } },
 computed: { tier() { return gardenTier(this.level) } }
}
</script>
<style scoped>.garden-tier-art { flex-shrink: 0; overflow: hidden; pointer-events: none; }</style>
