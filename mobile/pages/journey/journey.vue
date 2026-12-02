<template>
 <view class="journey-page wellness-page">
  <view class="journey-top"><button class="journey-back" @click="backHall">{{ tr('‹ 回小馆', '‹ Hall') }}</button><text>{{ tr('师徒游学', 'An apprentice journey') }}</text></view>
  <view class="journey-intro"><text class="journey-heading heritage-title">{{ tr('从一声问候，走进中医', 'Begin with a question') }}</text><text>{{ tr('六个小章节，跟师傅看线索、学概念。每次学一点，随时回来继续。', 'Six short chapters: follow your mentor, read clues and learn. Return whenever you like.') }}</text><text class="journey-count">{{ progress.completed.length }}/{{ chapters.length }}{{ tr(' 章已完成', ' chapters completed') }}</text></view>
  <text v-if="saveFailed" class="journey-notice" role="status">{{ tr('可以继续学习，此设备暂时无法保存章节进度。', 'You can keep learning, but this device cannot save progress.') }}</text>
  <view v-if="showChapters" class="chapter-list">
   <button v-for="(item, index) in chapters" :key="item.id" class="chapter-entry" :class="{ 'chapter-done': progress.completed.includes(item.id) }" :disabled="index > progress.completed.length" :data-chapter="item.id" @click="select(item.id)"><text class="chapter-number">{{ String(index + 1).padStart(2, '0') }}</text><view><text class="chapter-title">{{ words(item.title) }}</text><text>{{ words(item.subtitle) }}</text><text>{{ progress.completed.includes(item.id) ? tr('已完成 · 可重读', 'Completed · replay') : index > progress.completed.length ? tr('完成上一章后开启', 'Complete the previous chapter') : tr('开始这一章 →', 'Begin this chapter →') }}</text></view></button>
  </view>
  <template v-else>
   <view class="chapter-toolbar"><text>{{ tr('第 ', 'Chapter ') }}{{ chapterIndex + 1 }}{{ tr(' 章', '') }} · {{ words(chapter.title) }}</text><button @click="showChapters = true">{{ tr('章节目录', 'Chapters') }}</button></view>
   <view v-if="scene" class="scene-card">
    <text class="scene-place">{{ words(scene.place) }} · {{ progress.step + 1 }}/{{ chapter.scenes.length }}</text>
    <view class="story-steps"><text v-for="(item, index) in chapter.scenes" :key="item.id" :class="{ 'story-step-done': progress.step > index, 'story-step-current': progress.step === index }">{{ (index + 1) + '/' + chapter.scenes.length }}</text></view>
    <view class="mentor-line"><image src="/static/clinic/visitor-apprentice.png" mode="aspectFit" aria-hidden="true" /><text>{{ words(scene.line) }}</text></view>
    <text class="scene-question">{{ words(scene.question) }}</text>
    <button v-for="(option, index) in scene.options" :key="index" class="scene-option" :class="{ 'scene-correct': choice === index && choice === scene.answer, 'scene-wrong': choice === index && choice !== scene.answer }" :disabled="choice === scene.answer" :data-choice="index" @click="choose(index)"><text>{{ 'ABC'[index] }} · {{ words(option) }}</text></button>
    <view v-if="choice !== null" class="scene-feedback" role="status"><text class="feedback-label">{{ choice === scene.answer ? tr('想得对，记住这个区别', 'Yes. Remember the distinction.') : tr('再想一步，可以重新选择', 'Think it through and choose again.') }}</text><text>{{ words(scene.explanation) }}</text></view>
    <button v-if="choice === scene.answer" class="journey-primary" @click="advance">{{ progress.step === chapter.scenes.length - 1 ? tr('收下本章印记 →', 'Receive the chapter stamp →') : tr('跟师傅继续 →', 'Continue with your mentor →') }}</button>
   </view>
   <view v-else class="scene-card chapter-result" role="status">
    <text class="chapter-stamp heritage-title">{{ words(chapter.stamp) }}</text><text class="journey-heading">{{ tr('这一章，学会了', 'What you learned') }}</text><text v-for="item in chapter.scenes" :key="item.id" class="learned-concept">✓ {{ words(item.concept) }}</text>
    <view class="journey-fieldwork"><text class="fieldwork-heading">{{ chapterOuting.complete ? tr('这一程的手记已完成', 'Your notebook page is complete') : tr('接下来，把故事带到山野', 'Next, take the story onto the trail') }}</text><text>{{ chapterOuting.gathered ? tr('已经找到', 'You have found ') + herbName + tr('，到药柜看看它，再接着游学。', '. Visit its entry, then keep exploring.') : tr('去', 'Visit ') + routeName + tr('寻找', ' and find ') + herbName + tr('。答对辨草题，就能带回药柜。', '. Identify it to bring it home.') }}</text></view>
    <button v-if="!chapterOuting.complete" class="journey-primary journey-fieldwork-action" @click="gather">{{ chapterOuting.gathered ? tr('回药柜，看看', 'Visit the cabinet entry for ') + herbName + ' →' : tr('出发寻找', 'Set out for ') + herbName + ' →' }}</button>
    <button v-if="chapterIndex < chapters.length - 1" :class="chapterOuting.complete ? 'journey-primary' : 'journey-secondary'" class="journey-next-chapter" @click="select(chapters[chapterIndex + 1].id)">{{ (chapterOuting.complete ? tr('下一程：', 'Next outing: ') : tr('稍后采药，先读下一章：', 'Gather later. Next story: ')) + words(chapters[chapterIndex + 1].title) }}</button>
    <button v-else class="journey-secondary" @click="backHall">{{ tr('回小馆，翻游学手记 →', 'Return to the hall notebook →') }}</button>
    <button class="journey-secondary" @click="select(chapter.id)">{{ tr('重读本章', 'Replay this chapter') }}</button>
   </view>

   <view class="journey-source"><text>{{ tr('剧情为原创虚构，概念依据：', 'Original fictional story. Concept references: ') }}{{ words(source.title) }}</text><button v-if="source.url" @click="copySource">{{ tr('复制来源链接', 'Copy source link') }}</button><text>{{ tr('用于入门学习，不用于判断个人病情或自行选药。', 'Introductory learning; not for diagnosis or choosing medicines.') }}</text></view>
  </template>
  <text class="journey-footer">{{ tr('章节印记保存在此设备。采药与答题等级沿用原有玩法。', 'Chapter stamps stay on this device. Gathering and quiz levels keep their existing rules.') }}</text>
 </view>
</template>
<script>
 import { tr, localeState, syncPlatformLanguage } from '../../common/i18n.js'
 import { clinicText, CLINIC_HERBS } from '../../common/clinic-herbs.js'
 import { WORKSHOP_STORAGE_KEY, freshWorkshop, restoreWorkshop, routeForHerb } from '../../common/clinic-workshop.js'
 import { explorationItinerary } from '../../common/clinic-exploration.js'
 import { CLINIC_CHAPTERS, JOURNEY_SOURCES, JOURNEY_STORAGE_KEY, freshJourney, restoreJourney, journeyAction, clinicStudyTarget } from '../../common/clinic-journey.js'
 export default {
  data() { return { progress: freshJourney(), choice: null, showChapters: false, saveFailed: false, workshop: freshWorkshop() } },
  computed: {

   chapterOuting() { return explorationItinerary(this.progress, this.workshop)[this.chapterIndex] }, routeName() { return this.words(routeForHerb(this.chapter.herb).name) },
   chapters() { return CLINIC_CHAPTERS },
   chapterIndex() { return CLINIC_CHAPTERS.findIndex(item => item.id === this.progress.chapter) },
   chapter() { return CLINIC_CHAPTERS[this.chapterIndex] }, scene() { return this.chapter.scenes[this.progress.step] || null },
   source() { return JOURNEY_SOURCES[this.chapter.source] }, herbName() { return this.words(CLINIC_HERBS.find(item => item.id === this.chapter.herb).name) }
  },
  onShow() { syncPlatformLanguage(); try { this.workshop = restoreWorkshop(uni.getStorageSync(WORKSHOP_STORAGE_KEY)) } catch { this.workshop = freshWorkshop() } },
  onLoad(options = {}) { try { const value = uni.getStorageSync(JOURNEY_STORAGE_KEY); if (value) this.progress = restoreJourney(value) } catch { this.saveFailed = true }; if (typeof options.chapter === 'string') this.commit(journeyAction(this.progress, { type: 'continue', chapter: options.chapter })) },
  methods: {
   tr, words(value) { return clinicText(value, localeState.current) },
   backHall() { uni.switchTab({ url: '/pages/clinic/clinic' }) },
   commit(next) { if (next === this.progress) return; this.progress = next; try { uni.setStorageSync(JOURNEY_STORAGE_KEY, next); this.saveFailed = false } catch { this.saveFailed = true } },
   select(chapter) { this.commit(journeyAction(this.progress, { type: 'select', chapter })); this.choice = null; this.showChapters = false; uni.pageScrollTo({ scrollTop: 0, duration: 0 }) },
   choose(index) { if (!this.scene || !Number.isInteger(index) || index < 0 || index >= this.scene.options.length || this.choice === this.scene.answer) return; this.choice = index; this.$nextTick(() => uni.createSelectorQuery().select('.scene-feedback').boundingClientRect().selectViewport().scrollOffset().exec(([rect, viewport]) => { if (rect && viewport) uni.pageScrollTo({ scrollTop: Math.max(0, rect.top + viewport.scrollTop - 12), duration: 0 }) })) },
   advance() { if (!this.scene) return; const next = journeyAction(this.progress, { type: 'advance', chapter: this.chapter.id, scene: this.scene.id, choice: this.choice }); if (next === this.progress) return; this.commit(next); this.choice = null; uni.pageScrollTo({ scrollTop: 0, duration: 0 }) },
   gather() { if (this.chapterOuting.gathered) clinicStudyTarget.cabinet = this.chapter.herb; else clinicStudyTarget.herb = this.chapter.herb; this.backHall() },
   copySource() { uni.setClipboardData({ data: this.source.url, showToast: false, success: () => uni.showToast({ title: tr('来源链接已复制', 'Source link copied'), icon: 'none' }) }) }
  }
 }
</script>
<style scoped>
 .journey-page { max-width: 800px; min-height: calc(100vh - var(--window-top)); margin: 0 auto; padding: 18px 16px 40px; box-sizing: border-box; background: #f5efdf; color: #46372b; font-size: 18px; line-height: 1.7; font-family: sans-serif; }
 .journey-page text { overflow-wrap: anywhere; }
 .journey-page button { min-height: 48px; margin: 0; padding: 10px 14px; font-size: 18px; line-height: 1.6; white-space: normal; color: #46372b; }
 .journey-page button::after { border: none; }
 .journey-top, .chapter-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; justify-content: space-between; margin-bottom: 16px; }
 .journey-top button, .chapter-toolbar button, .journey-source button { color: #116b8c; background: transparent; padding-left: 0; text-align: left; }
 .journey-intro { padding: 24px 0; }.journey-heading { display: block; margin-bottom: 10px; font-size: 28px; font-weight: 700; line-height: 1.5; }.journey-count { display: block; margin-top: 14px; color: #42623d; }
 .scene-card { padding: 22px 18px; border: 1px solid #c6ac83; border-radius: 14px; background: #fff8e7; box-shadow: 0 5px 0 #dfd0b5; }.scene-place { display: block; color: #6e563b; margin-bottom: 20px; }
 .mentor-line { display: flex; align-items: flex-start; gap: 12px; }.mentor-line image { width: 48px; height: 64px; flex-shrink: 0; }.mentor-line text { flex: 1; min-width: 0; }
 .scene-question { display: block; margin: 26px 0 16px; font-size: 22px; font-weight: 700; }.scene-option { width: 100%; margin-top: 12px !important; border: 1px solid #b99b70; border-radius: 10px; background: #fffcf4; text-align: left; }
 .scene-option[disabled] { color: #354c32; opacity: 1; }.scene-correct { background: #e6f0df; border-color: #507957; }.scene-wrong { background: #f8e8de; border-color: #9c6545; }
 .scene-feedback { display: flex; flex-direction: column; gap: 10px; margin-top: 20px; padding: 16px; border: 1px solid #b7c7a7; border-radius: 10px; background: #eff4e8; }.feedback-label { font-weight: 700; }
 .journey-primary, .journey-secondary { width: 100%; margin-top: 20px !important; border-radius: 10px; }.journey-page .journey-primary { color: #fff; background: #116f92; }.journey-secondary { border: 1px solid #b99b70; background: #fffcf4; }
 .journey-source { display: flex; flex-direction: column; gap: 12px; margin: 24px 0; color: #665339; }.journey-footer, .journey-notice { display: block; margin-top: 20px; color: #665339; }.journey-notice { margin-bottom: 20px; }
 .chapter-list { display: flex; flex-direction: column; gap: 16px; }.chapter-entry { display: flex; align-items: flex-start; gap: 18px; width: 100%; text-align: left; border: 1px solid #c6ac83; border-radius: 12px; background: #fff8e7; }.chapter-entry > view { flex: 1; min-width: 0; }.chapter-entry text { display: block; }.chapter-title { font-size: 22px; font-weight: 700; }.chapter-number { color: #6e563b; }.chapter-done { background: #edf3e6; }.chapter-entry[disabled] { color: #756851; background: #ece5d6; }
 .chapter-stamp { display: inline-block; padding: 12px 20px; margin-bottom: 20px; color: #98563c; border: 3px double #98563c; border-radius: 9px; font-size: 30px; letter-spacing: 4px; }.learned-concept { display: block; margin: 18px 0; text-align: left; }

 .story-steps { display: flex; gap: 8px; margin: 0 0 20px; }.story-steps > text { flex: 1; text-align: center; padding: 4px 8px; background: #eee3cb; border-radius: 6px; color: #75644d; font-size: 14px; }.story-steps .story-step-current { background: #e3eddc; color: #42663c; font-weight: 700; }.story-steps .story-step-done { color: #42663c; }.journey-fieldwork { display: flex; flex-direction: column; gap: 10px; margin: 24px 0 12px; padding: 16px; border: 1px solid #adbf9c; border-radius: 10px; background: #edf3e6; font-size: 16px; }.fieldwork-heading { font-weight: 700; color: #42663c; }
</style>
