<template>
 <view class="series-poster" :class="['poster-' + artwork.tone, { 'poster-two-lines': artwork.lines.length > 1, 'poster-long-title': longestLine > 4, 'poster-english': english, 'poster-botanical': botanical }]" aria-hidden="true">
  <view class="poster-moon"></view>
  <view class="poster-ridge poster-ridge-far"></view><view class="poster-ridge poster-ridge-near"></view><view class="poster-mist"></view>
  <view v-if="botanical" class="poster-sprig"><view class="poster-stem poster-stem-one"></view><view class="poster-stem poster-stem-two"></view><view class="poster-stem poster-stem-three"></view></view>
  <view class="poster-frame"></view>
  <text class="poster-byline">{{ byline }}</text>
  <view class="poster-seal"><text v-for="(character, index) in sealCharacters" :key="index">{{ character }}</text></view>
  <view class="poster-copy">
   <text v-if="english" class="poster-title">{{ course.titleEn || course.title }}</text>
   <view v-else class="poster-title"><text v-for="(line, index) in artwork.lines" :key="index" class="poster-title-line">{{ line }}</text></view>
   <text v-if="!english && artwork.lines.length === 1 && artwork.edition" class="poster-edition">{{ artwork.edition }}</text>
  </view>
 </view>
</template>

<script>
import { coursePoster } from '../common/learning-course-posters.js'

export default {
 props: { course: { type: Object, required: true }, category: { type: String, default: '' }, locale: { type: String, default: 'zh-CN' } },
 computed: {
  artwork() { return coursePoster(this.course) },
  longestLine() { return Math.max(...this.artwork.lines.map(line => line.length)) },
  sealCharacters() { return Array.from(this.artwork.seal) },
  english() { return this.locale === 'en-US' },
  byline() {
   if (!this.english && this.artwork.lines.length > 1) return this.course.teacher ? this.course.teacher + ' · ' + this.artwork.edition : this.artwork.edition || this.category
   return this.course.teacher || this.category
  },
  botanical() { return ['daily', 'diet', 'practice'].includes(this.course.category) || this.course.id === 'bencao-ni' }
 }
}
</script>

<style scoped>
/* Native views and text keep every series cover available offline on all three clients. */
.series-poster { position: relative; width: 100%; height: 100%; overflow: hidden; color: #74503b; background: linear-gradient(125deg, #faf5e9 12%, #eee3d0 100%); text-align: left; }
.poster-indigo { color: #284c64; background: linear-gradient(125deg, #f6f4e9 12%, #dae7e8 100%); }
.poster-jade { color: #326056; background: linear-gradient(125deg, #f5f5e8 12%, #dce9dc 100%); }
.poster-sage { color: #4e6243; background: linear-gradient(125deg, #faf6e7 12%, #e3e8d3 100%); }
.poster-ochre { color: #785631; background: linear-gradient(125deg, #fbf4df 12%, #eaddbf 100%); }
.poster-slate { color: #3f5763; background: linear-gradient(125deg, #f5f3eb 12%, #dce3e6 100%); }
.poster-frame { position: absolute; inset: 8px; border: 1px solid currentColor; opacity: .16; }
.poster-moon { position: absolute; width: 82px; height: 82px; right: 8%; top: -24px; border-radius: 50%; background: currentColor; opacity: .055; }
.poster-ridge { position: absolute; width: 74%; height: 95%; border-radius: 50% 12% 0 0; background: currentColor; transform: rotate(32deg); transform-origin: center; }
.poster-ridge-far { bottom: -69%; right: -8%; opacity: .12; }
.poster-ridge-near { bottom: -74%; right: 26%; opacity: .09; transform: rotate(21deg); }
.poster-mist { position: absolute; left: -10%; bottom: -20%; width: 110%; height: 44%; border-radius: 50%; background: #fffdf5; opacity: .5; transform: rotate(-7deg); }
.poster-byline { position: absolute; left: 8%; top: 12%; max-width: 66%; font-size: 11px; line-height: 1.3; letter-spacing: 3px; opacity: .8; white-space: nowrap; }
.poster-seal { position: absolute; right: 8%; top: 12%; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 19px; min-height: 32px; padding: 3px 0; box-sizing: border-box; border: 1px solid #b2624d; border-radius: 3px; color: #a7513e; background: #f8f3e6a6; transform: rotate(3deg); }
.poster-seal text { font-family: 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif; font-size: 11px; line-height: 1.15; }
.poster-copy { position: absolute; top: 34%; left: 8%; right: 15%; }
.poster-title { display: block; font-family: 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', 'STSong', 'Noto Serif CJK SC', 'SimSun', serif; font-size: 38px; font-weight: 700; line-height: 1.15; letter-spacing: 2px; }
.poster-title-line { display: block; white-space: nowrap; }
.poster-edition { display: block; margin-top: 9px; font-size: 11px; line-height: 1.3; letter-spacing: 3px; opacity: .8; }
.poster-long-title .poster-title { font-size: 32px; letter-spacing: 1px; }
.poster-two-lines .poster-copy { top: 29%; }
.poster-two-lines .poster-title { font-size: 28px; line-height: 1.1; }
.poster-two-lines .poster-edition { margin-top: 6px; font-size: 10px; }
.poster-english .poster-copy { top: 33%; right: 17%; }
.poster-english .poster-title { font-size: 23px; line-height: 1.18; letter-spacing: 0; overflow-wrap: break-word; }
.poster-sprig { position: absolute; bottom: 0; right: 10%; width: 35px; height: 74%; opacity: .17; transform: rotate(16deg); }
.poster-stem { position: absolute; bottom: -10px; width: 1px; height: 100%; background: currentColor; transform-origin: bottom; }
.poster-stem-one { left: 12px; transform: rotate(-15deg); }
.poster-stem-two { left: 12px; transform: rotate(12deg); height: 80%; }
.poster-stem-three { left: 12px; transform: rotate(-38deg); height: 65%; }
.poster-stem::before, .poster-stem::after { content: ''; position: absolute; width: 10px; height: 28px; border-radius: 100% 0 100% 0; background: currentColor; transform-origin: bottom; }
.poster-stem::before { bottom: 38%; left: -9px; transform: rotate(-18deg); }
.poster-stem::after { bottom: 63%; left: 0; transform: rotate(30deg); }
@media screen and (max-width: 480px) {
 .poster-frame { inset: 6px; }
 .poster-byline { font-size: 9px; letter-spacing: 2px; }
 .poster-seal { width: 15px; min-height: 27px; padding: 2px 0; }
 .poster-seal text { font-size: 9px; }
 .poster-copy { top: 27%; }
 .poster-title { font-size: 27px; letter-spacing: 1px; }
 .poster-long-title .poster-title { font-size: 23px; letter-spacing: 0; }
 .poster-edition { margin-top: 4px; font-size: 9px; letter-spacing: 2px; }
 .poster-two-lines .poster-copy { top: 27%; }
 .poster-two-lines .poster-byline { max-width: 75%; font-size: 8px; letter-spacing: 1px; }
 .poster-two-lines .poster-title { font-size: 22px; line-height: 1.08; }
 .poster-two-lines .poster-edition { margin-top: 5px; font-size: 8px; letter-spacing: 1px; }
 .poster-english .poster-copy { top: 27%; }
 .poster-english .poster-title { font-size: 14px; line-height: 1.17; letter-spacing: 0; }
}
@media screen and (max-width: 360px) {
 .poster-title { font-size: 23px; }
 .poster-long-title .poster-title { font-size: 20px; }
 .poster-two-lines .poster-title { font-size: 20px; }
 .poster-english .poster-title { font-size: 12px; }
}
</style>
