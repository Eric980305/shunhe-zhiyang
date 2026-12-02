import assert from 'node:assert/strict'
import test from 'node:test'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import { freshWorkshop, restoreWorkshop, startGathering, startReview, pauseWorkshop, clinicQuestion, workshopAction } from '../common/clinic-workshop.js'
import { workshopComponent } from './helpers/clinic-workshop.mjs'

const act = (state, type, extra = {}) => workshopAction(state, { type, serial: state.run.serial, index: state.run.index, revision: state.run.revision || 0, ...extra })
const correct = state => act(state, 'answer', { option: clinicQuestion(state.run).answer })
const reload = state => restoreWorkshop(JSON.parse(JSON.stringify(state)))
const ids = state => state.run.questions.map(id => id.split(':')[0])
function withCollections(count) {
 let state = freshWorkshop()
 for (const herb of CLINIC_HERBS.slice(0, count)) state = act(correct(startGathering(state, herb.id, () => 0.5)), 'advance')
 return state
}

test('After collecting a first five herbs the next round alternates three new herbs and two collected herbs', () => {
 let state = startReview(freshWorkshop(), () => 0.5)
 for (let i = 0; i < 5; i++) state = act(correct(state), 'advance')
 const collected = new Set(state.collected)
 state = startReview(state, () => 0.5)
 assert.deepEqual(ids(state).map(id => collected.has(id)), [false, true, false, true, false])
 assert.equal(new Set(ids(state)).size, 5)
 for (const id of state.run.questions.filter(id => collected.has(id.split(':')[0]))) assert.notEqual(id.split(':')[1], 'recognize')
})

test('New-review pools fill all five slots without duplicates at every collection count', () => {
 for (let count = 0; count <= CLINIC_HERBS.length; count++) {
  const before = withCollections(count), collected = new Set(before.collected)
  const state = startReview(before, () => 0.5), herbs = ids(state)
  const expectedKnown = Math.min(count, Math.max(2, 5 - (CLINIC_HERBS.length - count)))
  assert.equal(herbs.length, 5, 'count ' + count)
  assert.equal(new Set(herbs).size, 5, 'count ' + count)
  assert.equal(herbs.filter(id => collected.has(id)).length, expectedKnown, 'count ' + count)
  assert.deepEqual(reload(state), state)
 }
})

test('Repeated mixed rounds rotate both pools and the remembered angles of collected herbs', () => {
 let state = withCollections(5)
 const known = new Set(state.collected), seenKnown = new Set(), seenNew = new Set()
 const previous = { ...state.studyQuestions }
 for (let round = 0; round < Math.ceil((CLINIC_HERBS.length - 5) / 3); round++) {
  state = startReview(state, () => 0.5)
  assert.deepEqual(ids(state).map(id => known.has(id)), [false, true, false, true, false])
  for (let index = 0; index < 5; index++) {
   const q = clinicQuestion(state.run)
   if (known.has(q.herb.id)) {
    seenKnown.add(q.herb.id); assert.notEqual(q.id, previous[q.herb.id]); previous[q.herb.id] = q.id
    state = correct(state)
   } else {
    seenNew.add(q.herb.id)
    state = act(state, 'answer', { option: q.options.find(item => item.id !== q.answer).id })
   }
   state = act(state, 'advance')
  }
  assert.deepEqual(state.collected, [...known])
 }
 assert.equal(seenKnown.size, 5)
 assert.equal(seenNew.size, CLINIC_HERBS.length - 5)
})

test('Upgrading or changing collections never reshuffles a previously saved unfinished round', () => {
 let state = withCollections(5)
 const serial = state.serial + 1
 state = { ...state, serial, run: { serial, mode: 'review', choiceVersion: 2, choiceSeed: 1234,
  questions: CLINIC_HERBS.slice(5, 10).map(herb => herb.id + ':recognize'), index: 0, answers: [] } }
 const expected = structuredClone(state.run), question = clinicQuestion(state.run)
 state = pauseWorkshop(reload(state))
 state = act(correct(startGathering(state, CLINIC_HERBS[10].id)), 'advance')
 state = startReview(reload(state), () => 0.9)
 assert.deepEqual(state.run, expected)
 assert.deepEqual(clinicQuestion(state.run), question)
 assert.equal(state.collected.length, 6)
})

test('A real component returns from collecting a new herb to the interleaved collected-herb question', async () => {
 const initial = withCollections(5), known = new Set(initial.collected)
 const { page } = await workshopComponent(initial)
 page.beginReview()
 assert.equal(known.has(page.question.herb.id), false)
 page.answer(page.question.answer, page.run.serial, page.run.index)
 page.bringHome(); assert.equal(page.screen, 'hall')
 page.returnToReview(); assert.equal(page.screen, 'quiz')
 assert.equal(known.has(page.question.herb.id), true)
 assert.notEqual(page.question.kind, 'recognize')
 const count = page.progress.collected.length, xp = page.progress.xp
 page.answer(page.question.answer, page.run.serial, page.run.index)
 assert.equal(page.progress.collected.length, count)
 assert.equal(page.progress.xp, xp + 10)
 const saved = JSON.parse(JSON.stringify(page.progress)), pending = page.questionAt(page.run, 2)
 page.bringHome(); page.returnToReview()
 assert.deepEqual(page.question, pending)
 const restored = (await workshopComponent(saved)).page
 restored.beginReview(); assert.equal(restored.run.index, 1); assert.equal(restored.answered, true)
})
