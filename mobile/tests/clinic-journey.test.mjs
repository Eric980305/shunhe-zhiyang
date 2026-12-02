import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { CLINIC_CHAPTERS, freshJourney, restoreJourney, journeyAction } from '../common/clinic-journey.js'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import { freshWorkshop } from '../common/clinic-workshop.js'

test('All six chapters and eighteen explained decisions form one beginner journey', () => {
 assert.equal(CLINIC_CHAPTERS.length, 6)
 assert.equal(CLINIC_CHAPTERS.flatMap(chapter => chapter.scenes).length, 18)
 for (const chapter of CLINIC_CHAPTERS) {
  assert.ok(CLINIC_HERBS.some(herb => herb.id === chapter.herb))
  for (const scene of chapter.scenes) {
   assert.equal(scene.options.length, 3)
   assert.ok(scene.answer >= 0 && scene.answer < 3)
   for (const value of [chapter.title, chapter.subtitle, chapter.stamp, scene.place, scene.line, scene.question, scene.explanation, scene.concept, ...scene.options]) assert.ok(value.zh && value.en)
  }
 }
})

test('Wrong, duplicate and stale answers cannot advance or unlock chapters; replay cannot duplicate stamps', () => {
 let progress = freshJourney()
 const game = freshWorkshop(), gameBefore = JSON.stringify(game)
 assert.equal(journeyAction(progress, { type: 'select', chapter: 'case' }), progress)
 for (const chapter of CLINIC_CHAPTERS) {
  progress = journeyAction(progress, { type: 'select', chapter: chapter.id })
  for (const scene of chapter.scenes) {
   const action = { type: 'advance', chapter: chapter.id, scene: scene.id, choice: scene.answer }
   assert.equal(journeyAction(progress, { ...action, choice: (scene.answer + 1) % 3 }), progress)
   assert.equal(journeyAction(progress, { ...action, scene: 'stale' }), progress)
   progress = journeyAction(progress, action)
   assert.equal(journeyAction(progress, action), progress)
   assert.deepEqual(restoreJourney(JSON.parse(JSON.stringify(progress))), progress)
  }
 }
 assert.deepEqual(progress.completed, CLINIC_CHAPTERS.map(chapter => chapter.id))
 progress = journeyAction(progress, { type: 'select', chapter: 'door' })
 for (const scene of CLINIC_CHAPTERS[0].scenes) progress = journeyAction(progress, { type: 'advance', chapter: 'door', scene: scene.id, choice: scene.answer })
 assert.equal(progress.completed.length, 6)
 assert.equal(JSON.stringify(game), gameBefore)
})

test('Malformed saves cannot create gaps, invalid scene positions or unknown chapters', () => {
 for (const value of [null, {}, { version: 3 }, { version: 1, completed: 'door' }]) assert.deepEqual(restoreJourney(value), freshJourney())
 assert.deepEqual(restoreJourney({ version: 1, completed: ['case'], chapter: 'case', step: 3 }), freshJourney())
 assert.equal(restoreJourney({ version: 1, completed: [], chapter: 'door', step: 3 }).step, 0)
 assert.equal(restoreJourney({ version: 1, completed: ['door'], chapter: 'balance', step: -1 }).step, 0)
 assert.deepEqual(restoreJourney({ version: 1, completed: ['door', 'balance'], chapter: '__proto__', step: 1 }).completed, ['door', 'balance'])
})

test('A first tab visit applies a story return target after the native page is ready', async () => {
 const source = await readFile(new URL('../pages/clinic/clinic.vue', import.meta.url), 'utf8')
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
 const prelude = 'const ClinicWorkshop={};const accountState={user:null};const restoreSession=async()=>{};\n'
 const module = await import('data:text/javascript;base64,' + Buffer.from(prelude + script).toString('base64'))
 const page = { ...module.default.data(), $refs: {}, user: null }; let refreshed = 0
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 const showing = module.default.onShow.call(page)
 page.$refs.workshop = { refreshSeason() { refreshed++ } }
 module.default.onReady.call(page)
 await showing
 assert.equal(refreshed, 1)
})
