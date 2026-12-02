<template>
 <view class="learning-history-page wellness-page">
  <view class="history-topline"><button class="history-back" @click="back">‹ {{ tr('我的', 'Profile') }}</button><AppMeta compact /></view>
  <text class="history-title heritage-title">{{ tr('我的学习记录', 'My learning history') }}</text>
  <text class="history-caption">{{ tr('视频学习 · 记录保存在此设备', 'Video learning · Saved on this device') }}</text>
  <view v-if="history.length" class="history-stats"><view><text class="stat-value">{{ history.length }}</text><text>{{ tr('已看视频', 'Videos watched') }}</text></view><view><text class="stat-value">{{ completed }}</text><text>{{ tr('已学完', 'Completed') }}</text></view><view><text class="stat-value">{{ minutes }}</text><text>{{ tr('学习分钟', 'Minutes watched') }}</text></view></view>
  <button v-if="featured" class="continue-card" @click="openLesson(featured)"><view class="continue-copy"><text class="continue-label">{{ continueLesson ? tr('接着上次，继续学习', 'Pick up where you left off') : tr('第一课，从这里开始', 'A good place to begin') }}</text><text class="continue-title">{{ featured.episode.title }}</text><text class="continue-meta">{{ courseTitle(featured.course) }} · {{ continueLesson ? tr('上次看到 ', 'Resume at ') + time(continueLesson.record.position) : time(featured.episode.duration) }}</text></view><text class="continue-arrow" aria-hidden="true">›</text></button>
  <view v-if="!history.length" class="history-empty">
   <text class="empty-mark" aria-hidden="true">▷</text>
   <text class="empty-title">{{ tr('还没有学习记录', 'No learning history yet') }}</text>
   <text class="empty-copy">{{ tr('选一集感兴趣的课程，开始后这里会记住你的进度。', 'Choose a lesson that interests you. Your watch progress will appear here.') }}</text>
   <button class="browse-lessons" @click="browse">{{ tr('去选课 →', 'Choose a lesson →') }}</button>
  </view>
  <template v-else>
   <text class="recent-heading">{{ tr('最近学习', 'Recently watched') }}</text>
   <view class="history-list"><button v-for="item in history.slice(0, visibleCount)" :key="item.episode.id" class="history-row" @click="resume(item)"><view class="lesson-copy"><text class="lesson-series">{{ courseTitle(item.course) }}</text><text class="lesson-title">{{ item.episode.title }}</text><text class="lesson-progress">{{ item.record.completed ? tr('已学完', 'Completed') : tr('上次看到 ', 'Paused at ') + time(item.record.position) }} · {{ time(item.record.duration) }}</text></view><text class="lesson-action">{{ item.record.completed ? tr('复看 ›', 'Replay ›') : tr('继续 ›', 'Resume ›') }}</text></button></view>
   <button v-if="visibleCount < history.length" class="show-more" @click="visibleCount += 24">{{ tr('展开更多记录', 'Show more history') }} · {{ visibleCount }}/{{ history.length }}</button>
   <text class="history-footnote">{{ tr('按最近学习排序；实际观看达 90% 计为学完，拖动进度不会补算。', 'Most recent first. Watching 90% marks completion; seeking adds no watch credit.') }}</text>
  </template>
 </view>
</template>

<script>
import AppMeta from '../../components/AppMeta.vue'
import bundledCatalog from '../../common/learning-catalog.json'
import { localeState, syncPlatformLanguage, tr } from '../../common/i18n.js'
import { readVideoProgress, videoWatchHistory, watchedSeconds, formatVideoTime, firstVideoLesson, findVideo } from '../../common/learning-videos.js'

export default {
 components: { AppMeta },
 data() { return { catalog: bundledCatalog, progress: readVideoProgress(bundledCatalog), visibleCount: 24 } },
 computed: {
  locale() { return localeState.current },
  history() { return videoWatchHistory(this.catalog, this.progress) },
  continueLesson() { return this.history.find(item => item.episode.id === this.progress.lastEpisodeId) || this.history[0] || null },
  featured() { if (this.continueLesson) return this.continueLesson; const course = this.catalog.courses[0], episode = firstVideoLesson(course); return episode ? { course, episode } : null },
  completed() { return this.history.filter(item => item.record.completed).length },
  minutes() { return Math.floor(this.history.reduce((total, item) => total + watchedSeconds(item.record), 0) / 60) }
 },
 onShow() { syncPlatformLanguage(); this.progress = readVideoProgress(this.catalog) },
 methods: {
  tr, time: formatVideoTime,
  courseTitle(course) { return this.locale === 'en-US' ? course.titleEn : course.title },
  browse() { uni.switchTab({ url: '/pages/learning/learning' }) },
  back() { if (getCurrentPages().length > 1) uni.navigateBack(); else uni.switchTab({ url: '/pages/profile/profile' }) },
  openLesson(item) { const lesson = findVideo(this.catalog, item?.episode?.id); if (lesson && lesson.course.id === item?.course?.id) uni.navigateTo({ url: '/pages/learning/player?course=' + encodeURIComponent(lesson.course.id) + '&episode=' + encodeURIComponent(lesson.episode.id) }) },
  resume(item) { if (this.history.some(row => row.episode.id === item?.episode?.id)) this.openLesson(item) }
 }
}
</script>

<style scoped>
.learning-history-page { box-sizing: border-box; min-height: 100vh; max-width: 720px; margin: 0 auto; padding: 12px 18px 28px; color: #203b31; background: #f4f8fb; }
.history-topline { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.learning-history-page button { box-sizing: border-box; margin: 0; font-family: inherit; line-height: 1.5; }
.learning-history-page button::after { border: 0; }
.history-back { min-height: 44px; padding: 8px 0; font-size: 14px; color: #204f3e; background: transparent; }
.history-title, .history-caption { display: block; }
.history-title { font-size: 26px; font-weight: 600; }
.history-caption { margin: 8px 0 20px; color: #738076; font-size: 12px; line-height: 1.6; }
.history-empty { margin-top: 16px; padding: 30px 20px; text-align: center; background: #fff; border: 1px solid #e1e7de; border-radius: 22px; }
.empty-mark, .empty-title, .empty-copy { display: block; }
.empty-mark { color: #8ab9c8; font-size: 40px; }
.empty-title { margin: 12px 0 10px; font-size: 18px; font-weight: 600; }
.empty-copy { font-size: 14px; line-height: 1.8; color: #738076; }
.browse-lessons { max-width: 220px; min-height: 44px; margin: 24px auto 0 !important; padding: 11px 20px; border-radius: 14px; color: #fff; background: #204f3e; font-size: 14px; }
.history-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 16px 4px; margin-bottom: 16px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }
.history-stats > view { text-align: center; color: #738076; font-size: 11px; line-height: 1.5; }
.stat-value { display: block; margin-bottom: 4px; color: #203b31; font-size: 24px; font-weight: 600; }
.continue-card { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px; border: 1px solid #e0e3d4; border-radius: 22px; background: #eef1e7; text-align: left; }
.continue-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.continue-label { font-size: 11px; color: #758568; }
.continue-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; color: #364535; font-size: 15px; font-weight: 600; }
.continue-meta { color: #77816e; font-size: 11px; overflow-wrap: anywhere; }
.continue-arrow { flex-shrink: 0; color: #6d805c; font-size: 24px; }
.recent-heading { display: block; margin: 20px 2px 9px; color: #738076; font-size: 12px; }
.history-list { overflow: hidden; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }
.history-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 16px; background: #fff; text-align: left; }
.history-row + .history-row { border-top: 1px solid #e1e7de; }
.lesson-copy { flex: 1; min-width: 0; }
.lesson-series, .lesson-title, .lesson-progress { display: block; overflow-wrap: anywhere; }
.lesson-series { color: #738076; font-size: 11px; }
.lesson-title { margin: 5px 0 8px; color: #203b31; font-size: 15px; font-weight: 500; }
.lesson-progress { color: #738076; font-size: 11px; }
.lesson-action { flex-shrink: 0; color: #204f3e; font-size: 13px; }
.show-more { min-height: 44px; padding: 10px; margin: 10px auto !important; color: #204f3e; background: transparent; font-size: 13px; }
.history-footnote { display: block; margin: 16px 2px 0; color: #738076; font-size: 11px; line-height: 1.7; }
</style>
