<template>
 <view class="video-study-shell wellness-page"><view class="video-study-content">
  <view class="study-topline"><button class="back-to-learning" @click="back">‹ {{ tr('视频课程', 'Video library') }}</button><AppMeta compact /></view>
  <template v-if="course && activeEpisode">
   <view class="series-heading"><text class="series-kicker">{{ categoryName }} · {{ course.language === 'Cantonese' ? tr('粤语', 'Cantonese') : tr('国语', 'Mandarin') }}</text><text class="series-title heritage-title">{{ courseTitle }}</text><text class="series-description">{{ courseDescription }}</text></view>
   <VideoLibraryConnection :status="connectionStatus" :preparing="coursePreparingCount" :ready="courseReadyCount" scope="course" />
   <view class="study-columns">
    <view class="study-main">
     <LearningVideoPlayer v-if="canPlay && !playError" :key="playerKey" ref="videoPlayer" :episode="activeEpisode" :src="media(activeEpisode)" :poster="poster(activeEpisode)" :initial-time="resumeAt" :rate="playbackRate" @progress="onProgress" @state="playState = $event" @failure="onFailure" @ended="onEnded" />
     <view v-else class="player-unavailable"><text class="unavailable-mark" aria-hidden="true">{{ connectionStatus === 'connecting' ? '◌' : '▷' }}</text><text class="unavailable-title">{{ unavailableTitle }}</text><button v-if="connectionStatus !== 'connecting'" @click="retry">{{ activePreparing ? tr('刷新状态', 'Check availability') : tr('重试播放', 'Try again') }}</button></view>
     <view class="playing-info"><view class="playing-kicker"><text>{{ activeEpisode.chapter || tr('正在学习', 'NOW LEARNING') }}</text><text>{{ activeIndex + 1 }} / {{ course.episodes.length }}</text></view><text class="playing-title">{{ activeEpisode.title }}</text><view class="playing-meta"><text>{{ sourceLabel(activeEpisode) }} · {{ time(activeEpisode.duration) }}</text><text v-if="resumeAt > 0 && playState === 'idle'">{{ tr('接着 ', 'Resume at ') + time(resumeAt) }}</text></view></view>
     <view class="player-actions"><button :disabled="activeIndex <= 0" @click="move(-1)">‹ {{ tr('上一集', 'Previous') }}</button><picker :range="speedLabels" :value="speedIndex" @change="changeSpeed"><view class="speed-picker">{{ speedLabels[speedIndex] }} {{ tr('倍速', 'speed') }}⌄</view></picker><button :disabled="activeIndex >= course.episodes.length - 1" @click="move(1)">{{ tr('下一集', 'Next') }} ›</button></view>
     <view v-if="playState === 'ended'" class="ended-message"><text>{{ activeProgress?.completed ? tr('这一集已学完。可以复看，或继续下一集。', 'Lesson completed. Replay it or continue to the next one.') : tr('播放已结束；跳过的部分不会计为已学。', 'Playback ended. Skipped sections do not count as watched.') }}</text><button v-if="activeIndex < course.episodes.length - 1" @click="move(1)">{{ tr('学习下一集 →', 'Next lesson →') }}</button></view>
     <text v-if="storageError" class="watch-storage-error">{{ tr('设备空间不足，本次观看进度未能保存。', 'Not enough device storage to save this watch progress.') }}</text>
     <view class="study-note"><text class="study-note-title">{{ tr('循着原序，慢慢学', 'Take it in sequence') }}</text><text>{{ tr('选集保留原顺序，经典长课可按讲次分段学习。讲座反映录制时的观点，专题与传统调养内容供知识学习。', 'Episodes retain their original order; long classical series have lesson groups. Lectures reflect their recording period and are for learning.') }}</text><text class="progress-note">{{ tr('实际观看达 90% 计为已学 · 拖动进度不会补算 · 仅此设备保存', '90% actually watched marks completion · Seeking adds no credit · Saved on this device') }}</text></view>
    </view>
    <view class="episode-directory">
     <view class="episode-heading"><text class="episode-heading-title">{{ tr('课程目录', 'Episodes') }}</text><text>{{ completedCount }}/{{ course.episodes.length }} {{ tr('已学', 'completed') }}</text></view>
     <view v-if="chapters.length" class="chapter-pills"><button :class="{ selected: !chapter }" @click="selectChapter('')">{{ tr('全部章节', 'All chapters') }}</button><button v-for="item in chapters" :key="item" :class="{ selected: chapter === item }" @click="selectChapter(item)">{{ item }}</button></view>
     <view class="episode-search"><input v-model="query" :placeholder="tr('在本系列中搜索', 'Search this series')" :aria-label="tr('搜索本系列视频', 'Search series episodes')" :maxlength="80" @input="visibleCount = 24" /><button v-if="query" :aria-label="tr('清空搜索', 'Clear search')" @click="query = ''">×</button></view>
     <text v-if="query || chapter" class="episode-result-count">{{ filteredEpisodes.length }} {{ tr('个视频', 'videos') }}</text>
     <view v-for="row in visibleEpisodes" :key="row.episode.id">
      <text v-if="row.showChapter" class="episode-chapter">{{ row.episode.chapter }}</text>
      <button class="episode-row" :class="{ active: activeId === row.episode.id }" :aria-label="row.episode.title" :aria-current="activeId === row.episode.id ? 'true' : 'false'" @click="selectEpisode(row.episode)">
       <view class="episode-poster"><image v-if="connectionStatus === 'online' && !failedPosters[row.episode.id]" :src="poster(row.episode)" mode="aspectFit" lazy-load @error="posterFailed(row.episode.id)" /><text v-else class="episode-placeholder">{{ course.mark }}</text><text class="episode-duration">{{ time(row.episode.duration) }}</text></view>
       <view class="episode-copy"><text class="episode-order">{{ sourceLabel(row.episode) }}</text><text class="episode-title">{{ row.episode.title }}</text><text class="episode-watch-state" :class="{ complete: progress.episodes[row.episode.id]?.completed }">{{ episodeState(row.episode) }}</text></view><text v-if="activeId === row.episode.id" class="episode-current">▶</text>
      </button>
     </view>
     <view v-if="!filteredEpisodes.length" class="no-episode-results">{{ tr('没有找到相关视频，换个关键词试试。', 'No matching episodes. Try another keyword.') }}</view>
     <button v-if="visibleCount < filteredEpisodes.length" class="load-more-episodes" @click="visibleCount += 24">{{ tr('展开更多选集', 'Show more episodes') }} · {{ visibleCount }}/{{ filteredEpisodes.length }} ⌄</button>
    </view>
   </view>
  </template>
  <view v-else class="missing-course"><text>{{ tr('未找到这门课程', 'Series not found') }}</text><button @click="back">{{ tr('返回视频课程', 'Back to the library') }}</button></view>
 </view></view>
</template>

<script>
import AppMeta from '../../components/AppMeta.vue'
import VideoLibraryConnection from '../../components/VideoLibraryConnection.vue'
import LearningVideoPlayer from '../../components/LearningVideoPlayer.vue'
import bundledCatalog from '../../common/learning-catalog.json'
import { localeState, syncPlatformLanguage, tr } from '../../common/i18n.js'
import { VIDEO_CATEGORIES, videoBase, loadVideoLibrary, videoUrl, firstVideoLesson, formatVideoTime, readVideoProgress, recordVideoTick, saveVideoProgress } from '../../common/learning-videos.js'

export default {
 components: { AppMeta, VideoLibraryConnection, LearningVideoPlayer },
 data() { return { catalog: bundledCatalog, courseId: '', activeId: '', progress: readVideoProgress(bundledCatalog), base: videoBase(), connectionStatus: 'connecting', availableIds: [], preparingIds: [], failedIds: [], query: '', chapter: '', visibleCount: 24, failedPosters: {}, resumeAt: 0, playerEpoch: 0, playState: 'idle', playError: false, storageError: false, requestId: 0, lastSavedAt: 0, speedIndex: 1, speeds: [0.75, 1, 1.25, 1.5, 2] } },
 computed: {
  locale() { return localeState.current },
  course() { return this.catalog.courses.find(course => course.id === this.courseId) },
  courseTitle() { return this.locale === 'en-US' ? this.course.titleEn : this.course.title },
  courseDescription() { return this.locale === 'en-US' ? this.course.descriptionEn : this.course.description },
  categoryName() { const category = VIDEO_CATEGORIES.find(item => item.id === this.course.category); return this.locale === 'en-US' ? category.en : category.zh },
  activeIndex() { return this.course ? this.course.episodes.findIndex(episode => episode.id === this.activeId) : -1 },
  activeEpisode() { return this.course?.episodes[this.activeIndex] },
  activeProgress() { return this.progress.episodes[this.activeId] },
  chapters() { return this.course ? [...new Set(this.course.episodes.map(episode => episode.chapter).filter(Boolean))] : [] },
  filteredEpisodes() { const words = this.query.toLowerCase().trim().split(/\s+/).filter(Boolean); return (this.course?.episodes || []).filter(episode => (!this.chapter || episode.chapter === this.chapter) && words.every(word => (episode.title + ' ' + (episode.chapter || '')).toLowerCase().includes(word))) },
  visibleEpisodes() { return this.filteredEpisodes.slice(0, this.visibleCount).map((episode, index, list) => ({ episode, showChapter: episode.chapter && (!index || episode.chapter !== list[index - 1].chapter) })) },
  completedCount() { return this.course ? this.course.episodes.filter(episode => this.progress.episodes[episode.id]?.completed).length : 0 },
  courseReadyCount() { return (this.course?.episodes || []).filter(episode => this.availableIds.includes(episode.id)).length },
  coursePreparingCount() { return (this.course?.episodes || []).filter(episode => this.preparingIds.includes(episode.id)).length },
  activePreparing() { return this.connectionStatus === 'online' && this.preparingIds.includes(this.activeId) },
  canPlay() { return this.connectionStatus === 'online' && this.availableIds.includes(this.activeId) },
  playerKey() { return `${this.activeId}-${this.playerEpoch}` },
  speedLabels() { return this.speeds.map(rate => `${rate}×`) },
  playbackRate() { return this.speeds[this.speedIndex] },
  unavailableTitle() { void this.locale; return this.failedIds.includes(this.activeId) ? tr('本集暂时无法播放，可先学习其他课程', 'This lesson is unavailable. Explore another lesson for now.') : this.canPlay && this.playError ? tr('播放暂时中断，请稍后重试', 'Playback interrupted. Please try again.') : tr('视频准备中', 'Preparing videos') }
 },
 onLoad(options) {
  this.courseId = typeof options.course === 'string' ? options.course : ''
  if (this.course) this.selectEpisode(this.course.episodes.find(episode => episode.id === options.episode) || firstVideoLesson(this.course))
 },
 onShow() { syncPlatformLanguage(); this.progress = readVideoProgress(this.catalog); this.restorePosition(); void this.connect() },
 onHide() { this.pauseAndSave(); this.requestId++ },
 onUnload() { this.pauseAndSave(); this.requestId++ },
 methods: {
  tr, time: formatVideoTime,
  media(episode) { return videoUrl(this.base, episode.id) },
  poster(episode) { return videoUrl(this.base, episode.id, true) },
  posterFailed(id) { this.failedPosters = { ...this.failedPosters, [id]: true } },
  sourceLabel(episode) { if (episode.sourceNumber !== null) return tr('原序 ', 'No. ') + String(episode.sourceNumber).padStart(2, '0'); if (episode.part) return this.locale === 'en-US' ? ({ 上: 'Part 1', 中: 'Part 2', 下: 'Part 3' }[episode.part]) : episode.part + '篇'; return tr('主题课', 'Topic lesson') },
  episodeState(episode) { if (this.failedIds.includes(episode.id)) return tr('暂时无法播放', 'Temporarily unavailable'); if (this.preparingIds.includes(episode.id)) return tr('视频准备中', 'Preparing video'); const record = this.progress.episodes[episode.id]; return record?.completed ? tr('已学完 ✓', 'Completed ✓') : record?.position > 0 ? tr('看到 ', 'Watched to ') + formatVideoTime(record.position) : tr('未开始', 'Not started') },
  restorePosition() { const record = this.progress.episodes[this.activeId]; this.resumeAt = record && !record.completed && record.position < record.duration - 2 ? record.position : 0 },
  selectEpisode(episode) {
   if (!episode || episode.id === this.activeId) return
   this.pauseAndSave(); this.activeId = episode.id; this.restorePosition(); this.playError = false; this.playState = 'idle'
   const index = this.course.episodes.findIndex(item => item.id === episode.id); this.visibleCount = Math.max(this.visibleCount, Math.ceil((index + 1) / 24) * 24)
  },
  selectChapter(value) { this.chapter = value; this.visibleCount = 24 },
  move(direction) { const episode = this.course.episodes[this.activeIndex + direction]; if (episode) { this.query = ''; this.chapter = ''; this.selectEpisode(episode) } },
  changeSpeed(event) { const index = Number(event.detail.value); if (Number.isInteger(index) && index >= 0 && index < this.speeds.length) this.speedIndex = index },
  onProgress(tick) {
   if (tick.id !== this.activeId) return
   this.progress = recordVideoTick(this.progress, tick)
   if (tick.flush || Date.now() - this.lastSavedAt > 5000) this.flushProgress()
  },
  flushProgress() { this.storageError = !saveVideoProgress(this.progress); this.lastSavedAt = Date.now() },
  pauseAndSave() { if (this.$refs.videoPlayer) this.$refs.videoPlayer.pause(); if (Object.keys(this.progress.episodes).length) this.flushProgress() },
  onFailure(id) { if (id === this.activeId) { this.playError = true; this.playState = 'idle'; this.flushProgress() } },
  onEnded(id) { if (id === this.activeId) { this.playState = 'ended'; this.flushProgress() } },
  retry() { this.pauseAndSave(); this.restorePosition(); this.playerEpoch++; this.playError = false; void this.connect() },
  async connect() {
   const request = ++this.requestId; this.base = videoBase(); this.connectionStatus = 'connecting'
   try {
    const result = await loadVideoLibrary(this.base)
    if (request !== this.requestId) return
    if (result.catalog.courses.length) this.catalog = result.catalog
    this.preparingIds = result.preparingEpisodeIds || []; this.failedIds = result.failedEpisodeIds || []; this.availableIds = result.availableEpisodeIds; this.connectionStatus = result.available ? 'online' : 'unmounted'; this.failedPosters = {}
   } catch { if (request === this.requestId) { this.connectionStatus = 'offline'; this.availableIds = [] } }
  },
  back() { uni.navigateBack({ delta: 1, fail() { uni.switchTab({ url: '/pages/learning/learning' }) } }) }
 }
}
</script>

<style scoped>
.video-study-shell { min-height: 100vh; background: #f8f7f2; color: #3f4939; }.video-study-content { max-width: 1180px; margin: 0 auto; padding: 14px 24px 35px; box-sizing: border-box; }
button { font-family: inherit; }button::after { border: 0; }.study-topline { display: flex; align-items: center; justify-content: space-between; gap: 10px; }.back-to-learning { padding: 6px 0; margin: 0; background: transparent; color: #728064; font-size: 13px; line-height: 1.5; }
.series-heading { margin-top: 24px; }.series-kicker { display: block; font-size: 10px; color: #8f957c; letter-spacing: 1.5px; }.series-title { display: block; margin-top: 9px; font-size: 30px; font-weight: 600; color: #3c4d36; }.series-description { display: block; margin-top: 9px; color: #7c8471; font-size: 12px; line-height: 1.8; }
.study-columns { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 30px; align-items: start; }.study-main { min-width: 0; position: sticky; top: 58px; }.episode-directory { min-width: 0; }
.player-unavailable { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 235px; padding: 20px; background: #e8ecdf; border-radius: 15px; box-sizing: border-box; text-align: center; }.unavailable-mark { color: #90a17f; font-size: 44px; }.unavailable-title { margin-top: 10px; font-size: 16px; color: #607056; line-height: 1.7; }.player-unavailable button { margin: 16px 0 0; padding: 8px 14px; font-size: 12px; line-height: 1.5; color: #fff; background: #62795a; border-radius: 12px; }
.playing-info { padding: 20px 0 15px; }.playing-kicker { display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #93977f; letter-spacing: 1px; }.playing-title { display: block; margin-top: 9px; font-size: 20px; font-weight: 600; line-height: 1.6; color: #3d4f37; }.playing-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-top: 10px; font-size: 11px; color: #92957e; }
.player-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 13px 0; border-top: 1px solid #e2e5d6; border-bottom: 1px solid #e2e5d6; }.player-actions button { margin: 0; padding: 7px 13px; background: #ecefe3; color: #637655; font-size: 12px; line-height: 1.5; border-radius: 12px; }.player-actions button[disabled] { color: #bfc2b0; background: #f0f0e8; }.speed-picker { font-size: 11px; color: #788769; padding: 9px; }
.study-note { display: flex; flex-direction: column; gap: 9px; margin-top: 22px; padding: 17px; background: #f0efe6; border-radius: 14px; font-size: 11px; color: #8d917e; line-height: 1.9; }.study-note-title { color: #6d7a60; font-size: 13px; }.progress-note { color: #a0a18e; font-size: 10px; }.watch-storage-error { display: block; margin-top: 10px; color: #ac604d; font-size: 11px; }
.episode-heading { display: flex; align-items: center; justify-content: space-between; color: #949981; font-size: 10px; }.episode-heading-title { font-size: 18px; color: #56694a; font-weight: 600; }.episode-search { display: flex; align-items: center; gap: 10px; margin-top: 14px; height: 39px; border: 1px solid #e1e4d4; background: #fffefa; border-radius: 9px; padding: 0 12px; }.episode-search input { flex: 1; min-width: 0; font-size: 11px; }.episode-search button { background: transparent; margin: 0; padding: 4px; font-size: 21px; color: #88937b; line-height: 1.3; }.episode-result-count { display: block; margin-top: 10px; font-size: 10px; color: #879378; }
.chapter-pills { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }.chapter-pills button { margin: 0; padding: 6px 9px; color: #7f896e; background: #eeeee4; font-size: 10px; line-height: 1.5; border-radius: 6px; }.chapter-pills .selected { background: #637655; color: #fff; }.episode-chapter { display: block; margin: 20px 0 5px; font-size: 12px; color: #697e58; letter-spacing: 1px; }
.episode-row { display: flex; gap: 12px; align-items: center; width: 100%; box-sizing: border-box; margin: 9px 0 0; padding: 10px; border: 1px solid transparent; border-bottom-color: #e9ebde; border-radius: 9px; background: transparent; text-align: left; line-height: 1.5; }.episode-row.active { border: 1px solid #cbd7b9; background: #edf2e5; }.episode-poster { position: relative; width: 97px; height: 64px; flex-shrink: 0; border-radius: 6px; background: #dee6d4; overflow: hidden; }.episode-poster image { width: 100%; height: 100%; }.episode-placeholder { display: flex; height: 100%; align-items: center; justify-content: center; font-family: 'Songti SC', 'STSong', serif; font-size: 30px; color: #9aa788; }.episode-duration { position: absolute; right: 3px; bottom: 3px; color: white; background: #293c2ac4; border-radius: 3px; padding: 1px 4px; font-size: 8px; }
.episode-copy { display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 4px; }.episode-order { color: #98a086; font-size: 9px; }.episode-title { color: #526547; font-size: 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }.episode-watch-state { color: #a5a68f; font-size: 9px; }.episode-watch-state.complete { color: #76955e; }.episode-current { flex-shrink: 0; font-size: 10px; color: #7e9768; }
.load-more-episodes { width: 100%; padding: 12px; margin: 14px 0 0; background: #eeefe4; color: #738363; font-size: 11px; line-height: 1.6; border-radius: 12px; }.no-episode-results { padding: 30px 10px; font-size: 12px; color: #8f987f; text-align: center; }.ended-message { margin-top: 15px; padding: 14px; background: #edf1e4; color: #70835c; font-size: 12px; line-height: 1.7; border-radius: 9px; }.ended-message button { padding: 7px 0 0; margin: 0; background: transparent; color: #5e784e; font-size: 12px; text-align: left; line-height: 1.5; }.missing-course { padding: 40px 0; color: #7d8a6d; text-align: center; }.missing-course button { margin-top: 20px; font-size: 13px; color: #617853; background: #e8eddf; }
@media screen and (max-width: 800px) { .study-columns { grid-template-columns: minmax(0, 1fr); gap: 28px; }.study-main { position: static; }.video-study-content { max-width: 640px; padding: 12px 18px 28px; }.series-title { font-size: 27px; }.series-heading { margin-top: 17px; }.episode-poster { width: 108px; height: 72px; }.episode-title { font-size: 12px; }.playing-title { font-size: 18px; } }
@media screen and (max-width: 360px) { .video-study-content { padding-left: 13px; padding-right: 13px; }.back-to-learning { font-size: 11px; }.episode-poster { width: 88px; height: 62px; }.episode-row { padding: 9px; gap: 9px; } }
</style>
