<template>
 <view class="yunqi-page wellness-page">
  <text class="yunqi-heading">{{ tr('五运六气', 'Five Movements & Six Qi') }}</text>
  <text class="yunqi-intro">{{ tr('根据已保存的生日自动换算，修改出生信息后会同步更新。', 'Calculated from your saved birth date and updated when it changes.') }}</text>
  <view v-if="!user" class="yunqi-panel"><text>{{ tr('请先到“我的”登录。', 'Sign in from Profile first.') }}</text></view>
  <view v-else-if="busy" class="yunqi-panel" role="status">{{ tr('正在读取运气背景…', 'Loading Yunqi context…') }}</view>
  <view v-else-if="error" class="yunqi-panel"><text class="yunqi-error" role="alert">{{ error }}</text><button class="yunqi-action" @click="load">{{ tr('重新读取', 'Reload') }}</button></view>
  <template v-else-if="birth">
   <view class="yunqi-panel yunqi-dates"><text>{{ tr('公历生日：', 'Gregorian birth date: ') }}{{ birth.solarDate }}</text><text>{{ tr('农历生日：', 'Chinese lunar birth date: ') }}{{ birth.lunarDate }}</text><button class="yunqi-edit" @click="openBirth">{{ tr('修改性别与出生信息 ›', 'Edit gender & birth information ›') }}</button></view>
   <YunqiCard :context="birth.yunqi" />
  </template>
  <view v-else-if="ready" class="yunqi-panel"><text>{{ tr('尚未设置完整生日', 'Birth date is not complete') }}</text><text class="yunqi-intro">{{ tr('填齐年月日后，这里会自动展示您的五运六气。', 'Complete year, month and day to see your Yunqi here.') }}</text><button class="yunqi-action" @click="openBirth">{{ tr('设置性别与出生信息', 'Set gender & birth information') }}</button></view>
 </view>
</template>
<script>
 import YunqiCard from '../../components/YunqiCard.vue'
 import { tr, syncPlatformLanguage } from '../../common/i18n.js'
 import { accountState, birthState, birthInformation, restoreSession } from '../../common/api.js'
 export default {
  components: { YunqiCard },
  data() { return { birth: null, busy: false, ready: false, visible: false, generation: 0, error: '' } },
  computed: {
   user() { return accountState.user },
   scope() { return this.user ? this.user.id + ':' + this.user.saveConsultations : '' },
   birthRevision() { return birthState.revision }
  },
  watch: {
   scope() { this.clear(); if (this.visible && this.user) this.load() },
   birthRevision() { if (this.visible && this.user) this.load() }
  },
  async onShow() {
   syncPlatformLanguage(); this.visible = true
   try { await restoreSession(); if (this.visible && this.user) await this.load() }
   catch { if (this.visible) this.error = tr('请返回“我的”重新登录。', 'Return to Profile and sign in again.') }
  },
  onHide() { this.visible = false; this.clear() }, onUnload() { this.visible = false; this.clear() },
  methods: {
   tr,
   clear() { this.generation++; this.birth = null; this.ready = false; this.busy = false; this.error = '' },
   current(id, generation) { return this.visible && this.user?.id === id && this.generation === generation },
   openBirth() { uni.navigateTo({ url: '/pages/birth/birth' }) },
   async load() {
    if (!this.visible || !this.user) return
    const id = this.user.id, generation = ++this.generation
    this.busy = true; this.birth = null; this.error = ''
    try { const data = await birthInformation(); if (this.current(id, generation)) { this.birth = data.birthProfile; this.ready = true } }
    catch { if (this.current(id, generation)) this.error = tr('暂时无法读取，请检查网络后重试。', 'Unable to load. Check your connection and retry.') }
    finally { if (this.current(id, generation)) this.busy = false }
   }
  }
 }
</script>
<style scoped>
 .yunqi-page { max-width: 760px; min-height: calc(100vh - var(--window-top)); margin: 0 auto; padding: 24px 16px 40px; box-sizing: border-box; color: #203b31; background: #f7f8f3; font-size: 18px; line-height: 1.7; font-family: sans-serif; }
 .yunqi-page text { overflow-wrap: anywhere; }.yunqi-heading { display: block; font-size: 26px; font-weight: 700; line-height: 1.5; }.yunqi-intro { display: block; margin: 16px 0; color: #68786d; }
 .yunqi-panel { margin: 18px 0; padding: 18px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }.yunqi-dates > text { display: block; margin-bottom: 10px; }
 .yunqi-page button { min-height: 48px; margin: 14px 0 0; padding: 10px 14px; font-size: 18px; line-height: 1.6; white-space: normal; border-radius: 14px; }.yunqi-page button::after { border: none; }.yunqi-action { color: #fff; background: #204f3e; }.yunqi-edit { color: #204f3e; background: #edf2e7; }.yunqi-error { color: #a83b35; }
</style>
