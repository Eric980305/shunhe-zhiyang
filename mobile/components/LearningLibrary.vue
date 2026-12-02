<template>
 <view class="learning-shell wellness-page"><view class="learning-content">
  <template v-if="!isStagePage">
  <view class="learning-topline"><view><text class="wellness-kicker">{{ tr('学一点，养好每一天', 'LEARN A LITTLE, LIVE WELL') }}</text><text class="wellness-heading">{{ tr('慢慢学，日日养', 'A little wiser,\nevery day.') }}</text></view><AppMeta compact /></view>
  <view class="learning-feature"><view class="learning-feature-top"><view><text class="feature-eyebrow">{{ tr('本草与生活', 'THE WELLNESS LIBRARY') }}</text><text class="learning-feature-title">{{ tr('从经典，走进日常', 'Ancient wisdom.\nEveryday living.') }}</text></view><view class="feature-icon"><AppIcon type="video" :size="28" /></view></view><view class="learning-feature-bottom"><view class="learning-feature-facts"><text>{{ catalog.courses.length }}</text><text>{{ tr('套视频系列', 'video series') }}</text></view><button class="feature-history" :aria-label="tr('查看我的学习记录', 'View my learning history')" :aria-expanded="historyOpen" @click="openHistory"><text>{{ resume ? tr('继续学习', 'Continue learning') : tr('学习记录', 'My learning') }}</text><AppIcon type="forward" :size="16" /></button></view></view>
  </template>
  <template v-else>
   <view class="stage-topline"><button class="stage-back" @click="backToLearning">‹ {{ tr('学习', 'Learning') }}</button><AppMeta compact /></view>
   <view class="stage-hero"><text class="stage-kicker">{{ tr('学习路径', 'YOUR PATH') }} · 0{{ stageIndex + 1 }}</text><text class="stage-title heritage-title">{{ stageTitle }}</text><text class="stage-description">{{ locale === 'en-US' ? stageMeta.descriptionEn : stageMeta.description }}</text><text class="stage-facts">{{ stageCourses(stage).length }} {{ tr('套系列', 'series') }} · {{ stageEpisodes(stage) }} {{ tr('个视频', 'videos') }}</text></view>
   <VideoLibraryConnection :status="connectionStatus" :preparing="scopedAvailability.preparing" :ready="scopedAvailability.ready" scope="path" />
  </template>
  <view class="catalog-heading"><text class="catalog-title heritage-title">{{ isStagePage ? tr('本阶段课程', 'Series in this path') : tr('视频课程', 'Video library') }}</text><view class="catalog-tools"><text class="catalog-count">{{ results.length }} {{ tr('套系列', 'series') }}</text><button v-if="!isStagePage" class="path-toggle" :aria-label="pathsExpanded ? tr('收起学习路径', 'Hide learning paths') : tr('展开学习路径', 'Show learning paths')" :aria-expanded="pathsExpanded" aria-controls="learning-path-stages" @click="togglePaths"><text>{{ pathsExpanded ? tr('收起路径', 'Hide paths') : tr('学习路径', 'Learning paths') }}</text><text aria-hidden="true">{{ pathsExpanded ? '⌃' : '⌄' }}</text></button></view></view>
  <view v-if="!isStagePage && pathsExpanded" id="learning-path-stages" class="learning-path">
   <view class="path-stages"><button v-for="(item, index) in stages" :key="item.id" class="path-step" :aria-label="tr('查看' + item.zh + '的全部课程', 'View all ' + item.en + ' series')" @click="openStage(item.id)"><text class="path-number">0{{ index + 1 }}</text><text class="path-title">{{ locale === 'en-US' ? item.en : item.zh }}</text><text class="path-count">{{ stageCourses(item.id).length }} {{ tr('套系列', 'series') }}</text><text class="path-arrow" aria-hidden="true">›</text></button></view>
  </view>
  <view class="learning-search"><AppIcon type="search" :size="20" /><input v-model="query" class="learning-search-input" :placeholder="tr('搜索课程、主题或单集名称', 'Search series, topics or episodes')" :aria-label="tr('搜索视频', 'Search videos')" :maxlength="80" confirm-type="search" /><button v-if="query" class="search-clear" :aria-label="tr('清空搜索', 'Clear search')" @click="query = ''"><AppIcon type="close" :size="19" /></button></view>
  <CategoryFilter :items="categoryItems" :selected="category" :open="categoriesOpen" prefix="learning-category-" :anchor="categoryAnchor" :title="tr('课程分类', 'Course categories')" :more-label="tr('更多课程分类', 'More course categories')" :close-label="tr('关闭分类菜单', 'Close categories')" @toggle="categoriesOpen = !categoriesOpen" @close="closeCategoryMenu" @select="selectCategory" />
  <VideoLibraryConnection v-if="!isStagePage && (connectionStatus !== 'online' || preparingIds.length > 0 || readyIds.length === 0)" compact :status="connectionStatus" :preparing="preparingIds.length" :ready="readyIds.length" />
  <view v-if="!results.length" class="catalog-empty"><text class="empty-title">{{ tr('还没有找到相关视频', 'No matching videos') }}</text><text>{{ isStagePage ? tr('换个关键词，或浏览本阶段课程。', 'Try another keyword or browse this path.') : tr('换个关键词，或浏览全部课程。', 'Try another keyword or browse all series.') }}</text><button @click="resetFilters()">{{ isStagePage ? tr('查看本阶段全部课程', 'Browse this path') : tr('查看全部课程', 'Browse all series') }}</button></view>
  <view v-else class="video-course-grid">
   <button v-for="item in results" :key="item.course.id" class="video-course-card" @click="openCourse(item.course, query.trim() ? item.matches[0] : null)">
    <view class="course-poster">
     <LearningCoursePoster :course="item.course" :category="categoryName(item.course.category)" :locale="locale" />
     <text class="course-count-tag">{{ item.course.episodes.length }} {{ tr('集', 'videos') }}</text><view class="course-play">▶</view>
    </view>
    <view class="course-card-body"><text class="course-name">{{ courseTitle(item.course) }}</text><text class="course-brief">{{ courseDescription(item.course) }}</text><text v-if="item.course.teacher" class="course-lecturer">{{ item.course.teacher }}</text><text v-if="item.course.discMenus" class="course-lecturer">{{ tr('含 ' + item.course.discMenus + ' 段光盘导览', 'Includes ' + item.course.discMenus + ' disc-menu clips') }}</text><text class="course-facts">{{ item.course.language === 'Cantonese' ? tr('粤语', 'Cantonese') : item.course.id === 'tcm-traditional' ? tr('国语 · 繁体字幕', 'Mandarin · Traditional text') : tr('国语', 'Mandarin') }} · {{ time(courseDuration(item.course)) }}</text>
     <view v-if="query.trim()" class="course-match"><text>{{ tr('找到 ', 'Found ') + item.matches.length + tr(' 个相关视频', ' matching videos') }}</text><text class="match-title">{{ item.matches[0].title }}</text></view>
     <view class="course-footer"><text>{{ completed(item.course) ? completed(item.course) + '/' + item.course.episodes.length + tr(' 已学', ' completed') : tr('尚未开始', 'Not started') }}</text><text>{{ percentage(item.course) > 0 ? percentage(item.course) + '%' : tr('选集学习 ↗', 'Explore ↗') }}</text></view><view v-if="percentage(item.course) > 0" class="course-progress"><view :style="{ width: percentage(item.course) + '%' }"></view></view>
    </view>
   </button>
  </view>
  <text class="learning-footnote">{{ tr('按原集序学习 · 观看进度仅保存在此设备', 'Original episode order · Watch history stays on this device') }}</text>
  <view v-if="historyOpen" class="history-overlay" role="dialog" aria-modal="true" :aria-label="tr('我的学习记录', 'My learning history')"><view class="history-mask" @click="closeOverlays" @touchmove.stop.prevent></view><view class="history-dialog"><view class="history-heading"><text class="heritage-title">{{ tr('我的学习记录', 'My learning history') }}</text><button class="history-close" :aria-label="tr('关闭学习记录', 'Close learning history')" @click="closeOverlays">×</button></view><scroll-view class="history-scroll" scroll-y><view class="history-content">
   <view class="history-stats"><view class="history-stat"><text class="history-stat-value">{{ watchHistory.length }}</text><text class="history-stat-label">{{ tr('已看视频', 'Videos visited') }}</text></view><view class="history-stat"><text class="history-stat-value">{{ completedVideos }}</text><text class="history-stat-label">{{ tr('已学完', 'Completed') }}</text></view><view class="history-stat"><text class="history-stat-value">{{ watchedMinutes }}</text><text class="history-stat-label">{{ tr('学习分钟', 'Minutes watched') }}</text></view></view>
   <button v-if="featured" class="continue-card" @click="openCourse(featured.course, featured.episode)"><view class="continue-copy"><text class="continue-label">{{ resume ? tr('接着上次，继续学习', 'Pick up where you left off') : tr('第一课，从这里开始', 'A good place to begin') }}</text><text class="continue-title">{{ featured.episode.title }}</text><text class="continue-meta">{{ courseTitle(featured.course) }} · {{ resume ? tr('上次看到 ', 'Resume at ') + time(progress.episodes[featured.episode.id].position) : time(featured.episode.duration) }}</text></view><text class="continue-arrow">›</text></button>
   <text class="history-caption">{{ watchHistory.length ? tr('最近学习', 'Recently watched') : tr('还没有学习记录。开始一集后，这里会记住你的脚步。', 'No watch history yet. Start a lesson and return here to continue.') }}</text>
   <button v-for="item in watchHistory" :key="item.episode.id" class="history-row" @click="openCourse(item.course, item.episode)"><view class="history-row-copy"><text class="history-row-title">{{ item.episode.title }}</text><text class="history-row-meta">{{ courseTitle(item.course) }} · {{ item.record.completed ? tr('已学完', 'Completed') : tr('看到 ', 'Paused at ') + time(item.record.position) }}</text></view><text class="history-row-action">{{ tr('继续 ›', 'Play ›') }}</text></button>
   <text class="history-library-facts">{{ catalog.courses.length + tr(' 套系列 · ', ' series · ') + totalEpisodes + tr(' 个视频 · ', ' videos · ') + totalHours + tr(' 小时内容', ' hours of content') }}</text><text class="history-local-note">{{ tr('记录保存在此设备，按实际观看片段统计；拖动进度不计为学完。', 'Saved on this device. Only watched sections count toward completion.') }}</text>
  </view></scroll-view></view></view>
 </view></view>
</template>

<script>
import AppMeta from './AppMeta.vue'
import CategoryFilter from './CategoryFilter.vue'
import AppIcon from './AppIcon.vue'
import VideoLibraryConnection from './VideoLibraryConnection.vue'
import LearningCoursePoster from './LearningCoursePoster.vue'
import bundledCatalog from '../common/learning-catalog.json'
import { localeState, syncPlatformLanguage, tr } from '../common/i18n.js'
import { VIDEO_CATEGORIES, VIDEO_LEARNING_STAGES, videoBase, loadVideoLibrary, videoUrl, formatVideoTime, courseSeconds, firstVideoLesson, filterVideoCourses, readVideoProgress, findVideo, courseWatchPercent, watchedSeconds, videoWatchHistory } from '../common/learning-videos.js'
export default {
 components: { AppMeta, AppIcon, VideoLibraryConnection, LearningCoursePoster, CategoryFilter },
 props: { stageId: { type: String, default: '' } },
 data() { return { catalog: bundledCatalog, categories: VIDEO_CATEGORIES, stages: VIDEO_LEARNING_STAGES, visible: false, pathsExpanded: false, historyOpen: false, categoriesOpen: false, category: 'all', categoryAnchor: '', readyIds: [], preparingIds: [], failedIds: [], query: '', progress: readVideoProgress(bundledCatalog), base: videoBase(), connectionStatus: 'connecting', failedPosters: {}, requestId: 0 } },
 computed: {
  categoryItems() { return this.availableCategories.map(item => ({ id: item.id, label: this.locale === 'en-US' ? item.en : item.zh })) },
  stageMeta() { return this.stages.find(item => item.id === this.stageId) },
  stageIndex() { return this.stages.findIndex(item => item.id === this.stageId) },
  isStagePage() { return Boolean(this.stageMeta) },
  stage() { return this.stageMeta?.id || 'all' },
  scopedAvailability() {
   const episodes = this.stageCourses(this.stage).flatMap(course => course.episodes)
   const ready = new Set(this.readyIds), preparing = new Set(this.preparingIds)
   return { ready: episodes.filter(episode => ready.has(episode.id)).length, preparing: episodes.filter(episode => preparing.has(episode.id)).length }
  },
  locale() { return localeState.current },
  totalEpisodes() { return this.catalog.courses.reduce((total, course) => total + course.episodes.length, 0) },
  totalHours() { return Math.round(this.catalog.courses.reduce((total, course) => total + courseSeconds(course), 0) / 3600) },
  results() { return filterVideoCourses(this.catalog, this.category, this.query, this.stage) },
  availableCategories() { return this.categories.filter(item => item.id === 'all' || this.catalog.courses.some(course => (this.stage === 'all' || course.stage === this.stage) && course.category === item.id)) },
  stageTitle() { const stage = this.stages.find(item => item.id === this.stage); return stage ? (this.locale === 'en-US' ? stage.en : stage.zh) : tr('视频课程', 'Video library') },
  resume() { return findVideo(this.catalog, this.progress.lastEpisodeId) },
  watchHistory() { return videoWatchHistory(this.catalog, this.progress) },
  completedVideos() { return this.watchHistory.filter(item => item.record.completed).length },
  watchedMinutes() { return Math.floor(this.watchHistory.reduce((total, item) => total + watchedSeconds(item.record), 0) / 60) },
  featured() { return this.resume || (this.catalog.courses.length ? { course: this.catalog.courses[0], episode: firstVideoLesson(this.catalog.courses[0]) } : null) }
 },
 mounted() { this.activate() },
 beforeUnmount() { this.deactivate() },
 watch: { locale() { if (this.visible) { this.updateNavigationTitle(); this.revealCategory() } } },
 methods: {
  tr, time: formatVideoTime, courseDuration: courseSeconds,
  activate() { if (this.visible) return; this.pathsExpanded = false; this.visible = true; syncPlatformLanguage(); this.updateNavigationTitle(); this.revealCategory(); this.progress = readVideoProgress(this.catalog); void this.connect() },
  deactivate() { this.visible = false; this.closeOverlays(); this.requestId++ },
  updateNavigationTitle() { if (this.isStagePage && typeof uni.setNavigationBarTitle === 'function') uni.setNavigationBarTitle({ title: this.stageTitle }) },
  backToLearning() { uni.switchTab({ url: '/pages/learning/learning' }) },
  openStage(id) { if (this.stages.some(item => item.id === id)) uni.navigateTo({ url: '/pages/learning/stage?stage=' + id }) },
  togglePaths() { this.pathsExpanded = !this.pathsExpanded; this.categoriesOpen = false },
  openHistory() { this.progress = readVideoProgress(this.catalog); this.categoriesOpen = false; this.historyOpen = true },
  closeOverlays() { const wasOpen = this.historyOpen || this.categoriesOpen; this.historyOpen = false; this.categoriesOpen = false; return wasOpen },
  closeCategoryMenu() { const wasOpen = this.categoriesOpen; this.categoriesOpen = false; return wasOpen },
  revealCategory() { this.categoryAnchor = ''; this.$nextTick(() => { if (this.visible) this.categoryAnchor = 'learning-category-' + this.category }) },
  resetFilters() { this.query = ''; this.selectCategory('all') },
  courseTitle(course) { return this.locale === 'en-US' ? course.titleEn : course.title },
  courseDescription(course) { return this.locale === 'en-US' ? course.descriptionEn : course.description },
  categoryName(id) { const item = this.categories.find(category => category.id === id); return item ? (this.locale === 'en-US' ? item.en : item.zh) : '' },
  poster(episode) { return videoUrl(this.base, episode.id, true) },
  posterFailed(id) { this.failedPosters = { ...this.failedPosters, [id]: true } },
  selectCategory(id) { if (this.availableCategories.some(item => item.id === id)) { this.category = id; this.categoriesOpen = false; this.revealCategory() } },
  stageCourses(id) { return this.catalog.courses.filter(course => course.stage === id) },
  stageEpisodes(id) { return this.stageCourses(id).reduce((total, course) => total + course.episodes.length, 0) },
  completed(course) { return course.episodes.filter(episode => this.progress.episodes[episode.id]?.completed).length },
  percentage(course) { return courseWatchPercent(course, this.progress) },
  openCourse(course, selected) {
   const saved = course.episodes.find(episode => episode.id === this.progress.lastEpisodeId)
   const episode = selected || saved || firstVideoLesson(course)
   this.closeOverlays()
   if (episode) uni.navigateTo({ url: `/pages/learning/player?course=${course.id}&episode=${episode.id}` })
  },
  async connect() {
   const request = ++this.requestId; this.base = videoBase(); this.connectionStatus = 'connecting'
   try {
    const result = await loadVideoLibrary(this.base)
    if (request !== this.requestId) return
    this.catalog = result.catalog.courses.length ? result.catalog : bundledCatalog
    this.readyIds = result.availableEpisodeIds; this.preparingIds = result.preparingEpisodeIds || []; this.failedIds = result.failedEpisodeIds || []
    this.connectionStatus = result.available ? 'online' : 'unmounted'; this.failedPosters = {}; this.progress = readVideoProgress(this.catalog)
   } catch { if (request === this.requestId) this.connectionStatus = 'offline' }
  }
 }
}
</script>

<style scoped>
.learning-shell { min-height: 100vh; background: #f8f7f2; color: #333e34; }
.learning-content { max-width: 1040px; padding: 18px 24px 34px; margin: 0 auto; box-sizing: border-box; }
button { font-family: inherit; text-align: left; } button::after { border: 0; }
.learning-topline { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 2px; }.history-entry { display: flex; align-items: center; gap: 5px; min-height: 44px; margin: 0; padding: 4px 0 4px 12px; background: transparent; color: #526c50; font-size: 13px; line-height: 1.5; }.history-dot { width: 5px; height: 5px; border-radius: 50%; background: #7e9468; }
.continue-card { display: flex; align-items: center; gap: 16px; width: 100%; padding: 14px; border-radius: 14px; border: 1px solid #e0e3d4; background: #eef1e7; line-height: 1.5; }
.continue-image { width: 100px; height: 70px; position: relative; border-radius: 9px; flex-shrink: 0; background: #d8deca; overflow: hidden; }.continue-image image { width: 100%; height: 100%; }
.continue-mark { display: flex; height: 100%; align-items: center; justify-content: center; color: #718160; font-size: 36px; }
.continue-play { position: absolute; right: 6px; bottom: 6px; width: 22px; height: 22px; background: #fcfcf0e6; border-radius: 50%; color: #526c5a; display: flex; align-items: center; justify-content: center; font-size: 9px; }
.continue-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }.continue-label { font-size: 10px; letter-spacing: 1px; color: #758568; }
.continue-title { font-size: 15px; font-weight: 600; color: #364535; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }.continue-meta { font-size: 11px; color: #77816e; }.continue-arrow { color: #6d805c; font-size: 24px; flex-shrink: 0; }
.learning-path { padding: 4px 0 12px; }.catalog-tools { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }.path-toggle { display: flex; align-items: center; gap: 5px; min-height: 44px; margin: 0; padding: 6px 9px; color: #3e5739; background: #e6ebdc; font-size: 11px; line-height: 1.5; border-radius: 7px; }
.path-stages { margin-top: 8px; padding: 0 12px; border: 1px solid #dfe3d4; border-radius: 10px; background: #f1f2e9; }.path-step { display: flex; align-items: center; gap: 10px; min-height: 44px; margin: 0; padding: 10px 0; width: 100%; min-width: 0; box-sizing: border-box; border: 0; border-bottom: 1px solid #dfe3d4; border-radius: 0; background: transparent; line-height: 1.5; }.path-step:last-child { border-bottom: 0; }.path-step:active { background: #e4ebdb; }.path-number { flex-shrink: 0; font-size: 11px; color: #879577; }.path-title { flex: 1; min-width: 0; color: #465f3d; font-size: 13px; font-weight: 600; }.path-count { flex-shrink: 0; color: #7c856e; font-size: 10px; }.path-arrow { color: #879577; font-size: 18px; }.course-lecturer { margin-top: 8px; color: #6d7d61; font-size: 10px; }

.catalog-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; }.catalog-title { font-size: 23px; font-weight: 600; color: #374734; }.catalog-count { font-size: 11px; white-space: nowrap; color: #909583; }
.learning-search { display: flex; align-items: center; gap: 9px; margin-top: 18px; padding: 0 13px; border: 1px solid #e1e2d7; border-radius: 10px; background: #fff; height: 43px; }.search-mark { font-size: 24px; color: #8e9785; }.learning-search-input { flex: 1; min-width: 0; font-size: 12px; height: 100%; }.search-clear { padding: 8px 0 8px 8px; margin: 0; background: transparent; color: #777e70; font-size: 22px; line-height: 1; }
.stage-topline { display: flex; align-items: center; justify-content: space-between; gap: 10px; }.stage-back { padding: 6px 0; margin: 0; background: transparent; color: #728064; font-size: 13px; line-height: 1.5; }.stage-hero { margin-top: 22px; }.stage-kicker { display: block; color: #8f957c; font-size: 10px; letter-spacing: 1px; }.stage-title { display: block; margin-top: 10px; color: #3c4d36; font-size: 28px; font-weight: 600; line-height: 1.4; }.stage-description { display: block; margin-top: 10px; color: #7c8471; font-size: 12px; line-height: 1.8; }.stage-facts { display: block; margin-top: 12px; color: #879079; font-size: 11px; }
.video-course-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px 18px; }.video-course-card { display: flex; flex-direction: column; min-width: 0; width: 100%; padding: 0; margin: 0; border-radius: 12px; background: #fffefa; overflow: hidden; border: 1px solid #e7e7db; line-height: 1.5; }
.course-poster { position: relative; width: 100%; height: 158px; background: #e3e8d7; }
.course-count-tag { position: absolute; font-size: 9px; line-height: 1.5; border-radius: 4px; padding: 3px 6px; bottom: 8px; right: 8px; color: #fff; background: #1f3027bd; }.course-play { position: absolute; left: 10px; bottom: 8px; display: flex; align-items: center; justify-content: center; width: 25px; height: 25px; border-radius: 50%; background: #fffdf2df; color: #54674c; font-size: 10px; }
.course-card-body { padding: 14px; display: flex; flex-direction: column; flex: 1; }.course-name { font-size: 16px; font-weight: 600; color: #3e4b37; }.course-brief { margin-top: 5px; font-size: 11px; line-height: 1.8; color: #7b816f; min-height: 39px; }.course-facts { margin-top: 10px; font-size: 10px; color: #92937f; }
.course-footer { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: auto; padding-top: 13px; font-size: 10px; color: #7a846b; }.course-footer text:last-child { color: #566f51; }.course-progress { height: 3px; margin-top: 9px; background: #edf0e4; border-radius: 3px; overflow: hidden; }.course-progress view { height: 100%; background: #8aa574; }
.course-match { padding-top: 10px; font-size: 10px; color: #6b8058; }.match-title { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #8a8b75; margin-top: 4px; }
.catalog-empty { padding: 40px 15px; text-align: center; color: #8b8d7b; font-size: 12px; line-height: 2; }.empty-title { display: block; font-size: 18px; color: #52644c; margin-bottom: 8px; }.catalog-empty button { display: table; margin: 18px auto 0; padding: 8px 14px; background: #e9edde; color: #5b7253; font-size: 12px; line-height: 1.5; }
.learning-footnote { display: block; text-align: center; margin-top: 30px; color: #999c8b; font-size: 10px; line-height: 1.7; }
.history-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 500; display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; }.history-mask { position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: rgba(36,48,34,.38); }.history-dialog { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 560px; height: 72vh; max-height: 680px; border: 1px solid #dfe3d4; border-radius: 16px; background: #fffefa; overflow: hidden; }.history-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px 8px 20px; border-bottom: 1px solid #e6e8dc; font-size: 21px; font-weight: 600; }.history-close { display: flex; align-items: center; justify-content: center; width: 44px; min-height: 44px; padding: 0; margin: 0; color: #7c856e; font-size: 26px; background: transparent; }.history-scroll { flex: 1; height: 0; min-height: 0; overscroll-behavior: contain; }.history-content { padding: 18px 18px 24px; }.history-stats { display: flex; gap: 12px; padding-bottom: 20px; }.history-stats > view { flex: 1; display: flex; flex-direction: column; gap: 5px; color: #7c856e; font-size: 11px; }.history-stat-value { color: #465f3d; font-size: 27px; line-height: 1.2; }.history-caption { display: block; margin: 22px 0 6px; font-size: 12px; line-height: 1.8; color: #7c856e; }.history-row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 56px; padding: 13px 0; margin: 0; border-bottom: 1px solid #eceee4; border-radius: 0; background: transparent; line-height: 1.6; }.history-row-copy { flex: 1; min-width: 0; }.history-row-title, .history-row-meta { display: block; overflow-wrap: anywhere; }.history-row-title { font-size: 14px; color: #3e4b37; }.history-row-meta { margin-top: 4px; font-size: 10px; color: #7c856e; }.history-row-action { flex-shrink: 0; font-size: 11px; color: #526c50; }.history-library-facts, .history-local-note { display: block; margin-top: 20px; color: #8b907c; font-size: 10px; line-height: 1.8; }.history-local-note { margin-top: 8px; }
button:focus-visible { outline: 2px solid #668260; outline-offset: 3px; }
/* #ifdef H5 */
.history-overlay { top: var(--window-top, 0px); bottom: var(--window-bottom, 50px); }
/* #endif */
@media screen and (max-width: 760px) { .video-course-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }.course-poster { height: 150px; } }
@media screen and (max-width: 480px) { .learning-content { padding: 12px 18px 28px; }.hero-title { font-size: 27px; }.hero-description { font-size: 12px; }.course-poster { height: 112px; }.course-card-body { padding: 11px; }.course-name { font-size: 14px; }.course-brief { font-size: 10px; min-height: 50px; }.course-facts { font-size: 9px; }.course-footer { font-size: 9px; gap: 3px; }.continue-card { gap: 11px; padding: 11px; }.continue-image { width: 78px; height: 66px; }.continue-title { font-size: 13px; }.continue-arrow { font-size: 20px; }.hero-eyebrow { font-size: 9px; }.hero-stats { font-size: 11px; gap: 9px; } }
</style>

<style scoped>

/* 3.0: library overview, accessible controls and a shared card rhythm. */
.learning-shell { background:#f7f8f3; color:#203b31; }
.learning-content { max-width:900px; padding:22px 20px 30px; }
.learning-topline { align-items:center; gap:12px; margin-bottom:22px; }
.learning-topline .wellness-kicker { font-size:9px; color:#738076; letter-spacing:1.1px; margin-bottom:6px; }
.learning-topline .wellness-heading { white-space:pre-line; font-size:27px; }
.learning-feature { background:#204f3e; border-radius:26px; padding:16px 20px; color:#fff; margin-bottom:26px; }
.learning-feature-top { display:flex; justify-content:space-between; gap:12px; }
.feature-eyebrow { display:block; color:#c3d5b8; font-size:9px; letter-spacing:1.4px; line-height:1.5; }
.learning-feature-title { display:block; margin:8px 0 0; font-size:21px; font-weight:650; line-height:1.35; white-space:pre-line; letter-spacing:-.3px; }
.feature-icon { flex-shrink:0; display:flex; align-items:center; justify-content:center; width:52px; height:52px; border-radius:18px; background:#41674e; color:#dce8df; }
.learning-feature-bottom { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; margin-top:14px; }
.learning-feature-facts { display:flex; align-items:baseline; gap:8px; }
.learning-feature-facts > text:first-child { font-size:32px; line-height:1; font-weight:700; }
.learning-feature-facts > text:last-child { font-size:10px; color:#c3d5b8; }
.feature-history { display:flex; align-items:center; gap:8px; min-height:40px; margin:0; padding:0 13px; border-radius:22px; background:#dce8df; color:#204f3e; line-height:1.4; font-size:12px; }
.catalog-heading { margin-top:22px; }
.catalog-title { font-family:inherit; font-size:20px; font-weight:700; color:#203b31; }
.catalog-heading .catalog-title { flex-shrink:0; white-space:nowrap; }
.catalog-heading .catalog-tools { min-width:0; max-width:55%; }
.history-heading .history-close { flex-shrink:0; align-self:center; width:36px; height:36px; min-height:36px; line-height:36px; padding:0; font-size:24px; border-radius:50%; }
.path-toggle { min-height:40px; border-radius:18px; background:#eaf0e2; color:#42613f; font-size:11px; padding:7px 12px; }
.learning-search { height:48px; margin-top:16px; border:1px solid #e1e7de; border-radius:16px; color:#7b8776; }
.learning-search-input { font-size:13px; }
.video-course-grid { gap:16px; margin-top:14px; }
.video-course-card { border-color:#e1e7de; border-radius:22px; background:#fff; overflow:hidden; }
.course-poster { height:132px; }.course-card-body{padding:14px 12px;}.course-name{font-size:15px;line-height:1.5;color:#203b31;font-weight:650;}.course-brief{font-size:11px;line-height:1.7;color:#738076;margin-top:8px;}.course-facts{font-size:10px;color:#86907e;}.course-footer{padding-top:12px;font-size:10px;color:#55734d;}
.course-count-tag { border-radius:10px; background:#204f3ee8; }.course-play{background:#fff;color:#204f3e;}.course-progress>view{background:#6f8e59;}
.path-stages,.stage-hero { background:#edf2e7; border-color:#dce5d5; border-radius:22px; }.stage-title{font-family:inherit;}.history-dialog{border-radius:26px;}.history-heading{padding:20px;}.history-stats{border-radius:18px;background:#edf2e7;}.continue-card{border-radius:18px;border-color:#dce5d5;background:#dce8df;}.history-close{background:#edf2e7;border-radius:50%;}
@media(max-width:350px){.learning-content{padding:18px 16px 26px;}.learning-topline .wellness-heading{font-size:25px;}.learning-feature{padding:16px 18px;}.learning-feature-title{font-size:21px;}.feature-icon{width:42px;height:42px;}.video-course-grid{gap:12px;}.course-card-body{padding:12px 10px;}.course-name{font-size:14px;}.catalog-tools{gap:4px;}.catalog-count{font-size:10px;}.course-poster{height:116px;} }
@media(min-width:760px){.learning-topline .wellness-heading{font-size:34px;}.learning-feature{padding:30px;}.learning-feature-title{font-size:28px;}.video-course-grid{grid-template-columns:repeat(3,minmax(0,1fr));}.course-poster{height:170px;} }

/* Native classes and padding also work without flex gap support. */
.learning-feature { margin-bottom:12px; }
.catalog-heading { margin-top:0; }
.learning-search { margin-top:10px; }
.history-content { padding:16px 18px 24px; box-sizing:border-box; }
.history-stats { padding:14px 10px; margin-bottom:16px; box-sizing:border-box; }
.history-stats .history-stat { gap:0; display:flex; flex:1; min-width:0; flex-direction:column; align-items:center; padding:0 5px; color:#73806a; text-align:center; box-sizing:border-box; }
.history-stat + .history-stat { border-left:1px solid #dce4d5; }
.history-stat-value { display:block; font-size:27px; line-height:1.2; }
.history-stat-label { display:block; margin-top:6px; font-size:11px; line-height:1.5; }
.history-content .continue-card { margin:0; padding:14px; box-sizing:border-box; }
</style>
