import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import * as videos from '../common/learning-videos.js'

const build = new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const catalog = JSON.parse(readFileSync(new URL('../common/learning-catalog.json', import.meta.url), 'utf8'))
const ready = existsSync(new URL('pages/learning/player.js', build))
const required = process.env.WELLNESS_MP_BUILD_QA === '1'

function runtime(locale = 'zh-CN', storage = new Map()) {
 let now = 10000, paused = 0
 const navigation = [], titles = []
 const platform = {
  getStorageSync: key => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  navigateTo: options => navigation.push(options.url),
  switchTab: options => navigation.push(options.url),
  navigateBack: () => navigation.push('back'),
  setNavigationBarTitle: options => titles.push(options.title),
  createVideoContext: () => ({ pause() { paused++ }, playbackRate() {} })
 }
 globalThis.uni = platform
 const vendor = {
  index: platform, _export_sfc: (definition, properties) => Object.assign(definition, Object.fromEntries(properties)),
  e: (...parts) => Object.assign({}, ...parts), t: value => String(value ?? ''),
  f: (values, render) => Array.from(values, render), o: value => value, p: value => value, n: value => value, sr: value => value
 }
 const i18n = { localeState: { current: locale }, tr: (zh, en) => locale === 'en-US' ? en : zh, syncPlatformLanguage() {} }
 function load(path, props = {}) {
  let definition
  runInNewContext(readFileSync(new URL(path, build), 'utf8'), {
   require(name) {
    if (name.endsWith('/vendor.js')) return vendor
    if (name.endsWith('/learning-catalog.js')) return { bundledCatalog: catalog }
    if (name.endsWith('/i18n.js')) return i18n
    if (name.endsWith('/learning-videos.js')) return {
     ...videos, videoBase: () => 'http://localhost:18086',
     loadVideoLibrary: async () => ({ catalog, available: true, availableEpisodeIds: catalog.courses.flatMap(course => course.episodes.map(episode => episode.id)) })
    }
    throw new Error(`Unexpected build dependency: ${name}`)
   },
   wx: { createPage: page => { definition = page }, createComponent: component => { definition = component } },
   Date: class extends Date { static now() { return now } },
   getCurrentPages: () => [{}, {}]
  })
  const state = { ...props, ...(definition.data?.call(props) || {}), $refs: {}, $emit() {}, $nextTick: callback => callback() }
  for (const [key, method] of Object.entries(definition.methods || {})) state[key] = method.bind(state)
  for (const [key, getter] of Object.entries(definition.computed || {})) Object.defineProperty(state, key, { get: () => getter.call(state) })
  return {
   state, route: options => definition.onLoad?.call(state, options),
   show: () => definition.onShow?.call(state),
   hide: () => definition.onHide?.call(state),
   back: () => definition.onBackPress?.call(state),
   render: () => definition.render.call(state, state, [], state, {}, state, state)
  }
 }
 return { load, storage, navigation, titles, advance(ms) { now += ms }, paused: () => paused }
}

function textValues(value) {
 if (typeof value === 'string') return [value]
 return value && typeof value === 'object' ? Object.values(value).flatMap(textValues) : []
}

test('Compiled learning opens on videos, keeps paths optional and collapses them again on re-entry', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { load } = runtime(locale)
  const { state, render } = load('components/LearningLibrary.js', { stageId: '' })
  const description = locale === 'en-US' ? state.stages[0].descriptionEn : state.stages[0].description
  assert.equal(state.pathsExpanded, false)
  assert.ok(!textValues(render()).includes(description), 'Path cards start hidden')
  assert.ok(textValues(render()).includes(state.courseTitle(state.catalog.courses[0])), 'Video courses render immediately')
  state.query = '黄帝'; state.categoriesOpen = true
  const results = state.results.map(item => item.course.id).join(',')
  state.togglePaths()
  assert.equal(state.pathsExpanded, true)
  assert.equal(state.categoriesOpen, false)
  for (const stage of state.stages) assert.ok(textValues(render()).includes(locale === 'en-US' ? stage.en : stage.zh))
  assert.ok(!textValues(render()).includes(description), 'Expanded paths stay compact; the full description belongs on the stage page')
  assert.equal(state.results.map(item => item.course.id).join(','), results)
  state.togglePaths()
  assert.equal(state.pathsExpanded, false)
  assert.ok(!textValues(render()).includes(description))
  state.connect = async () => {}
  state.activate(); state.togglePaths(); state.activate()
  assert.equal(state.pathsExpanded, true, 'Repeated visible activation keeps an intentional expansion')
  state.deactivate(); state.activate()
  assert.equal(state.pathsExpanded, false)
  assert.equal(state.query, '黄帝')
  assert.equal(state.results.map(item => item.course.id).join(','), results)
 }
})

test('Compiled learning history resumes actual watched lessons without altering saved coverage or catalog filters', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const course = catalog.courses[0], [first, second] = course.episodes
  const saved = { version: 1, lastEpisodeId: second.id, episodes: {
   [first.id]: { position: 75, duration: first.duration, ranges: [[0, 60]], updatedAt: 100 },
   [second.id]: { position: 42, duration: second.duration, ranges: [[0, 30]], updatedAt: 200 },
   'missing-episode': { position: 10, duration: 30, ranges: [[0, 30]], updatedAt: 999 }
  } }
  const storage = new Map([[videos.VIDEO_PROGRESS_KEY, saved]]), before = JSON.stringify(saved)
  const { load, navigation } = runtime(locale, storage)
  const { state, render } = load('components/LearningLibrary.js', { stageId: '' })
  state.query = '黄帝'; state.categoriesOpen = true
  assert.equal(state.historyOpen, false)
  assert.ok(!textValues(render()).includes(locale === 'zh-CN' ? '最近学习' : 'Recently watched'))
  state.openHistory()
  assert.equal(state.categoriesOpen, false); assert.equal(state.historyOpen, true)
  assert.equal(state.watchHistory.length, 2); assert.equal(state.watchHistory[0].episode.id, second.id)
  assert.equal(state.watchedMinutes, 1); assert.equal(state.completedVideos, 0)
  assert.ok(textValues(render()).includes(second.title))
  assert.equal(JSON.stringify(storage.get(videos.VIDEO_PROGRESS_KEY)), before)
  state.openCourse(state.resume.course, state.resume.episode)
  assert.equal(navigation.at(-1), `/pages/learning/player?course=${course.id}&episode=${second.id}`)
  assert.equal(state.historyOpen, false); assert.equal(state.query, '黄帝')
  state.openHistory(); state.deactivate(); assert.equal(state.historyOpen, false)
  assert.equal(JSON.stringify(storage.get(videos.VIDEO_PROGRESS_KEY)), before)
 }
})

test('Compiled empty learning history keeps a first lesson and closes before navigating', { skip: !ready }, () => {
 const { load, navigation } = runtime()
 const { state, render } = load('components/LearningLibrary.js', { stageId: '' })
 state.openHistory(); assert.equal(state.watchHistory.length, 0)
 assert.ok(textValues(render()).includes('第一课，从这里开始'))
 assert.equal(state.closeOverlays(), true); assert.equal(state.closeOverlays(), false)
 state.openHistory(); state.openCourse(state.featured.course, state.featured.episode)
 assert.ok(navigation.at(-1).includes(state.featured.episode.id)); assert.equal(state.historyOpen, false)
})

test('Profile learning-history page stays empty without playback and reads real progress without writing it', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { load, storage, navigation } = runtime(locale)
  const page = load('pages/learning/history.js')
  page.show()
  assert.equal(page.state.history.length, 0)
  assert.ok(textValues(page.render()).includes(locale === 'zh-CN' ? '还没有学习记录' : 'No learning history yet'))
  assert.equal(storage.has(videos.VIDEO_PROGRESS_KEY), false)
  assert.ok(textValues(page.render()).includes(locale === 'zh-CN' ? '第一课，从这里开始' : 'A good place to begin'))
  page.state.openLesson(page.state.featured)
  const firstLesson = videos.firstVideoLesson(catalog.courses[0])
  assert.equal(navigation.at(-1), `/pages/learning/player?course=${catalog.courses[0].id}&episode=${firstLesson.id}`)
  assert.equal(storage.has(videos.VIDEO_PROGRESS_KEY), false, 'Offering the first lesson never fabricates viewing history')
  page.state.browse()
  assert.equal(navigation.at(-1), '/pages/learning/learning')
  const course = catalog.courses[0], [first, second] = course.episodes
  const saved = { version: 1, lastEpisodeId: second.id, episodes: {
   [first.id]: { position: first.duration, duration: first.duration, ranges: [[0, first.duration]], updatedAt: 100 },
   [second.id]: { position: 42, duration: second.duration, ranges: [[0, 30]], updatedAt: 200 },
   'missing-video': { position: 30, duration: 100, ranges: [[0, 30]], updatedAt: 999 }
  } }
  storage.set(videos.VIDEO_PROGRESS_KEY, saved)
  const before = JSON.stringify(saved)
  page.show()
  assert.deepEqual(Array.from(page.state.history, item => item.episode.id), [second.id, first.id])
  assert.equal(page.state.completed, 1)
  assert.equal(page.state.minutes, Math.floor((first.duration + 30) / 60))
  assert.ok(textValues(page.render()).includes(second.title))
  assert.ok(!textValues(page.render()).includes('missing-video'))
  page.state.resume(page.state.history[0])
  assert.equal(navigation.at(-1), `/pages/learning/player?course=${course.id}&episode=${second.id}`)
  page.state.back(); assert.equal(navigation.at(-1), 'back')
  assert.equal(JSON.stringify(storage.get(videos.VIDEO_PROGRESS_KEY)), before)
 }
})

test('Profile and video-library history offer the same saved lesson and resume time', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const course = catalog.courses[0], [first, second] = course.episodes
  // lastEpisodeId is authoritative even when an older row has a later timestamp.
  const saved = { version: 1, lastEpisodeId: second.id, episodes: {
   [first.id]: { position: 75, duration: first.duration, ranges: [[0, 60]], updatedAt: 300 },
   [second.id]: { position: 42, duration: second.duration, ranges: [[0, 30]], updatedAt: 200 }
  } }
  const storage = new Map([[videos.VIDEO_PROGRESS_KEY, saved]]), before = JSON.stringify(saved)
  const { load, navigation } = runtime(locale, storage)
  const library = load('components/LearningLibrary.js', { stageId: '' }).state
  library.openHistory()
  const page = load('pages/learning/history.js'); page.show()
  assert.equal(page.state.continueLesson.episode.id, library.featured.episode.id)
  const rendered = textValues(page.render())
  assert.ok(rendered.includes(locale === 'zh-CN' ? '接着上次，继续学习' : 'Pick up where you left off'))
  assert.ok(rendered.some(text => text.includes('0:42')))
  page.state.resume(page.state.continueLesson)
  const target = navigation.at(-1)
  library.openCourse(library.featured.course, library.featured.episode)
  assert.equal(navigation.at(-1), target)
  assert.equal(JSON.stringify(storage.get(videos.VIDEO_PROGRESS_KEY)), before)
  const player = load('pages/learning/player.js')
  player.route({ course: course.id, episode: second.id })
  assert.equal(player.state.resumeAt, 42)
  assert.equal(videos.watchedSeconds(storage.get(videos.VIDEO_PROGRESS_KEY).episodes[second.id]), 30)
  storage.set(videos.VIDEO_PROGRESS_KEY, { ...saved, lastEpisodeId: 'removed-video' })
  page.show()
  assert.equal(page.state.continueLesson.episode.id, first.id, 'Missing pointer falls back to recent valid history')
  storage.delete(videos.VIDEO_PROGRESS_KEY); page.show()
  assert.equal(page.state.continueLesson, null)
  assert.ok(!textValues(page.render()).includes('Pick up where you left off'))
 }
})

test('Compiled learning catalog opens stage routes without losing homepage filters', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { load, navigation } = runtime(locale)
  const { state, render } = load('components/LearningLibrary.js', { stageId: '' })
  assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '视频课程' : 'Video library'))
  state.selectCategory('practice')
  assert.ok(state.results.length > 0 && state.results.every(item => item.course.category === 'practice'))
  state.openStage('classics')
  assert.equal(navigation.at(-1), '/pages/learning/stage?stage=classics')
  assert.equal(state.category, 'practice')
  assert.ok(state.results.every(item => item.course.category === 'practice'))
  state.openStage('missing')
  assert.equal(navigation.length, 1)
  state.selectCategory('all'); state.query = '倪海厦'
  assert.equal(state.results.length, 5)
  state.query = 'zzzz-no-match'
  assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '还没有找到相关视频' : 'No matching videos'))
 }
})

test('Compiled stage lists keep every course within the selected path when filtering and clearing', { skip: !ready }, () => {
 for (const locale of ['zh-CN', 'en-US']) for (const [stageId, count] of [['foundations', 4], ['everyday', 20], ['classics', 4], ['further', 9]]) {
  const { load, titles } = runtime(locale)
  const { state, render } = load('components/LearningLibrary.js', { stageId })
  assert.equal(state.results.length, count)
  assert.ok(state.results.every(item => item.course.stage === stageId))
  state.readyIds = catalog.courses.filter(course => course.stage !== stageId).flatMap(course => course.episodes.map(episode => episode.id))
  state.preparingIds = catalog.courses.filter(course => course.stage === stageId).flatMap(course => course.episodes.map(episode => episode.id))
  assert.equal(state.scopedAvailability.ready, 0, 'Other paths never count toward readiness here')
  assert.ok(state.scopedAvailability.preparing > 0)
  assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '本阶段课程' : 'Series in this path'))
  state.updateNavigationTitle()
  assert.equal(titles.at(-1), state.stageTitle)
  const category = state.availableCategories.at(-1).id
  state.categoriesOpen = true; state.selectCategory(category)
  assert.equal(state.categoriesOpen, false)
  assert.ok(state.results.length > 0 && state.results.every(item => item.course.stage === stageId && item.course.category === category))
  state.selectCategory('missing')
  assert.equal(state.category, category)
  state.query = 'zzzz-no-match'
  assert.equal(state.results.length, 0)
  state.resetFilters()
  assert.equal(state.results.length, count)
  assert.equal(state.stage, stageId)
 }
})

test('Compiled path routing rejects invalid paths and page hooks preserve filters while closing menus', { skip: !ready }, () => {
 const { load, navigation } = runtime()
 for (const path of ['pages/learning/learning.js', 'pages/learning/stage.js']) {
  const page = load(path)
  if (path.endsWith('/stage.js')) {
   for (const stage of [undefined, 'missing']) {
    page.route({ stage })
    assert.equal(page.state.validStage, false)
    assert.ok(textValues(page.render()).includes('未找到这个学习阶段'))
   }
   page.route({ stage: 'foundations' })
   assert.equal(page.state.validStage, true)
   page.state.back()
   assert.equal(navigation.at(-1), '/pages/learning/learning')
  }
  const library = load('components/LearningLibrary.js', { stageId: page.state.stageId || '' }).state
  page.state.$refs.library = library
  let loads = 0
  library.connect = () => { loads++ }
  library.query = '黄帝'; library.categoriesOpen = true
  assert.equal(page.back(), true)
  assert.equal(page.back(), false)
  page.show(); page.show()
  assert.equal(loads, 1, 'A visible page does not fetch twice')
  library.categoriesOpen = true
  const oldRequest = library.requestId
  page.hide()
  assert.equal(library.visible, false)
  assert.equal(library.categoriesOpen, false)
  assert.ok(library.requestId > oldRequest, 'Hidden pages ignore stale catalog responses')
  page.show()
  assert.equal(loads, 2)
  assert.equal(library.query, '黄帝')
 }
})

test('Compiled episode page keeps chapter boundaries, real poster/video URLs and missing-route fallback', { skip: !ready }, () => {
 const course = catalog.courses.find(item => item.id === 'neijing-ni')
 for (const locale of ['zh-CN', 'en-US']) {
  const { load } = runtime(locale)
  const { state, route, render } = load('pages/learning/player.js')
  route({ course: course.id })
  state.connectionStatus = 'online'; state.availableIds = course.episodes.map(episode => episode.id)
  assert.equal(state.canPlay, true)
  const text = textValues(render())
  assert.ok(text.includes(videos.videoUrl(state.base, state.activeId)))
  assert.ok(text.includes(videos.videoUrl(state.base, state.activeId, true)))
  assert.equal(state.chapters.length, 9)
  for (const chapter of state.chapters) {
   state.selectChapter(chapter)
   assert.ok(state.visibleEpisodes.length > 0 && state.visibleEpisodes.every(row => row.episode.chapter === chapter))
   assert.doesNotThrow(render)
  }
  const first = state.activeId
  state.move(1)
  assert.notEqual(state.activeId, first)
  assert.equal(state.chapter, '')
  assert.equal(Object.keys(state.progress.episodes).length, 0, 'Selecting an episode creates no watch credit')
  state.courseId = 'missing-course'
  assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '未找到这门课程' : 'Series not found'))
 }
})

test('Compiled episode availability describes the selected series rather than unrelated ready videos', { skip: !ready }, () => {
 const course = catalog.courses.find(item => item.id === 'neijing-ni')
 for (const locale of ['zh-CN', 'en-US']) {
  const { load } = runtime(locale)
  const { state, route, render } = load('pages/learning/player.js')
  route({ course: course.id })
  state.connectionStatus = 'online'
  state.availableIds = catalog.courses.filter(item => item.id !== course.id).flatMap(item => item.episodes.map(episode => episode.id))
  state.preparingIds = course.episodes.map(episode => episode.id)
  assert.equal(state.courseReadyCount, 0)
  assert.equal(state.coursePreparingCount, course.episodes.length)
  assert.equal(state.canPlay, false)
  assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '刷新状态' : 'Check availability'))
  const banner = load('components/VideoLibraryConnection.js', { status: 'online', scope: 'course', ready: state.courseReadyCount, preparing: state.coursePreparingCount }).state
  assert.equal(banner.statusText, locale === 'zh-CN' ? '本系列视频准备中，请稍后再来。' : 'This series is being prepared. Please check back later.')
  state.availableIds.push(state.activeId)
  state.preparingIds = state.preparingIds.filter(id => id !== state.activeId)
  assert.equal(state.courseReadyCount, 1)
  assert.equal(state.canPlay, true)
  banner.ready = state.courseReadyCount; banner.preparing = state.coursePreparingCount
  assert.ok(banner.statusText.includes(locale === 'zh-CN' ? '本系列部分视频准备中' : 'Some lessons in this series are being prepared'))
  banner.scope = 'path'; banner.ready = 0
  assert.equal(banner.statusText, locale === 'zh-CN' ? '本阶段视频准备中，请稍后再来。' : 'This learning path is being prepared. Please check back later.')
 }
})

test('Compiled native video events save actual coverage on hide, resume and reject seek completion', { skip: !ready }, () => {
 const env = runtime(), course = catalog.courses[0], episode = course.episodes[0]
 const page = env.load('pages/learning/player.js')
 page.route({ course: course.id, episode: episode.id })
 const component = env.load('components/LearningVideoPlayer.js', { episode, initialTime: 0, rate: 1 })
 const player = component.state
 page.state.$refs.videoPlayer = player
 player.$emit = (name, value) => { if (name === 'progress') page.state.onProgress(value); if (name === 'ended') page.state.onEnded(value) }
 player.onPlay()
 for (let second = 1; second <= 5; second++) {
  env.advance(1000); player.onTick({ detail: { currentTime: second, duration: episode.duration } })
 }
 page.hide()
 assert.equal(env.paused(), 1)
 const saved = env.storage.get(videos.VIDEO_PROGRESS_KEY)
 assert.equal(saved.episodes[episode.id].position, 5)
 assert.equal(videos.watchedSeconds(saved.episodes[episode.id]), 5)
 const reopened = env.load('pages/learning/player.js')
 reopened.route({ course: course.id, episode: episode.id })
 assert.equal(reopened.state.resumeAt, 5)
 player.onPlay(); env.advance(250)
 player.onTick({ detail: { currentTime: episode.duration - 0.1, duration: episode.duration } })
 player.onEnded()
 assert.equal(page.state.playState, 'ended')
 assert.equal(page.state.activeProgress.completed, false)
 assert.equal(videos.watchedSeconds(page.state.activeProgress), 5)
})

test('Required learning renderer checks have fresh compiled pages and video component', () => {
 if (required) for (const [path, source] of [
  ['pages/learning/learning.js', 'pages/learning/learning.vue'],
  ['pages/learning/stage.js', 'pages/learning/stage.vue'],
  ['pages/learning/player.js', 'pages/learning/player.vue'],
  ['pages/learning/history.js', 'pages/learning/history.vue'],
  ['components/LearningLibrary.js', 'components/LearningLibrary.vue'],
  ['components/VideoLibraryConnection.js', 'components/VideoLibraryConnection.vue'],
  ['components/LearningVideoPlayer.js', 'components/LearningVideoPlayer.vue'],
  ['learning-catalog.js', 'common/learning-catalog.json']
 ]) {
  const compiled = new URL(path, build)
  assert.ok(existsSync(compiled), path)
  assert.ok(statSync(compiled).mtimeMs >= statSync(new URL('../' + source, import.meta.url)).mtimeMs, `Stale build: ${path}`)
 }
})
