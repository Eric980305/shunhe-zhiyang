import assert from 'node:assert/strict'
import test from 'node:test'
import * as game from '../common/clinic-workshop.js'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'

const save = state => game.restoreWorkshop(JSON.parse(JSON.stringify(state)))
const act = (state, type, extra = {}) => game.workshopAction(state, { type, serial:state.run.serial, index:state.run.index, ...extra })
const correct = state => act(state, 'answer', {option:game.clinicQuestion(state.run).answer})

test('A pending review never blocks the specifically selected gathering herb', () => {
 let state=game.startReview(game.freshWorkshop(),()=>0.4)
 state=act(correct(state),'advance')
 const review=structuredClone(state.run),xp=state.xp
 state=game.startGathering(state,'chenpi',()=>0.7)
 assert.equal(state.run.mode,'gather')
 assert.equal(game.clinicQuestion(state.run).herb.id,'chenpi')
 state=game.startReview(save(state))
 assert.deepEqual(state.run,review)
 assert.equal(state.xp,xp)
})

test('Selecting herb B opens B and returning to A resumes A without rerolling choices', () => {
 let state=game.startGathering(game.freshWorkshop(),'baizhu',()=>0.25)
 const a=structuredClone(state.run),options=JSON.stringify(game.clinicQuestion(a).options)
 state=game.startGathering(state,'suanzaoren',()=>0.75)
 assert.equal(game.clinicQuestion(state.run).herb.id,'suanzaoren')
 const b=structuredClone(state.run)
 state=game.startGathering(save(state),'baizhu')
 assert.deepEqual(state.run,a)
 assert.equal(JSON.stringify(game.clinicQuestion(state.run).options),options)
 state=game.startGathering(save(state),'suanzaoren')
 assert.deepEqual(state.run,b)
 assert.equal(state.xp,0)
})


test('Answering, pausing and resuming commits XP only once; stale actions cannot answer another activity', () => {
 let state = correct(game.startGathering(game.freshWorkshop(), 'baizhu'))
 const a = structuredClone(state.run), stale = { type: 'answer', serial: a.serial, index: 0, option: 'baizhu' }
 state = game.pauseWorkshop(state)
 assert.equal(state.run, null); assert.equal(game.pauseWorkshop(state), state)
 state = game.startGathering(save(state), 'chenpi')
 assert.equal(game.workshopAction(state, stale), state)
 state = game.startGathering(state, 'baizhu')
 assert.deepEqual(state.run, a); assert.equal(game.workshopAction(state, stale), state); assert.equal(state.xp, 10)
 state = act(state, 'advance')
 state = game.startGathering(state, 'chenpi'); state = act(state, 'leave')
 assert.equal(game.pendingWorkshopRun(state, 'gather', 'chenpi'), null)
 assert.equal(state.xp, 10); assert.deepEqual(save(state).collected, ['baizhu'])
})

test('All 42 herbs and one review can be paused independently across reloads', () => {
 let state = game.startReview(game.freshWorkshop(), () => 0.1)
 const review = structuredClone(state.run), runs = new Map()
 for (const herb of CLINIC_HERBS) {
  state = game.startGathering(state, herb.id, () => 0.3)
  runs.set(herb.id, structuredClone(state.run))
  state = save(game.pauseWorkshop(state))
 }
 assert.equal(state.pausedRuns.length, 43)
 for (const herb of [...CLINIC_HERBS].reverse()) {
  state = game.startGathering(save(state), herb.id)
  assert.deepEqual(state.run, runs.get(herb.id)); assert.equal(state.pausedRuns.length, 42)
 }
 state = game.startReview(save(state)); assert.deepEqual(state.run, review)
 assert.equal(state.serial, 43); assert.equal(state.xp, 0)
})

test('Incorrect answers, legacy choices and serial limits still resume without rerolling', () => {
 let state = game.startGathering(game.freshWorkshop(), 'baizhu')
 const wrong = game.clinicQuestion(state.run).options.find(item => item.id !== 'baizhu').id
 state = act(state, 'answer', { option: wrong })
 delete state.run.choiceVersion; delete state.run.choiceSeed
 // Use an answer from the legacy option set after removing the modern shuffle marker.
 state.run.answers = [game.clinicQuestion(state.run).options.find(item => item.id !== 'baizhu').id]
 const legacy = structuredClone(state.run), choices = game.clinicQuestion(state.run).options
 state = game.startGathering(state, 'suanzaoren'); state.serial = 1000000
 state = game.startGathering(save(state), 'baizhu')
 assert.deepEqual(state.run, legacy); assert.deepEqual(game.clinicQuestion(state.run).options, choices)
 assert.equal(game.startGathering(state, 'chenpi'), state)
 assert.equal(game.startGathering(save(state), 'suanzaoren').run.questions[0], 'suanzaoren:recognize')
 assert.equal(state.xp, 0)
})

test('Malformed or duplicated paused slots are rejected without losing valid tasks or earned history', () => {
 let state = correct(game.startGathering(game.freshWorkshop(), 'baizhu'))
 state = game.startGathering(state, 'chenpi')
 const valid = structuredClone(state.pausedRuns[0])
 state.pausedRuns.push(null, { ...valid, serial: 0 }, { ...valid }, { ...valid, serial: state.serial }, { ...valid, serial: 999 })
 const restored = save(state)
 assert.equal(restored.pausedRuns.length, 1); assert.deepEqual(restored.pausedRuns[0], valid)
 assert.equal(restored.run.questions[0], 'chenpi:recognize'); assert.equal(restored.xp, 10)
 const oversized = { ...state, pausedRuns: Array.from({ length: 5000 }, () => null) }
 assert.equal(save(oversized).pausedRuns.length, 0); assert.equal(save(oversized).xp, 10)
})

test('Ending only the active review keeps every paused herb available', () => {
 let state = game.startGathering(game.freshWorkshop(), 'baizhu')
 const herb = structuredClone(state.run)
 state = game.startReview(state); state = act(state, 'leave')
 assert.equal(game.pendingWorkshopRun(state, 'review'), null)
 state = game.startGathering(save(state), 'baizhu')
 assert.deepEqual(state.run, herb)
})
