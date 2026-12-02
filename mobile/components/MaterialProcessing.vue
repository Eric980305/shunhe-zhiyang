<template>
 <view v-if="profile" class="material-processing">
  <text class="processing-label">{{ tr('炮制 · 饮片怎样做成', 'Processing · making the medicinal form') }}</text>
  <view class="processing-track" role="list" :aria-label="tr('炮制工序', 'Processing sequence')"><view v-for="(step,index) in profile.stages" :key="index" class="processing-stage" role="listitem"><text class="stage-number">{{ index + 1 }}</text><text>{{ words(step) }}</text><text v-if="index < profile.stages.length - 1" class="stage-arrow" aria-hidden="true">›</text></view></view>
  <text class="processing-copy" user-select>{{ words(profile.detail) }}</text>
  <view class="processing-timing"><text class="processing-label">{{ tr('时长与完成判断', 'Time and completion') }}</text><view v-for="row in displayedTimings" :key="row.index" class="timing-row" :data-timing-kind="row.kind"><text class="timing-stage">{{ words(row.stage) }}</text><text class="timing-duration">{{ words(row.time) }}</text><text class="timing-endpoint" user-select>{{ words(row.endpoint) }}</text><text v-if="timingExpanded" class="timing-conditions" user-select>{{ tr('影响时长：', 'What changes the time: ') + words(row.conditions) }}</text></view><button class="timing-toggle" :aria-expanded="timingExpanded" @click="timingExpanded = !timingExpanded">{{ timingExpanded ? tr('收起各工序说明 ↑', 'Hide stage details ↑') : tr('全部', 'All ') + timingInfo.rows.length + tr('步的时长与影响因素 ›', ' stages: time and conditions ›') }}</button><text class="timing-context">{{ tr('这里是饮片制作时间，与下方浸泡、煎药时间分开。', 'These are production times, separate from the decoction steps below.') }}</text></view>
  <view v-for="variant in profile.variants || []" :key="variant.name.en" class="processing-variant"><text class="processing-label">{{ words(variant.name) }}</text><text class="processing-copy" user-select>{{ words(variant.body) }}</text></view>
  <text v-if="profile.notice" class="processing-notice" user-select>{{ words(profile.notice) }}</text>
  <button class="processing-source" @click="$emit('show-source',profile)">{{ tr('炮制出处：', 'Processing source: ') + words(profile.sources[0].title) + ' ↗' }}</button>
 </view>
</template>

<script>
import { localeState, tr } from '../common/i18n.js'
import { processingTiming } from '../common/clinic-material-processing.js'
export default {
 props: { profile: { type: Object, required: true } },
 emits: ['show-source'],
 data() { return { timingExpanded:false } },
 computed: { locale() { return localeState.current }, timingInfo() { return processingTiming(this.profile) }, displayedTimings() { return this.timingExpanded ? this.timingInfo.rows : this.timingInfo.preview } },
 methods: { tr, words(value) { return this.locale === 'en-US' ? value.en : value.zh } }
}
</script>

<style scoped>
.material-processing { margin: 7px 0 0; padding: 9px; background: #f0f4e9; border-left: 2px solid #8da37c; border-radius: 0 7px 7px 0; color: #4f5848; }
.processing-label { display: block; font-size: 12px; font-weight: 600; line-height: 1.5; color: #536b4d; }
.processing-track { display: flex; flex-wrap: wrap; gap: 5px 3px; margin: 7px 0; }
.processing-stage { display: flex; align-items: center; min-width: 0; gap: 3px; font-size: 11px; line-height: 1.55; }
.stage-number { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 16px; height: 16px; border-radius: 50%; background: #e0e9d5; color: #516c48; font-size: 10px; }
.stage-arrow { color: #aaa18d; padding: 0 2px; }
.processing-copy { display: block; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; -webkit-user-select: text; user-select: text; }
.processing-timing { margin-top: 8px; padding-top: 8px; border-top: 1px solid #d5dfca; }.timing-row { margin-top: 7px; }.timing-stage { display: block; color: #536b4d; font-size: 12px; font-weight: 600; line-height: 1.5; }.timing-duration { display: block; color: #8b6a3e; font-size: 11px; line-height: 1.5; margin: 2px 0; }.timing-endpoint { display: block; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }.timing-conditions, .timing-context { display: block; font-size: 11px; line-height: 1.6; color: #817969; margin-top: 4px; overflow-wrap: anywhere; }.timing-row + .timing-row { padding-top: 7px; border-top: 1px dashed #d8ddce; }.timing-toggle { display: block; width: 100%; min-height: 36px; margin: 4px 0 0; padding: 5px 0; border: 0; background: transparent; text-align: left; color: #204f3e; font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }.timing-toggle::after { border: 0; }.timing-toggle:focus-visible { outline: 2px solid #204f3e; outline-offset: 2px; }
.processing-variant { margin-top: 7px; padding-top: 7px; border-top: 1px solid #d9e0ce; }
.processing-variant .processing-label { margin-bottom: 3px; }
.processing-notice { display: block; margin-top: 7px; font-size: 11px; line-height: 1.6; color: #906d3a; }
.processing-source { display: block; width: 100%; min-height: 36px; margin: 3px 0 0; padding: 5px 0; border: 0; background: transparent; text-align: left; color: #204f3e; font-size: 11px; line-height: 1.55; overflow-wrap: anywhere; }
.processing-source::after { border: 0; }.processing-source:focus-visible { outline: 2px solid #204f3e; outline-offset: 2px; }
</style>
