<template><text class="garden-rarity" :class="value">{{ label }}</text></template>
<script>
import { rarityName } from './growth.js'
export default { props:{value:{type:String,default:'common'},english:{type:Boolean,default:false}},computed:{label(){return rarityName(this.value,this.english)}} }
</script>
<style scoped>
.garden-rarity{display:inline-flex;align-items:center;justify-content:center;padding:1px 7px;min-height:20px;border:1px solid #9abbd8;border-radius:7px;background:#e7f1fd;color:#346caa;font-size:11px;line-height:1.5;white-space:nowrap;}.garden-rarity.rare{border-color:#baa1d8;background:#f1e9fb;color:#7b47ad;}.garden-rarity.epic{border-color:#d7b34f;background:#fff3cb;color:#946400;}
</style>
