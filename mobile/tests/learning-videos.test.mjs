import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { normalizeVideoBase, defaultVideoBase, loadVideoLibrary, videoUrl, formatVideoTime, validateVideoCatalog, filterVideoCourses, emptyVideoProgress, recordVideoTick, readVideoProgress, saveVideoProgress, VIDEO_PROGRESS_KEY, firstVideoLesson } from '../common/learning-videos.js'

const catalog = JSON.parse(readFileSync(new URL('../common/learning-catalog.json', import.meta.url), 'utf8'))
const id = catalog.courses[0].episodes[0].id

test('Video clients share the business entry point; explicit media-only previews stay local', () => {
 const previous = globalThis.location
 try {
  for (const port of ['5173', '18085']) {
   globalThis.location = { protocol: 'http:', hostname: '127.0.0.1', port, origin: `http://127.0.0.1:${port}` }
   assert.equal(defaultVideoBase(), 'http://127.0.0.1:18085')
  }
  globalThis.location = { protocol: 'http:', hostname: '127.0.0.1', port: '18086', origin: 'http://127.0.0.1:18086' }
  assert.equal(defaultVideoBase(), 'http://127.0.0.1:18086')
  globalThis.location = { protocol: 'https:', hostname: 'health.linkwise.site', origin: 'https://health.linkwise.site' }
  assert.equal(defaultVideoBase(), 'https://health.linkwise.site')
 } finally {
  if (previous === undefined) delete globalThis.location
  else globalThis.location = previous
 }
})

test('All Yangsheng series stay in their learning stages and preserve numbered lecture boundaries', () => {
 assert.equal(validateVideoCatalog(catalog), catalog)
 assert.equal(catalog.collection, 'yangsheng-v1')
 assert.equal(catalog.courses.length, 37)
 // The separately recorded Neijing disc-menu original 01 is absent from the current source directory.
 assert.equal(catalog.courses.reduce((sum, course) => sum + course.episodes.length, 0), 580)
 assert.deepEqual(['foundations', 'everyday', 'classics', 'further'].map(stage => catalog.courses.filter(course => course.stage === stage).length), [4, 20, 4, 9])
 for (const [id, count, first] of [['neijing-ni', 89, 2], ['bencao-ni', 48, 1], ['shanghan-ni', 65, 1], ['jingui-ni', 87, 1]]) {
  const course = catalog.courses.find(course => course.id === id)
  assert.deepEqual(course.episodes.map(episode => episode.sourceNumber), Array.from({ length: count }, (_, index) => index + first))
  assert.equal(new Set(course.episodes.map(episode => episode.chapter)).size, Math.ceil(count / 10))
 }
 assert.equal(filterVideoCourses(catalog, 'all', '倪海厦').length, 5)
 assert.equal(filterVideoCourses(catalog, 'all', '', 'classics').length, 4)
 assert.ok(filterVideoCourses(catalog, 'daily', '').every(item => item.course.stage === 'everyday'))
 assert.equal(catalog.courses.reduce((sum, course) => sum + (course.discMenus || 0), 0), 33)
 assert.equal(firstVideoLesson(catalog.courses.find(course => course.id === 'neijing-ni')).sourceNumber, 2)
 assert.equal(catalog.courses.find(course => course.id === 'cheng-wellness').episodes.length, 9, 'Extra source videos are retained despite the folder advertising seven')
 assert.doesNotMatch(JSON.stringify(catalog), /\/Volumes\/|600\s*-\s*600/)
})

test('No consultation credentials are sent to a video address; malformed responses fail explicitly', async () => {
 for (const value of ['file:///Volumes/a.mp4', 'javascript:alert(1)', 'http://example.com', 'https://user:password@example.com', 'http://192.168.1.1:99999', 'https://example.com/private?token=secret', 'http://192.168.999.1:18086']) assert.equal(normalizeVideoBase(value), null)
 assert.equal(normalizeVideoBase(' http://192.168.1.8:18086/ '), 'http://192.168.1.8:18086')
 assert.equal(videoUrl('http://localhost:18086', '../../private'), '')
 assert.match(videoUrl('https://media.example.com', id, true), /\/learning-posters\/v-[a-f0-9]{20}\.jpg$/)
 let request
 globalThis.uni = { request(options) { request = options; options.success({ statusCode: 200, data: { service: 'wellness-learning-videos', available: true, catalog, availableEpisodeIds: [id] } }) } }
 const result = await loadVideoLibrary('http://localhost:18086')
 assert.equal(result.available, true)
 assert.equal(request.header, undefined)
 assert.equal(request.data, undefined)
 assert.equal(request.url, 'http://localhost:18086/learning-api/catalog')
 globalThis.uni.request = options => options.success({ statusCode: 200, data: { service: 'another-server', catalog } })
 await assert.rejects(loadVideoLibrary('http://localhost:18086'))
 globalThis.uni.request = options => options.success({ statusCode: 200, data: { service: 'wellness-learning-videos', available: true, availableEpisodeIds: [id], catalog: { ...catalog, collection: undefined } } })
 await assert.rejects(loadVideoLibrary('http://localhost:18086'), /collection update/)
 globalThis.uni.request = options => options.fail()
 await assert.rejects(loadVideoLibrary('http://localhost:18086'))
})

test('Actual viewing accumulates unique coverage; scrubbing, replay and forged completion do not inflate learning', () => {
 let progress = emptyVideoProgress()
 assert.equal(recordVideoTick(progress, { id, position: 50, duration: 100, playing: false }), progress, 'Opening or seeking before play does not create learning')
 const tick = (position, previousPosition, elapsedMs = 1000, rate = 1) => { progress = recordVideoTick(progress, { id, position, previousPosition, elapsedMs, duration: 100, playing: true, rate }) }
 for (let second = 1; second <= 20; second++) tick(second, second - 1)
 assert.deepEqual(progress.episodes[id].ranges, [[0, 20]])
 tick(99, 20)
 assert.equal(progress.episodes[id].completed, false)
 assert.equal(progress.episodes[id].position, 99)
 for (let second = 1; second <= 20; second++) tick(second, second - 1)
 assert.deepEqual(progress.episodes[id].ranges, [[0, 20]])
 tick(50, 20, 30000)
 assert.deepEqual(progress.episodes[id].ranges, [[0, 20]], 'Background elapsed time is not watch time')
 for (let second = 22; second <= 90; second += 2) tick(second, second - 2, 1000, 2)
 assert.equal(progress.episodes[id].completed, true)
 const stored = { version: 1, lastEpisodeId: id, episodes: { [id]: { position: 99, duration: 100, ranges: [[0, 2]], completed: true, updatedAt: 1 } } }
 globalThis.uni = { getStorageSync() { return stored }, setStorageSync(key, value) { assert.equal(key, VIDEO_PROGRESS_KEY); assert.equal(value, progress) } }
 assert.equal(readVideoProgress({ version: 1, courses: [{ episodes: [{ id, duration: 100 }] }] }).episodes[id].completed, false)
 assert.equal(saveVideoProgress(progress), true)
 globalThis.uni.setStorageSync = () => { throw new Error('quota') }
 assert.equal(saveVideoProgress(progress), false)
 globalThis.uni.getStorageSync = () => 'bad-json'
 assert.deepEqual(readVideoProgress(catalog), emptyVideoProgress())
 assert.equal(formatVideoTime(3601), '1:00:01')
 assert.equal(formatVideoTime(NaN), '--:--')
})
