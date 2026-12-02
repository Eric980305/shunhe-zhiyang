<template><view v-if="type === 'video'" class="app-icon video-icon" :style="{ fontSize: size + 'px', width: size + 'px', height: size + 'px' }" aria-hidden="true"><view class="video-icon-frame"><view class="video-icon-play"></view></view></view><view v-else-if="type === 'forward'" class="app-icon forward-icon" :style="{ fontSize: size + 'px', width: size + 'px', height: size + 'px' }" aria-hidden="true"><view class="forward-chevron"></view></view><text v-else class="app-icon" :style="{ fontFamily: 'wellness-icons', fontSize: size + 'px', width: size + 'px', height: size + 'px' }" aria-hidden="true">{{ glyph }}</text></template>
<script>
// DCloud uni-icons 2.0.9. Pin the font on the text node for Android English mode.
const icons = { library:'\ue667', person:'\ue699', chat:'\ue65d', home:'\ue662', shop:'\ue62f', search:'\ue654', settings:'\ue653', help:'\ue679', notification:'\ue6a6', heart:'\ue639', calendar:'\ue6a0', contact:'\ue693', medal:'\ue6a2', staff:'\ue6a7', play:'\ue68c', headphones:'\ue630', more:'\ue64e', close:'\ue66c', forward:'\ue6ba', edit:'\ue67f', gift:'\ue6a4' }
export default { props: { type: { type: String, default: 'heart' }, size: { type: Number, default: 22 } }, computed: { glyph() { return icons[this.type] || icons.heart } } }
</script>
<style scoped>
@font-face { font-family:wellness-icons; src:url('../assets/ui/uniicons.ttf'); }
.app-icon { display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; line-height:1; font-weight:normal; pointer-events:none; }
.video-icon-frame { display:flex; align-items:center; justify-content:center; width:.86em; height:.64em; border:.065em solid currentColor; border-radius:.13em; box-sizing:border-box; }
.video-icon-play { width:0; height:0; margin-left:.05em; border-top:.14em solid transparent; border-bottom:.14em solid transparent; border-left:.21em solid currentColor; }
/* Explicit geometry avoids the font glyph's baseline and side-bearing offsets. */
.forward-chevron { width:.45em; height:.45em; box-sizing:border-box; border-top:.11em solid currentColor; border-right:.11em solid currentColor; transform:translateX(-.12em) rotate(45deg); }
</style>
