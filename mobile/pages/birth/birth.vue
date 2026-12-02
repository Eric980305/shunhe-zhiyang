<template>
 <view class="birth-page wellness-page">
  <text class="birth-heading">{{ tr('性别与出生信息', 'Gender & birth information') }}</text>
  <text class="birth-intro">{{ tr('性别可先单独设置；生日填齐自动保存，用于五运六气与小馆人物，无需出生时辰。', 'Set gender on its own, or add a birth date for Yunqi and your hall character. Changes save automatically; no birth time is needed.') }}</text>
  <view v-if="!user" class="birth-card"><text>{{ tr('请先到“我的”登录。', 'Sign in from Profile first.') }}</text></view>
  <template v-else>
   <view class="birth-card">
    <view class="birth-choice-row"><view class="gender-heading"><text class="birth-label">{{ tr('性别', 'Gender') }}</text><text v-if="gender === 'unspecified'" class="gender-unknown">{{ tr('未设置', 'Not set') }}</text></view>
    <view class="calendar-options gender-options"><button v-for="option in genderOptions" :key="option.value" :class="{ selected: gender === option.value }" :aria-pressed="gender === option.value" :disabled="!editable" @click="selectGender(option.value)"><text class="gender-symbol" :class="option.value" aria-hidden="true">{{ option.symbol }}</text>{{ option.label }}</button></view>
    </view>
    <view class="birth-choice-row"><text class="birth-label">{{ tr('历法', 'Calendar') }}</text><view class="calendar-options"><button :class="{ selected: calendar === 'solar' }" :aria-pressed="calendar === 'solar'" :disabled="!editable" @click="selectCalendar('solar')">{{ tr('公历（阳历）', 'Gregorian') }}</button><button :class="{ selected: calendar === 'lunar' }" :aria-pressed="calendar === 'lunar'" :disabled="!editable" @click="selectCalendar('lunar')">{{ tr('农历（阴历）', 'Chinese lunar') }}</button></view></view>
    <view class="birth-fields">
     <view><text>{{ tr('年份', 'Year') }}</text><picker mode="selector" selector-type="picker" :range="years" :value="yearIndex" :disabled="!editable" @change="pick('year', $event)"><button class="birth-select" :class="{ 'birth-placeholder': !year }" :disabled="!editable" :aria-label="tr('选择出生年份', 'Choose birth year')"><text>{{ year || tr('选择', 'Select') }}</text><text aria-hidden="true">⌄</text></button></picker></view>
     <view><text>{{ tr('月份', 'Month') }}</text><picker mode="selector" selector-type="picker" :range="monthLabels" :value="monthIndex" :disabled="!editable" @change="pick('month', $event)"><button class="birth-select" :class="{ 'birth-placeholder': !month }" :disabled="!editable" :aria-label="tr('选择出生月份', 'Choose birth month')"><text>{{ month ? (calendar === 'lunar' && leap ? '闰' : '') + monthLabels[Number(month) - 1] : tr('选择', 'Select') }}</text><text aria-hidden="true">⌄</text></button></picker></view>
     <view><text>{{ tr('日期', 'Day') }}</text><picker mode="selector" selector-type="picker" :range="dayLabels" :value="dayIndex" :disabled="!editable" @change="pick('day', $event)"><button class="birth-select" :class="{ 'birth-placeholder': !day }" :disabled="!editable" :aria-label="tr('选择出生日期', 'Choose birth day')"><text>{{ day ? dayLabels[Number(day) - 1] : tr('选择', 'Select') }}</text><text aria-hidden="true">⌄</text></button></picker></view>
    </view>
    <view v-if="calendar === 'lunar'" class="leap-row"><text>{{ tr('这个月是闰月', 'This is a leap month') }}</text><switch :checked="leap" :disabled="!editable" :aria-label="tr('农历闰月', 'Lunar leap month')" @change="selectLeap($event)" /></view>
    <text class="birth-help calendar-help">{{ calendar === 'lunar' ? tr('按农历年填写；仅闰月勾选，不确定时先核对。', 'Use the lunar year. Select leap month only when confirmed.') : tr('支持 1901 年至今天，按北京时间换算。', '1901 to today, using Chinese calendar dates (UTC+8).') }}</text>
    <text class="birth-save-state" role="status">{{ error ? tr('信息尚未同步，请重试。', 'Information is not synced. Please retry.') : !ready ? tr('正在读取…', 'Loading…') : busy ? tr('正在同步…', 'Syncing…') : notice || tr('年月日填齐后自动保存。', 'Complete year, month and day to save automatically.') }}</text>
   </view>
   <view v-if="saved" class="birth-card birth-result"><view class="saved-heading"><text class="birth-label">{{ tr('已保存的生日', 'Saved birth date') }}</text><button class="saved-yunqi" @click="openYunqi">{{ tr('五运六气 ›', 'View Yunqi ›') }}</button></view><text>{{ tr('公历：', 'Gregorian: ') }}{{ saved.solarDate }}</text><text>{{ tr('农历：', 'Chinese lunar: ') }}{{ saved.lunarDate }}</text></view>
   <button v-if="hasSavedInformation" class="birth-delete" :disabled="busy" @click="remove">{{ tr('删除性别与出生信息', 'Delete gender & birth information') }}</button>
   <text v-if="!user.saveConsultations" class="birth-help">{{ tr('当前账号已停用信息保存，暂不能保存出生信息。', 'Saving is disabled for this account.') }}</text>
  </template>
  <text v-if="error" class="birth-error" role="alert">{{ error }}</text><button v-if="error && user" class="birth-secondary" :disabled="busy" @click="ready ? autoSave(retryGenderOnly) : load()">{{ ready ? tr('重试同步', 'Retry sync') : tr('重新读取', 'Reload') }}</button>
  <text class="birth-help birth-privacy">{{ tr('客服提供服务时可查看已保存的出生信息与五运六气，可随时修改或删除。与健康画像分开保存；五运六气仅作传统背景，不用于判断疾病。', 'Support can view saved birth information and Yunqi when providing service. Edit or delete anytime. Stored separately from your health profile; Yunqi is traditional context, not a diagnosis.') }}</text>
 </view>
</template>
<script>
 import { tr, syncPlatformLanguage } from '../../common/i18n.js'
 import { accountState, restoreSession, birthInformation } from '../../common/api.js'
 import { birthDraft, birthMonthLabel, birthDayLabel } from '../../common/birth-context.js'
 export default {
  data() { return { calendar: 'solar', year: '', month: '', day: '', leap: false, gender: 'unspecified', savedGender: 'unspecified', busy: false, ready: false, saved: null, visible: false, generation: 0, error: '', notice: '', retryGenderOnly: false } },
  computed: {
   user() { return accountState.user },
   editScope() { return this.user ? this.user.id + ':' + this.user.saveConsultations : '' },
   editable() { return this.ready && !this.busy && !!this.user?.saveConsultations },
   hasSavedInformation() { return !!this.saved || this.savedGender !== 'unspecified' },
   genderOptions() { return [{ value: 'male', symbol: '♂', label: tr('男', 'Male') }, { value: 'female', symbol: '♀', label: tr('女', 'Female') }] },
   payload() { const draft = birthDraft(this.calendar, this.year, this.month, this.day, this.leap); return draft && { ...draft, gender: this.gender } },
   years() { const first = this.calendar === 'lunar' ? 1900 : 1901; const last = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear(); return Array.from({ length: last - first + 1 }, (_, index) => first + index) },
   months() { return Array.from({ length: 12 }, (_, index) => index + 1) },
   days() { const length = this.calendar === 'lunar' ? 30 : new Date(Date.UTC(Number(this.year) || 1978, Number(this.month) || 5, 0)).getUTCDate(); return Array.from({ length }, (_, index) => index + 1) },
   monthLabels() { return this.months.map(month => birthMonthLabel(this.calendar, month)) }, dayLabels() { return this.days.map(day => birthDayLabel(this.calendar, day)) },
   yearIndex() { return Math.max(0, this.years.indexOf(Number(this.year) || 1978)) },
   monthIndex() { return (Number(this.month) || 5) - 1 }, dayIndex() { return Math.min(Number(this.day) || 15, this.days.length) - 1 }
  },
  watch: { editScope() { this.clear(); if (this.visible && this.user) this.load() } },
  async onShow() {
   syncPlatformLanguage(); this.visible = true
   try { await restoreSession(); if (this.visible && this.user) await this.load() }
   catch { if (this.visible) this.error = tr('请返回“我的”重新登录。', 'Return to Profile and sign in again.') }
  },
  onHide() { this.visible = false; this.clear() }, onUnload() { this.visible = false; this.clear() },
  methods: {
   tr,
   openYunqi() { uni.navigateTo({ url: '/pages/yunqi/yunqi' }) },
   selectGender(gender) {
    if (!this.editable || !['male', 'female'].includes(gender) || (gender === this.gender && !this.error)) return
    this.gender = gender; return this.autoSave(true)
   },
   selectCalendar(calendar) {
    if (!this.editable || !['solar', 'lunar'].includes(calendar) || calendar === this.calendar) return
    this.calendar = calendar; this.year = ''; this.month = ''; this.day = ''; this.leap = false; this.error = ''; this.notice = ''
   },
   selectLeap(event) {
    if (!this.editable || this.calendar !== 'lunar' || typeof event.detail.value !== 'boolean' || this.leap === event.detail.value) return
    this.leap = event.detail.value; return this.autoSave()
   },
   pick(field, event) {
    if (!this.editable || !['year', 'month', 'day'].includes(field)) return
    const options = field === 'year' ? this.years : field === 'month' ? this.months : this.days, index = Number(event.detail.value)
    if (!Number.isInteger(index) || index < 0 || index >= options.length || this[field] === String(options[index])) return
    this[field] = String(options[index]); this.clampDay(); return this.autoSave()
   },
   clampDay() { if (Number(this.day) > this.days.length) this.day = String(this.days.length) },
   clear() { this.generation++; this.calendar = 'solar'; this.year = ''; this.month = ''; this.day = ''; this.leap = false; this.gender = 'unspecified'; this.savedGender = 'unspecified'; this.busy = false; this.ready = false; this.saved = null; this.error = ''; this.notice = ''; this.retryGenderOnly = false },
   current(id, generation) { return this.visible && this.user && this.user.id === id && this.generation === generation },
   explain(error) {
    if (error.status === 404 || error.status === 405) return tr('资料同步服务尚未启用，请稍后重试。现有咨询和小馆仍可使用。', 'Information sync is not enabled yet. Existing guidance and the hall remain available.')
    if (error.status === 422) return tr('请核对年月日和闰月。日期须真实存在，且不能晚于今天。', 'Check the date and leap month. It must exist and not be in the future.')
    if (error.status === 403) return tr('当前账号已停用信息保存。', 'Saving is disabled for this account.')
    return tr('同步未完成，请检查网络后重试。', 'Sync did not complete. Check your connection and retry.')
   },
   async load() {
    if (!this.user || !this.visible || this.busy) return
    const id = this.user.id, generation = this.generation
    this.busy = true; this.error = ''
    try {
     const data = await birthInformation()
     if (!this.current(id, generation)) return
     this.saved = data.birthProfile; this.savedGender = data.gender || this.saved?.input.gender || 'unspecified'; this.gender = this.savedGender; this.ready = true
     this.notice = this.hasSavedInformation ? tr('已保存，修改后自动同步。', 'Saved. Changes sync automatically.') : ''
     if (this.saved) { const input = this.saved.input; this.calendar = input.calendar; this.year = String(input.year); this.month = String(input.month); this.day = String(input.day); this.leap = input.isLeapMonth }
    } catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
    finally { if (this.current(id, generation)) this.busy = false }
   },
   async autoSave(genderOnly = false) {
    if (!this.user || !this.visible || !this.ready || this.busy || !this.user.saveConsultations) return
    this.error = ''; this.notice = ''; this.retryGenderOnly = genderOnly
    const payload = genderOnly ? (['male', 'female'].includes(this.gender) ? { gender: this.gender } : null) : this.payload
    if (!payload) return
    const id = this.user.id, generation = this.generation
    this.busy = true
    try {
     const data = await birthInformation(genderOnly ? 'PATCH' : 'PUT', payload)
     if (this.current(id, generation)) { this.saved = data.birthProfile; this.savedGender = data.gender || this.saved?.input.gender || 'unspecified'; this.notice = tr('已自动保存，相关信息已同步。', 'Saved automatically. Related information is updated.') }
    } catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
    finally { if (this.current(id, generation)) this.busy = false }
   },
   async remove() {
    if (!this.user || !this.visible || this.busy || !this.hasSavedInformation) return
    const id = this.user.id, generation = this.generation
    this.busy = true; this.error = ''; this.notice = ''
    try {
     const answer = await new Promise(resolve => uni.showModal({ title: tr('删除性别与出生信息', 'Delete gender & birth information'), content: tr('后续咨询不再附带这份出生背景，小馆恢复通用人物。健康画像单独保留。', 'Future guidance will no longer include this birth context. The hall returns to its neutral character. The health profile is kept separately.'), confirmText: tr('删除', 'Delete'), cancelText: tr('取消', 'Cancel'), success: resolve, fail: () => resolve({ confirm: false }) }))
     if (!answer.confirm || !this.current(id, generation)) return
     await birthInformation('DELETE')
     if (this.current(id, generation)) { this.clear(); this.ready = true; this.notice = tr('性别与出生信息已删除。', 'Gender and birth information deleted.') }
    } catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
    finally { if (this.current(id, generation)) this.busy = false }
   }
  }
 }
</script>
<style scoped>
 .birth-page { max-width: 680px; min-height: calc(100vh - var(--window-top, 0px)); margin: 0 auto; padding: 12px 16px 20px; box-sizing: border-box; color: #203b31; background: #f7f8f3; font-size: 14px; line-height: 1.6; font-family: sans-serif; }
 .birth-page view, .birth-page button { box-sizing: border-box; }
 .birth-page text { overflow-wrap: anywhere; }
 .birth-heading { display: block; font-size: 22px; font-weight: 700; line-height: 1.4; }
 .birth-intro, .birth-help { display: block; font-size: 12px; line-height: 1.6; color: #68786d; }
 .birth-intro { margin: 8px 0 12px; }
 .birth-help { margin: 8px 0; }
 .birth-card { margin-top: 10px; padding: 12px; border: 1px solid #e1e7de; border-radius: 16px; background: #fff; }
 .birth-label { display: block; margin: 0; font-size: 13px; font-weight: 600; }
 .birth-page button { min-height: 40px; margin: 0; padding: 8px; font-size: 13px; line-height: 1.5; white-space: normal; border-radius: 12px; color: #203b31; }
 .birth-page button::after { border: none; }
 .birth-choice-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
 .birth-choice-row > .birth-label, .gender-heading { flex: 0 0 44px; }
 .calendar-options { display: flex; flex: 1; min-width: 0; gap: 8px; }
 .calendar-options button { flex: 1; min-width: 0; padding: 7px 4px; border: 1px solid #e1e7de; background: #fff; }
 .calendar-options .selected { background: #edf2e7; border: 2px solid #204f3e; color: #204f3e; font-weight: 600; }
 .gender-heading { display: flex; flex-direction: column; }
 .gender-unknown { color: #738076; font-size: 10px; }
 .gender-options button { display: flex; align-items: center; justify-content: center; gap: 6px; }
 .gender-symbol { font-family: sans-serif; font-size: 20px; line-height: 1; font-weight: 600; }
 .gender-symbol.male { color: #1674bc; }.gender-symbol.female { color: #c7354e; }
 .birth-fields { display: grid; grid-template-columns: 1.12fr 1fr 1fr; gap: 8px; margin-top: 12px; }
 .birth-fields > view { min-width: 0; }
 .birth-fields > view > text { display: block; margin-bottom: 4px; font-size: 12px; }
 .birth-page .birth-select { display: flex; align-items: center; justify-content: space-between; gap: 3px; width: 100%; min-height: 42px; padding: 8px; border: 1px solid #e1e7de; border-radius: 12px; background: #fff; text-align: left; }
 .birth-select text:last-child { flex-shrink: 0; }
 .birth-page .birth-placeholder { color: #68786d; }
 .leap-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; min-height: 36px; font-size: 12px; }
 .leap-row text { flex: 1; }.leap-row switch { flex-shrink: 0; transform: scale(.8); transform-origin: right center; }
 .calendar-help { font-size: 11px; margin: 8px 0 4px; }
 .birth-save-state { display: block; margin-top: 4px; color: #204f3e; font-size: 12px; }
 .birth-secondary { width: 100%; border: 1px solid #e1e7de; background: #fff; }
 .birth-result { display: flex; flex-direction: column; gap: 3px; font-size: 13px; }
 .saved-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
 .saved-heading .birth-label { flex: 1; min-width: 0; }
 .birth-page .saved-yunqi { flex-shrink: 0; min-height: 36px; padding: 4px 0 4px 6px; color: #204f3e; background: transparent; font-size: 12px; }
 .birth-page .birth-delete { width: 100%; min-height: 40px; margin-top: 10px !important; color: #b42318; border: 1px solid #f3c7c2; background: #fff1f0; }
 .birth-privacy { margin: 12px 0 0; font-size: 11px; line-height: 1.7; }
 .birth-error { display: block; margin: 10px 0; color: #a83b35; font-size: 12px; }
 @media (max-width: 350px) { .birth-page { padding: 10px 12px 16px; }.birth-card { padding: 10px; }.birth-choice-row { gap: 8px; }.birth-choice-row > .birth-label, .gender-heading { flex-basis: 42px; }.calendar-options { gap: 6px; }.calendar-options button { font-size: 12px; }.birth-page .birth-select { padding: 7px 5px; font-size: 12px; } }
</style>
