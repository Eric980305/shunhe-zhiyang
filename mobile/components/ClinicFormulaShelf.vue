<template>
 <view class="formula-shelf" :class="{ 'formula-en': locale === 'en-US' }">
  <view v-if="saveFailed" class="formula-save-note" role="status">{{ tr('可以继续学，暂时无法保存到此设备。', 'Keep learning. This device cannot save progress right now.') }}</view>
  <view v-if="!lesson" class="formula-library">
   <view class="formula-heading"><text class="formula-title">{{ tr('认识方药', 'Understand formulas') }}</text><text class="formula-count">{{ learnedCount + '/' + lessons.length + tr(' 方已学会', ' learned') }}</text></view>
   <text class="formula-intro">{{ tr('一味本草，到一张方。每次认识一点，随时接着学。', 'From one material to a whole formula. Learn a little, then return whenever you like.') }}</text>
   <view v-if="recommendation" class="formula-invitation"><view class="invitation-copy"><text class="formula-eyebrow">{{ isResuming ? tr('接着上次', 'Pick up where you left off') : tr('先从这一方开始', 'A good place to begin') }}</text><text class="invitation-name">{{ words(recommendation.name) }}</text></view><button class="formula-primary" @click="openLesson(recommendation.id)">{{ isResuming ? tr('继续学习', 'Continue') : tr('开始认识', 'Start') }}<AppIcon type="forward" :size="14" /></button></view>
   <view v-else class="formula-all-done" role="status"><text>{{ tr('六张方都学过了，想看哪一张，随时再翻翻。', 'You have learned all six. Revisit any formula whenever you like.') }}</text></view>
   <view class="formula-list-heading"><text>{{ filtered ? tr('这个药柜里的方药', 'Formulas in this drawer') : tr('六张常见方，选一张认识', 'Choose one of six familiar formulas') }}</text><button v-if="filtered" class="formula-text" @click="showAll = true">{{ tr('看全部', 'See all') }}</button></view>
   <button v-for="item in visibleLessons" :key="item.id" class="formula-row" :data-formula="item.id" @click="openLesson(item.id)"><view class="formula-row-copy"><text class="formula-row-name">{{ words(item.name) }}</text><text class="formula-row-topic">{{ words(item.topic) }}</text></view><view class="formula-row-action"><text>{{ progress.lessons[item.id]?.learned ? tr('✓ 已学会', '✓ Learned') : progress.lessons[item.id] ? tr('继续认识', 'Continue') : tr('认识这张方', 'Explore') }}</text><AppIcon type="forward" :size="14" /></view></button>
   <text class="formula-footnote">{{ tr('学习传统方药知识。实际用药，请按医生、药师指导。', 'Learn traditional formula concepts. Follow your clinician or pharmacist for actual medication.') }}</text>
  </view>
  <view v-else class="formula-lesson" :data-current-formula="lesson.id">
   <view class="formula-lesson-toolbar"><button class="formula-text formula-back" @click="backToList">{{ tr('‹ 返回方药列表', '‹ All formulas') }}</button><text class="formula-count">{{ learnedCount + '/' + lessons.length + tr(' 方已学会', ' learned') }}</text></view>
   <view class="formula-heading"><text class="formula-title">{{ words(lesson.name) }}</text><text class="formula-topic">{{ words(lesson.topic) }}</text></view>
   <view v-if="lessonState.page === 'read'" class="formula-steps"><button :class="{ current: lessonState.page === 'read' }" @click="setPage('read')">{{ tr('① 看懂这张方', '1 Meet the formula') }}</button><button :class="{ current: lessonState.page === 'practice' }" @click="setPage('practice')">{{ tr('② 试一道小题', '2 Try one question') }}</button></view>
   <view v-if="lessonState.page === 'read'" class="formula-reading">
    <view class="formula-points"><view class="formula-point"><text class="formula-point-title">{{ tr('这张方讲什么？', 'What is its traditional role?') }}</text><text>{{ words(lesson.purpose) }}</text></view><view class="formula-point"><text class="formula-point-title">{{ tr('几味药，怎样配合？', 'How do the materials fit together?') }}</text><text>{{ words(lesson.idea) }}</text></view><view class="formula-point formula-remember"><text class="formula-point-title">{{ tr('先记住这一个区别', 'Keep this one distinction') }}</text><text>{{ words(lesson.remember) }}</text></view></view>
    <view v-if="illustratedMaterials.length" class="formula-illustrations"><view v-for="material in illustratedMaterials" :key="material.herbId" class="formula-material-example"><view class="formula-herb-art" role="img" :aria-label="words(material.name) + tr('本草插画', ' illustration')"><image src="/static/clinic/herbs-atlas.jpg" :style="sprite(material.herbId)" mode="scaleToFill" aria-hidden="true" /></view><text>{{ words(material.name) }}</text></view><text class="formula-art-caption">{{ tr('组成举例 · 本草插画', 'Material examples · learning illustrations') }}</text></view>
    <button class="formula-disclosure" :aria-expanded="ingredientsOpen" aria-controls="formula-composition" @click="ingredientsOpen = !ingredientsOpen">{{ ingredientsOpen ? tr('收起完整组成', 'Hide composition') : tr('看看完整组成', 'See the full composition') }}<text>{{ ingredientsOpen ? '∧' : '⌄' }}</text></button>
    <view v-if="ingredientsOpen" id="formula-composition" class="formula-composition"><view v-for="material in lesson.ingredients" :key="material.name.zh" class="formula-material"><text>{{ words(material.name) }}</text><button v-if="knownHerb(material.herbId)" class="formula-text" :aria-label="tr('查看本草：', 'Read material: ') + words(material.name)" @click="$emit('herb', material.herbId)">{{ tr('看本草 ›', 'Read herb ›') }}</button></view><text class="formula-footnote">{{ tr('按所列原方资料介绍组成。加工规格及商品制剂可能不同，需核对具体处方、药袋或说明书。', 'Composition follows the cited formula record. Prepared forms and manufactured products may differ; check the actual prescription and label.') }}</text></view>
    <view class="formula-care"><text class="formula-point-title">{{ tr('服用前，要知道', 'Before any actual use') }}</text><text>{{ words(lesson.caution) }}</text></view>
    <button class="formula-primary formula-wide" @click="setPage('practice')">{{ tr('读懂了，试一道小题', 'Try one question') }}<AppIcon type="forward" :size="15" /></button>
    <button class="formula-disclosure" :aria-expanded="moreOpen" aria-controls="formula-more" @click="moreOpen = !moreOpen">{{ moreOpen ? tr('收起资料', 'Hide references') : tr('方名、剂型和资料来源', 'Formula names, forms & sources') }}<text>{{ moreOpen ? '∧' : '⌄' }}</text></button>
    <view v-if="moreOpen" id="formula-more" class="formula-more"><text>{{ words(lesson.traditional) }}</text><text>{{ tr('方名说的是配伍；汤剂、丸剂说的是制成的形式。方名带“丸”，也要核对实际药品与医嘱，不能只凭名字决定喝法。', 'A formula describes a combination; decoction and pill describe its prepared form. A traditional name alone does not determine how an actual product should be taken.') }}</text><button v-for="reference in lesson.sources" :key="reference.id" class="formula-source" @click="copySource(reference)">{{ words(reference.title) + ' ↗' }}</button><button class="formula-text" @click="$emit('casebook')">{{ tr('想深入了解？去读医案 ›', 'Explore further in the casebook ›') }}</button></view>
   </view>
   <view v-else class="formula-practice">
    <view class="formula-question"><text class="formula-prompt">{{ words(lesson.question.prompt) }}</text></view>
    <view class="formula-options"><button v-for="(option, index) in lesson.question.choices" :key="option.id" class="formula-option" :class="{ correct: lessonState.answer === option.id && option.id === lesson.question.answer, incorrect: lessonState.answer === option.id && option.id !== lesson.question.answer }" :data-formula-option="option.id" :disabled="Boolean(lessonState.answer)" @click="answer(option.id, lesson.id)"><text class="formula-option-letter">{{ 'AB'[index] }}</text><text class="formula-option-copy">{{ words(option.text) }}</text><text v-if="lessonState.answer === option.id" class="formula-answer-mark">{{ correct ? '✓' : '×' }}</text></button></view>
    <button class="formula-text" @click="setPage('read')">{{ tr('再看一眼要点', 'Revisit the key points') }}</button>
    <view v-if="lessonState.answer" class="formula-feedback" :class="{ 'formula-feedback-success': correct }" role="status"><text class="formula-feedback-title">{{ correct ? tr('记住了，又懂一张方', 'A useful idea learned') : tr('再看一个区别，就明白了', 'One distinction will help') }}</text><text>{{ words(lesson.question.explanation) }}</text></view>
    <view v-if="lessonState.answer" class="formula-practice-actions"><button v-if="!correct" class="formula-primary formula-wide" @click="retry">{{ tr('明白了，再试一次', 'Try again') }}</button><button v-else class="formula-primary formula-wide" @click="continueLearning">{{ nextLesson ? tr('再认识一张方', 'Meet another formula') : tr('回列表看看', 'Return to the list') }}<AppIcon type="forward" :size="15" /></button><button class="formula-text formula-centered" @click="backToList">{{ saveFailed ? tr('先学到这里', 'Pause here') : tr('先学到这里，进度已保留', 'Pause here · progress kept') }}</button></view>
    <text v-else class="formula-footnote">{{ tr('点一个答案。答错可以看解释，再试一次。', 'Choose one answer. You can read the explanation and try again.') }}</text>
   </view>
  </view>
 </view>
</template>
<script>
import AppIcon from './AppIcon.vue'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import { FORMULA_LESSONS, formulaById, formulasForDrawer } from '../common/clinic-formulas.js'
import { FORMULA_STUDY_KEY, freshFormulaStudy, restoreFormulaStudy, openFormulaLesson, turnFormulaPage, answerFormulaLesson, retryFormulaLesson, formulaLearnedCount, nextFormulaLesson } from '../common/clinic-formula-study.js'
export default {
 components: { AppIcon },
 props: { locale: { type: String, default: 'zh-CN' }, initialDrawer: { type: String, default: '' }, initialLesson: { type: String, default: '' }, restoreView: { type: Object, default: null } },
 emits: ['herb', 'casebook', 'reading-view', 'reading-ready'],
 data() { return { progress: freshFormulaStudy(), selectedId: '', saveFailed: false, ingredientsOpen: false, moreOpen: false, showAll: false } },
 computed: {
  lessons() { return FORMULA_LESSONS },
  lesson() { return formulaById(this.selectedId) },
  lessonState() { return this.lesson ? this.progress.lessons[this.lesson.id] || { page: 'read', answer: '', learned: false } : null },
  learnedCount() { return formulaLearnedCount(this.progress) },
  filtered() { return !this.showAll && Boolean(this.initialDrawer) && formulasForDrawer(this.initialDrawer).length > 0 },
  visibleLessons() { return this.filtered ? formulasForDrawer(this.initialDrawer) : this.lessons },
  recommendation() { return this.visibleLessons.find(item => item.id === this.progress.lastId && !this.progress.lessons[item.id]?.learned) || this.visibleLessons.find(item => !this.progress.lessons[item.id]?.learned) || null },
  isResuming() { return Boolean(this.recommendation && this.progress.lessons[this.recommendation.id]) },
  nextLesson() { return nextFormulaLesson(this.progress) },
  correct() { return this.lessonState?.answer === this.lesson?.question.answer },
  illustratedMaterials() { return this.lesson ? this.lesson.ingredients.filter(item => this.knownHerb(item.herbId)).slice(0, 3) : [] }
 },
 watch: { selectedId: 'emitReadingView', ingredientsOpen: 'emitReadingView', moreOpen: 'emitReadingView', showAll: 'emitReadingView', restoreView: 'restoreReadingView' },
 mounted() { try { this.progress = restoreFormulaStudy(uni.getStorageSync(FORMULA_STUDY_KEY)) } catch { this.saveFailed = true }; if (formulaById(this.initialLesson)) this.openLesson(this.initialLesson); this.restoreReadingView() },
 methods: {
  readingView() { return { selectedId: this.selectedId, ingredientsOpen: this.ingredientsOpen, moreOpen: this.moreOpen, showAll: this.showAll } },
  emitReadingView() { this.$emit('reading-view', this.readingView()) },
  restoreReadingView() { if (this.restoreView) for (const key of ['ingredientsOpen', 'moreOpen', 'showAll']) this[key] = this.restoreView[key] === true; this.$nextTick(() => this.$emit('reading-ready', this.readingView())) },
  tr(zh, en) { return this.locale === 'en-US' ? en : zh },
  words(value) { return value ? this.locale === 'en-US' ? value.en : value.zh : '' },
  knownHerb(id) { return CLINIC_HERBS.find(item => item.id === id) || null },
  sprite(id) { const herb = this.knownHerb(id); return herb ? { width: '600%', height: '700%', left: -(herb.sprite % 6) * 100 + '%', top: -Math.floor(herb.sprite / 6) * 100 + '%' } : {} },
  commit(next) { if (next === this.progress) return; this.progress = next; try { uni.setStorageSync(FORMULA_STUDY_KEY, next); this.saveFailed = false } catch { this.saveFailed = true } },
  top() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) },
  openLesson(id) { if (!formulaById(id)) return; this.commit(openFormulaLesson(this.progress, id)); this.selectedId = id; this.ingredientsOpen = false; this.moreOpen = false; this.top() },
  backToList() { this.selectedId = ''; this.ingredientsOpen = false; this.moreOpen = false; this.top() },
  setPage(page) { if (!this.lesson) return; this.commit(turnFormulaPage(this.progress, this.lesson.id, page)); this.top() },
  answer(option, id = this.selectedId) { if (this.lesson && id === this.selectedId) this.commit(answerFormulaLesson(this.progress, id, option)) },
  retry() { if (this.lesson) this.commit(retryFormulaLesson(this.progress, this.lesson.id)) },
  continueLearning() { const next = this.nextLesson; if (next) this.openLesson(next.id); else this.backToList() },
  copySource(reference) { uni.setClipboardData({ data: reference.url, showToast: false, success: () => uni.showToast({ title: this.tr('资料链接已复制', 'Reference link copied'), icon: 'none' }), fail: () => uni.showToast({ title: this.tr('未能复制，请重试', 'Could not copy. Try again.'), icon: 'none' }) }) }
 }
}
</script>
<style scoped>
.formula-shelf { color: #233e31; font-size: 15px; line-height: 1.7; }
.formula-shelf view, .formula-shelf button { box-sizing: border-box; }
.formula-shelf text { overflow-wrap: break-word; }
.formula-shelf button { display: flex; align-items: center; min-height: 44px; margin: 0; border: 0; border-radius: 12px; padding: 8px 12px; font: inherit; line-height: 1.5; color: #204f3e; cursor: pointer; white-space: normal; }
.formula-shelf button::after { border: 0; }
.formula-shelf button:focus-visible { outline: 3px solid #547660; outline-offset: 3px; }
.formula-heading { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
.formula-title { display: block; font-size: 25px; font-weight: 700; line-height: 1.4; }
.formula-count, .formula-topic { color: #68766a; font-size: 13px; }
.formula-intro { display: block; margin: 8px 0 14px; color: #657167; font-size: 15px; }
.formula-invitation { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px; background: #dce8df; border: 1px solid #c6d6ca; border-radius: 16px; }
.invitation-copy { flex: 1; min-width: 0; }.formula-eyebrow { display: block; color: #657167; font-size: 13px; }.invitation-name { display: block; margin-top: 3px; font-weight: 700; font-size: 19px; }
.formula-shelf .formula-primary { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 15px; background: #204f3e; color: #fffef8; font-size: 15px; font-weight: 600; text-align: center; }
.formula-list-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 14px 0 8px; font-size: 14px; color: #657167; min-height: 32px; }
.formula-shelf .formula-row { display: flex; justify-content: space-between; gap: 10px; width: 100%; min-height: 76px; margin-bottom: 9px; padding: 11px 14px; border: 1px solid #d4dcd2; border-radius: 14px; background: #fffef9; text-align: left; }
.formula-row-copy { flex: 1; min-width: 0; }.formula-row-name { display: block; font-size: 18px; font-weight: 600; }.formula-row-topic { display: block; margin-top: 2px; font-size: 13px; color: #6c756b; }.formula-row-action { display: flex; gap: 8px; align-items: center; flex-shrink: 0; font-size: 13px; }
.formula-footnote { display: block; margin: 12px 0; color: #768075; font-size: 13px; line-height: 1.7; }
.formula-all-done { padding: 14px; background: #dce8df; border-radius: 12px; }
.formula-lesson-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
.formula-shelf .formula-text { padding: 6px 0; min-height: 44px; background: transparent; font-size: 14px; font-weight: 400; text-align: left; }
.formula-steps { display: flex; gap: 8px; margin: 14px 0; }.formula-steps button { flex: 1; min-width: 0; justify-content: center; padding: 7px 5px; background: #edf0e8; color: #768075; font-size: 14px; text-align: center; }.formula-steps button.current { background: #dce8df; color: #204f3e; font-weight: 600; }
.formula-points { overflow: visible; padding: 0 15px; background: #fffef9; border: 1px solid #d4dcd2; border-radius: 16px; }.formula-point { padding: 13px 0; border-bottom: 1px solid #e8ece4; }.formula-point:last-child { border-bottom: 0; }.formula-point > text { display: block; }.formula-point-title { display: block; font-size: 16px; font-weight: 600; margin-bottom: 5px; }.formula-remember { color: #204f3e; }
.formula-illustrations { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin: 14px 0 5px; }.formula-material-example { display: flex; align-items: center; gap: 6px; font-size: 13px; }.formula-herb-art { position: relative; overflow: hidden; width: 42px; height: 42px; border-radius: 8px; background: #fff; flex-shrink: 0; }.formula-herb-art image { position: absolute; max-width: none; }.formula-art-caption { flex-basis: 100%; font-size: 12px; color: #768075; }
.formula-shelf .formula-disclosure { display: flex; justify-content: space-between; gap: 10px; width: 100%; min-height: 48px; margin: 6px 0; padding: 7px 0; background: transparent; border-bottom: 1px solid #dce4d8; border-radius: 0; font-size: 14px; text-align: left; }
.formula-composition { padding: 4px 12px; border: 1px solid #d4dcd2; border-radius: 12px; background: #fffef9; }.formula-material { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 44px; border-bottom: 1px solid #edf0e8; }.formula-material > text { min-width: 0; }.formula-material button { flex-shrink: 0; }
.formula-care { padding: 12px 14px; margin: 14px 0; background: #edf0e8; border-left: 3px solid #809780; border-radius: 4px 12px 12px 4px; color: #5d6b60; font-size: 14px; }
.formula-shelf .formula-wide { width: 100%; min-height: 48px; margin: 14px 0 8px; }
.formula-more { display: flex; flex-direction: column; gap: 12px; padding: 12px 0; color: #68766a; font-size: 14px; }.formula-shelf .formula-source { min-height: 44px; padding: 7px 0; background: transparent; font-size: 13px; text-align: left; }
.formula-question { padding: 15px; margin: 8px 0; background: #fffef9; border: 1px solid #d4dcd2; border-radius: 14px; }.formula-prompt { display: block; margin-top: 0; color: #233e31; font-size: 18px; line-height: 1.7; font-weight: 600; }
.formula-options { display: flex; flex-direction: column; gap: 8px; }.formula-shelf .formula-option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 11px 14px; border: 1px solid #bdcdbf; border-radius: 12px; background: #fffef9; color: #233e31; font-size: 16px; text-align: left; }.formula-option-letter { color: #7d8d7b; font-size: 18px; }.formula-option-copy { flex: 1; min-width: 0; }.formula-shelf .formula-option.correct { background: #dce8df; border-color: #547660; color: #204f3e; }.formula-shelf .formula-option.incorrect { background: #f2e8df; border-color: #b89b83; }.formula-answer-mark { flex-shrink: 0; font-size: 20px; }
.formula-feedback { padding: 14px; margin: 16px 0; background: #f2e8df; border-radius: 12px; }.formula-feedback > text { display: block; }.formula-feedback-success { background: #dce8df; }.formula-feedback-title { font-size: 17px; font-weight: 600; margin-bottom: 5px; }.formula-shelf .formula-centered { justify-content: center; width: 100%; text-align: center; }
.formula-save-note { padding: 10px 12px; margin-bottom: 12px; border: 1px solid #bda783; border-radius: 8px; color: #776247; font-size: 14px; }
.formula-en .formula-title { font-size: 22px; }.formula-en .formula-row-name { font-size: 16px; }.formula-en .formula-row-action { font-size: 12px; }
@media (max-width: 350px) { .formula-shelf .formula-row { padding: 10px 12px; }.formula-row-action { font-size: 12px; gap: 5px; }.formula-title { font-size: 23px; }.formula-steps button { font-size: 13px; }.formula-en .formula-invitation { flex-wrap: wrap; }.formula-en .formula-invitation .formula-primary { width: 100%; } }
</style>
