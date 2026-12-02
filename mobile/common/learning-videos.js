// Video transport and device-local watch state stay independent of accounts.
export const VIDEO_PROGRESS_KEY = 'shunhe_learning_video_progress_v1'
export const VIDEO_BASE_KEY = 'shunhe_learning_video_base_v1'
export const VIDEO_COLLECTION = 'yangsheng-v1'
export const VIDEO_CATEGORIES = [
	{ id: 'all', zh: '全部', en: 'All' },
	{ id: 'basics', zh: '中医入门', en: 'Foundations' },
	{ id: 'daily', zh: '日常养生', en: 'Daily wellness' },
	{ id: 'diet', zh: '饮食药膳', en: 'Food traditions' },
	{ id: 'practice', zh: '运动与调养', en: 'Movement and practice' },
	{ id: 'classics', zh: '经典研读', en: 'Classical study' },
	{ id: 'topics', zh: '专题研习', en: 'Specialist topics' },
	{ id: 'herbs', zh: '本草知识', en: 'Herbs' },
	{ id: 'meridians', zh: '经络穴位', en: 'Meridians' },
	{ id: 'stories', zh: '中医与文化', en: 'History and culture' }
]

export const VIDEO_LEARNING_STAGES = [
 { id: 'foundations', zh: '入门识理', en: 'Build a foundation', description: '从内经通识到八纲辨证', descriptionEn: 'Core concepts and diagnosis' },
 { id: 'everyday', zh: '日常养护', en: 'Everyday wellness', description: '起居、饮食、运动与传统调养', descriptionEn: 'Routines, food and movement' },
 { id: 'classics', zh: '经典研读', en: 'Study the classics', description: '内经 → 本草 → 伤寒 → 金匮', descriptionEn: 'Four classical lecture series' },
 { id: 'further', zh: '专题拓展', en: 'Explore further', description: '专题学术讲座与中医文化', descriptionEn: 'Specialist topics and culture' }
]

const videoId = value => typeof value === 'string' && /^v-[0-9a-f]{20}$/.test(value)
const finite = value => typeof value === 'number' && Number.isFinite(value)
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export function normalizeVideoBase(value) {
	if (typeof value !== 'string') return null
	const match = /^(https?):\/\/([a-zA-Z0-9.-]+)(?::(\d{1,5}))?\/?$/.exec(value.trim())
	if (!match) return null
	const [, protocol, rawHost, port] = match, host = rawHost.toLowerCase()
	if (port && (+port < 1 || +port > 65535)) return null
	if (/^[\d.]+$/.test(host) && (host.split('.').length !== 4 || host.split('.').some(part => !/^\d{1,3}$/.test(part) || +part > 255))) return null
	const local = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local') || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
	if (protocol === 'http' && !local) return null
	if (host.includes('..') || host.startsWith('.') || host.endsWith('.')) return null
	return `${protocol}://${host}${port ? ':' + port : ''}`
}

export function defaultVideoBase() {
	if (typeof location !== 'undefined' && location.protocol === 'http:' && normalizeVideoBase(location.origin)) {
		return location.port === '18086' ? location.origin : `http://${location.hostname}:18085`
	}
	return 'https://health.linkwise.site'
}

export function videoBase() {
	try { return normalizeVideoBase(uni.getStorageSync(VIDEO_BASE_KEY)) || defaultVideoBase() } catch { return defaultVideoBase() }
}

export function saveVideoBase(value) {
	const base = value === '' ? defaultVideoBase() : normalizeVideoBase(value)
	if (!base) throw new Error('Invalid video library address')
	if (value === '') uni.removeStorageSync(VIDEO_BASE_KEY)
	else uni.setStorageSync(VIDEO_BASE_KEY, base)
	return base
}

export function validateVideoCatalog(value) {
	if (!value || value.version !== 1 || !Array.isArray(value.courses) || value.courses.length > 200) throw new Error('Invalid catalog')
	const courseIds = new Set(), episodeIds = new Set()
	for (const course of value.courses) {
		if (!course || !/^[a-z0-9-]{1,64}$/.test(course.id) || courseIds.has(course.id) || !VIDEO_CATEGORIES.some(category => category.id !== 'all' && category.id === course.category) ||
			!['title', 'titleEn', 'description', 'descriptionEn', 'mark', 'language'].every(key => typeof course[key] === 'string' && course[key].length <= 500) ||
			!Array.isArray(course.episodes) || course.episodes.length > 5000) throw new Error('Invalid course')
		courseIds.add(course.id)
		for (const episode of course.episodes) {
			if (!episode || !videoId(episode.id) || episodeIds.has(episode.id) || typeof episode.title !== 'string' || !episode.title || episode.title.length > 500 ||
				(episode.sourceNumber !== null && (!Number.isInteger(episode.sourceNumber) || episode.sourceNumber < 0)) ||
				(episode.duration !== undefined && (!finite(episode.duration) || episode.duration <= 0 || episode.duration > 86400))) throw new Error('Invalid episode')
			episodeIds.add(episode.id)
		}
	}
	return value
}

export function loadVideoLibrary(base = videoBase()) {
	const origin = normalizeVideoBase(base)
	if (!origin) return Promise.reject(new Error('Invalid video address'))
	return new Promise((resolve, reject) => uni.request({
		url: `${origin}/learning-api/catalog`, method: 'GET', timeout: 7000,
		success(response) {
			try {
				const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
				if (response.statusCode !== 200 || data?.service !== 'wellness-learning-videos' || typeof data.available !== 'boolean' || !Array.isArray(data.availableEpisodeIds) || !data.availableEpisodeIds.every(videoId)) throw new Error('Video library unavailable')
				if (data.catalog?.collection !== VIDEO_COLLECTION) throw new Error('Video collection update is pending')
				const preparingEpisodeIds = data.preparingEpisodeIds || [], failedEpisodeIds = data.failedEpisodeIds || []
				if (![preparingEpisodeIds, failedEpisodeIds].every(ids => Array.isArray(ids) && ids.every(videoId))) throw new Error('Invalid video readiness')
				resolve({ base: origin, catalog: validateVideoCatalog(data.catalog), available: data.available, availableEpisodeIds: data.availableEpisodeIds, preparingEpisodeIds, failedEpisodeIds })
			} catch (error) { reject(error) }
		},
		fail() { reject(new Error('Could not connect to the video library')) }
	}))
}

export function videoUrl(base, episodeId, poster = false) {
	const origin = normalizeVideoBase(base)
	if (!origin || !videoId(episodeId)) return ''
	return `${origin}/${poster ? 'learning-posters' : 'learning-media'}/${episodeId}.${poster ? 'jpg' : 'mp4'}`
}

export function formatVideoTime(seconds) {
	if (!finite(seconds) || seconds <= 0) return '--:--'
	const total = Math.floor(seconds), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60
	return `${hours ? hours + ':' : ''}${hours ? String(minutes).padStart(2, '0') : minutes}:${String(total % 60).padStart(2, '0')}`
}

export function firstVideoLesson(course) {
 return course?.episodes?.find(episode => episode.contentKind !== 'disc-menu') || course?.episodes?.[0] || null
}

export function courseSeconds(course) {
	return course.episodes.reduce((total, episode) => total + (episode.duration || 0), 0)
}

export function filterVideoCourses(catalog, category, query, stage = 'all') {
	const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
	return catalog.courses.filter(course => (category === 'all' || course.category === category) && (stage === 'all' || course.stage === stage)).map(course => {
		const courseText = [course.title, course.titleEn, course.description, course.descriptionEn, course.language, course.teacher].join(' ').toLowerCase()
		const matches = course.episodes.filter(episode => words.every(word => (courseText + ' ' + episode.title + ' ' + (episode.chapter || '')).toLowerCase().includes(word)))
		return { course, matches }
	}).filter(item => item.matches.length > 0)
}

export function emptyVideoProgress() { return { version: 1, lastEpisodeId: '', episodes: {} } }

export function mergeWatchRanges(ranges, duration) {
	const sorted = ranges.filter(range => Array.isArray(range) && range.length === 2 && range.every(finite) && range[1] > range[0])
		.map(([a, b]) => [clamp(a, 0, duration), clamp(b, 0, duration)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])
	const merged = []
	for (const [start, end] of sorted) {
		const last = merged[merged.length - 1]
		if (last && start <= last[1] + 0.25) last[1] = Math.max(last[1], end)
		else merged.push([start, end])
	}
	return merged.slice(-256)
}

export function watchedSeconds(record) { return record ? record.ranges.reduce((total, [a, b]) => total + b - a, 0) : 0 }

export function videoWatchHistory(catalog, progress) {
	return catalog.courses.flatMap(course => course.episodes
		.filter(episode => progress.episodes[episode.id])
		.map(episode => ({ course, episode, record: progress.episodes[episode.id] })))
		.sort((a, b) => b.record.updatedAt - a.record.updatedAt)
}

export function readVideoProgress(catalog) {
	const result = emptyVideoProgress()
	let stored
	try { stored = uni.getStorageSync(VIDEO_PROGRESS_KEY); if (typeof stored === 'string') stored = JSON.parse(stored) } catch { return result }
	if (!stored || stored.version !== 1 || !stored.episodes || typeof stored.episodes !== 'object') return result
	for (const course of catalog.courses) for (const episode of course.episodes) {
		const record = stored.episodes[episode.id]
		if (!record || !finite(record.position) || !finite(record.duration) || record.duration <= 0 || !Array.isArray(record.ranges)) continue
		const duration = episode.duration || clamp(record.duration, 1, 86400), ranges = mergeWatchRanges(record.ranges, duration)
		result.episodes[episode.id] = { position: clamp(record.position, 0, duration), duration, ranges, completed: watchedSeconds({ ranges }) >= duration * 0.9, updatedAt: finite(record.updatedAt) ? record.updatedAt : 0 }
	}
	if (result.episodes[stored.lastEpisodeId]) result.lastEpisodeId = stored.lastEpisodeId
	return result
}

export function recordVideoTick(progress, tick) {
	if (!videoId(tick.id) || !finite(tick.position) || !finite(tick.duration) || tick.duration <= 0 || tick.duration > 86400) return progress
	const old = progress.episodes[tick.id]
	if (!old && !tick.playing) return progress
	const position = clamp(tick.position, 0, tick.duration), ranges = [...(old?.ranges || [])]
	const delta = position - tick.previousPosition, elapsed = tick.elapsedMs / 1000, rate = clamp(finite(tick.rate) ? tick.rate : 1, 0.5, 2)
	// A seek is a new resume position, never evidence that skipped content was watched.
	if (tick.playing && finite(tick.previousPosition) && finite(elapsed) && elapsed > 0 && elapsed <= 15 && delta > 0 && delta <= elapsed * rate + 0.75) ranges.push([tick.previousPosition, position])
	const merged = mergeWatchRanges(ranges, tick.duration)
	const record = { position, duration: tick.duration, ranges: merged, completed: watchedSeconds({ ranges: merged }) >= tick.duration * 0.9, updatedAt: Date.now() }
	return { version: 1, lastEpisodeId: tick.id, episodes: { ...progress.episodes, [tick.id]: record } }
}

export function saveVideoProgress(progress) {
	try { uni.setStorageSync(VIDEO_PROGRESS_KEY, progress); return true } catch { return false }
}

export function findVideo(catalog, id) {
	for (const course of catalog.courses) { const episode = course.episodes.find(item => item.id === id); if (episode) return { course, episode } }
	return null
}

export function courseWatchPercent(course, progress) {
	const duration = courseSeconds(course)
	return duration ? Math.min(100, Math.floor(course.episodes.reduce((total, episode) => total + watchedSeconds(progress.episodes[episode.id]), 0) / duration * 100)) : 0
}
