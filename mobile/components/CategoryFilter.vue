<template>
 <view class="category-filter" :style="{ marginTop: topSpace + 'px', marginBottom: bottomSpace + 'px' }">
  <scroll-view class="filter-scroll" scroll-x :show-scrollbar="false" :scroll-into-view="anchor" scroll-with-animation>
   <view class="filter-track"><button v-for="item in items" :id="prefix + item.id" :key="item.id" class="filter-chip" :class="{ 'filter-selected': selected === item.id }" :aria-pressed="selected === item.id" @click="choose(item.id)">{{ item.label }}</button></view>
  </scroll-view>
  <button v-if="items.length > 3" class="filter-more" :aria-label="moreLabel" :aria-expanded="open" :aria-controls="prefix + 'menu'" @click="$emit('toggle')">⋮</button>
  <view v-if="open" class="filter-backdrop" @click="$emit('close')"></view>
  <view v-if="open" :id="prefix + 'menu'" class="filter-menu">
   <view class="filter-heading"><text>{{ title }}</text><button class="filter-close" :aria-label="closeLabel" @click="$emit('close')">×</button></view>
   <scroll-view class="filter-menu-scroll" scroll-y :show-scrollbar="true" @touchmove.stop><view class="filter-options"><button v-for="item in items" :key="item.id" class="filter-option" :class="{ 'filter-selected': selected === item.id }" :aria-pressed="selected === item.id" @click="choose(item.id)">{{ item.label }}</button></view></scroll-view>
  </view>
 </view>
</template>

<script>
export default {
 props: {
  items: { type: Array, default: () => [] }, selected: { type: String, default: 'all' }, open: { type: Boolean, default: false },
  prefix: { type: String, required: true }, anchor: { type: String, default: '' }, title: { type: String, required: true },
  moreLabel: { type: String, required: true }, closeLabel: { type: String, required: true }, topSpace: { type: Number, default: 14 }, bottomSpace: { type: Number, default: 16 }
 },
 emits: ['select', 'toggle', 'close'],
 methods: { choose(id) { if (this.items.some(item => item.id === id)) { this.$emit('select', id); this.$emit('close') } } }
}
</script>

<style scoped>
.category-filter { position:relative; display:flex; align-items:center; height:40px; width:100%; min-width:0; }
.filter-scroll { flex:1; width:0; min-width:0; height:40px; white-space:nowrap; }
.filter-track { display:inline-flex; align-items:center; min-height:40px; white-space:nowrap; }
.filter-chip { flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; margin:0 6px 0 0; padding:0 10px; min-width:44px; height:40px; box-sizing:border-box; border:0; border-radius:22px; font-size:12px; line-height:40px; color:#76816d; background:#eef1e5; white-space:nowrap; }
.filter-chip::after,.filter-more::after,.filter-close::after,.filter-option::after { border:0; }
.filter-more { flex:0 0 40px; width:40px; height:40px; margin:0 0 0 8px; padding:0; border:0; border-radius:50%; background:#eaf0e2; color:#65765b; font-size:26px; line-height:36px; text-align:center; }
.filter-backdrop { position:fixed; top:0; right:0; bottom:0; left:0; z-index:40; }
.filter-menu { position:absolute; top:48px; right:0; z-index:43; width:340px; max-width:calc(100vw - 40px); padding:12px; box-sizing:border-box; border:1px solid #e0e7d9; border-radius:18px; background:#fff; box-shadow:0 10px 30px #23482920; }
.filter-heading { display:flex; align-items:center; justify-content:space-between; padding:0 2px 8px; color:#203b31; font-size:14px; font-weight:600; }
.filter-close { flex:0 0 36px; height:36px; margin:0; padding:0; border-radius:50%; line-height:34px; font-size:22px; color:#76816d; background:#f0f3e9; }
.filter-menu-scroll { max-height:230px; }
.filter-options { display:flex; flex-wrap:wrap; margin:-4px; }
.filter-option { max-width:100%; min-height:40px; margin:4px; padding:8px 12px; border:0; border-radius:20px; background:#eef1e5; color:#65765b; font-size:12px; line-height:20px; text-align:left; overflow-wrap:anywhere; }
.filter-selected { background:#204f3e; color:#fff; }
</style>
