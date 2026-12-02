import assert from 'node:assert/strict'
import test from 'node:test'
import { explorationItinerary } from '../common/clinic-exploration.js'
import { CLINIC_CHAPTERS, freshJourney, journeyAction } from '../common/clinic-journey.js'
import { freshWorkshop } from '../common/clinic-workshop.js'

test('An outing connects story, gathering and the cabinet without writing rewards or another save', () => {
 const journey = freshJourney(), game = freshWorkshop(), before = JSON.stringify([journey, game])
 let outings = explorationItinerary(journey, game)
 assert.equal(outings.length, 6); assert.equal(outings.filter(item => item.unlocked).length, 1)
 assert.equal(outings[0].stage, 'story'); assert.equal(JSON.stringify([journey, game]), before)
 journey.completed = ['door']
 outings = explorationItinerary(journey, game)
 assert.equal(outings[0].stage, 'gather'); assert.equal(outings[1].unlocked, true)
 game.collected = ['chenpi']; assert.equal(explorationItinerary(journey, game)[0].stage, 'cabinet')
 game.read = ['chenpi']; assert.equal(explorationItinerary(journey, game)[0].stage, 'complete')
 assert.equal(game.xp, 0); assert.equal(game.correct, 0)
})

test('Old reading is not gathering, old collections do not finish a story, and completed chapters never relock', () => {
 const journey = freshJourney(), game = freshWorkshop()
 game.read = CLINIC_CHAPTERS.map(chapter => chapter.herb)
 assert.ok(explorationItinerary(journey, game).every(item => item.stage === 'story' && !item.complete))
 journey.completed = CLINIC_CHAPTERS.map(chapter => chapter.id)
 assert.ok(explorationItinerary(journey, game).every(item => item.unlocked && item.stage === 'gather'))
 game.collected = [...game.read]
 assert.equal(explorationItinerary(journey, game).filter(item => item.complete).length, 6)
 assert.equal(game.xp, 0)
})

test('An explicit continuation preserves a saved scene; replay restarts only the chosen chapter and retains stamps', () => {
 let journey = freshJourney()
 const scene = CLINIC_CHAPTERS[0].scenes[0]
 journey = journeyAction(journey, { type: 'advance', chapter: 'door', scene: scene.id, choice: scene.answer })
 assert.equal(journeyAction(journey, { type: 'continue', chapter: 'door' }), journey)
 assert.equal(journeyAction(journey, { type: 'continue', chapter: 'case' }), journey)
 journey = { ...journey, completed: ['door', 'balance'], chapter: 'balance', step: 1 }
 const recap = journeyAction(journey, { type: 'continue', chapter: 'door' })
 assert.equal(recap.step, 3); assert.deepEqual(recap.completed, ['door', 'balance'])
 const replay = journeyAction(recap, { type: 'select', chapter: 'door' })
 assert.equal(replay.step, 0); assert.deepEqual(replay.completed, ['door', 'balance'])
})
