<template><view class="botanical-art" :style="{ width: size + 'px', height: size + 'px' }" aria-hidden="true"><image src="/static/clinic/herbs-atlas.jpg" mode="scaleToFill" :style="imageStyle" /></view></template>
<script>
// Reuse a real authored specimen from the existing 6-column herb atlas.
export default { props: { specimen: { type: Number, default: 7 }, size: { type: Number, default: 120 } }, computed: { imageStyle() { return { width: (this.size * 6) + 'px', height: (this.size * 7) + 'px', left: -(this.specimen % 6) * this.size + 'px', top: -Math.floor(this.specimen / 6) * this.size + 'px' } } } }
</script>
<style scoped>
.botanical-art { display:block; position:relative; overflow:hidden; flex-shrink:0; border-radius:24px; }
.botanical-art image { position:absolute; max-width:none; }
</style>
