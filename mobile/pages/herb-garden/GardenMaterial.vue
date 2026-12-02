<template><view :class="{'garden-en':isGardenEnglish}" class="garden-material" :style="{ width: size + 'px', height: size + 'px' }" role="img" :aria-label="g(name)"><GardenPharmacyArt v-if="src && index >= 0" :src="src" :index="index" :columns="2" :rows="2" :width="size" :height="size" @error="$emit('error')" /></view></template>
<script>
import { gardenCopyMixin } from './garden-i18n.js'
import GardenPharmacyArt from './GardenPharmacyArt.vue'
import { materialFor } from './pharmacy-building.js'
export default {
 mixins:[gardenCopyMixin],
 components: { GardenPharmacyArt }, emits: ['error'],
 props: { src: { type: String, default: '' }, item: { type: String, required: true }, size: { type: Number, default: 52 } },
 computed: { index() { return ['timber', 'stone', 'brick', 'iron'].indexOf(this.item) }, name() { return materialFor(this.item)?.name || '建材' } }
}
</script>
<style scoped>.garden-material { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; pointer-events: none; }</style>
