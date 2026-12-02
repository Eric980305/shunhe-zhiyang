import assert from 'node:assert/strict'
import test from 'node:test'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import { freshWorkshop, restoreWorkshop, startReview, startGathering, pauseWorkshop, rememberGathering, clinicQuestion, workshopAction } from '../common/clinic-workshop.js'
import { workshopComponent } from './helpers/clinic-workshop.mjs'

const action = (state, type, extra = {}) => workshopAction(state, { type, serial: state.run.serial, index: state.run.index, revision: state.run.revision || 0, ...extra })
const correct = state => action(state, 'answer', { option: clinicQuestion(state.run).answer })
const wrong = state => action(state, 'answer', { option: clinicQuestion(state.run).options.find(item => item.id !== clinicQuestion(state.run).answer).id })
const reload = state => restoreWorkshop(JSON.parse(JSON.stringify(state)))

test('Zero-collection users can learn five distinct herbs, collect a correct answer once, and continue after the cabinet', async () => {
 const { page } = await workshopComponent()
 page.beginReview()
 assert.equal(page.run.questions.length, 5)
 assert.equal(new Set(page.run.questions.map(id => id.split(':')[0])).size, 5)
 const first = structuredClone(page.question)
 page.answer(first.answer, page.run.serial, page.run.index)
 assert.deepEqual(page.progress.collected, [first.herb.id]); assert.equal(page.progress.xp, 10)
 page.answer(first.answer, page.run.serial, page.run.index)
 assert.equal(page.progress.xp, 10)
 const second = structuredClone(page.questionAt(page.run, 1)), serial = page.run.serial
 page.bringHome()
 assert.equal(page.screen, 'hall'); assert.equal(page.selectedHerb.id, first.herb.id)
 assert.equal(page.run.index, 1); assert.equal(page.reviewRun.answers.length, 1)
 assert.equal(page.encounterState(first.herb.id).status, '已收集')
 assert.equal(page.encounterState(first.herb.id).action, '查看介绍')
 assert.equal(page.cabinetReview.serial, serial)
 page.returnToReview()
 assert.equal(page.screen, 'quiz'); assert.deepEqual(page.question, second)
 assert.equal(page.progress.xp, 10); assert.equal(page.progress.collected.length, 1)
})

test('Collected herbs revisit substantive new angles without duplicating a herb inside a new round', () => {
 let state = freshWorkshop()
 for (const herb of CLINIC_HERBS) state = action(correct(startGathering(state, herb.id)), 'advance')
 const last = Object.fromEntries(CLINIC_HERBS.map(herb => [herb.id, herb.id + ':recognize']))
 const seenKinds = new Set()
 for (let round = 0; round < 24; round++) {
  state = startReview(state, () => 0.5)
  assert.equal(new Set(state.run.questions.map(id => id.split(':')[0])).size, 5)
  for (let index = 0; index < 5; index++) {
   const q = clinicQuestion(state.run); assert.notEqual(q.id, last[q.herb.id])
   last[q.herb.id] = q.id; seenKinds.add(q.kind)
   const count = state.collected.length; state = action(correct(state), 'advance')
   assert.equal(state.collected.length, count); assert.deepEqual(reload(state), state)
  }
 }
 assert.ok(seenKinds.has('apply')); assert.ok(seenKinds.has('caution'))
 assert.equal(state.collected.length, 42)
})

test('A wrong review retry changes this herb question, preserves other options, and rejects stale answer/advance/leave handlers', () => {
 let state = action(correct(startReview(freshWorkshop(), () => 0.5)), 'advance')
 const before = structuredClone(state.run), question = clinicQuestion(state.run)
 state = wrong(state)
 const stale = { serial: state.run.serial, index: state.run.index, revision: state.run.revision || 0 }
 const paid = state.xp, count = state.collected.length
 state = action(state, 'retry')
 assert.equal(state.run.answers.length, state.run.index)
 assert.notEqual(clinicQuestion(state.run).prompt.zh, question.prompt.zh)
 assert.equal(clinicQuestion(state.run).herb.id, question.herb.id)
 assert.equal(state.run.revision, 1)
 assert.deepEqual(clinicQuestion(state.run, 0), clinicQuestion(before, 0))
 assert.deepEqual(clinicQuestion(state.run, 2), clinicQuestion(before, 2))
 for (const type of ['answer', 'advance', 'leave', 'retry']) assert.equal(workshopAction(state, { type, ...stale, option: clinicQuestion(state.run).answer }), state)
 assert.deepEqual(reload(state), state)
 assert.equal(state.xp, paid); assert.equal(state.collected.length, count)
 state = correct(state); assert.equal(state.xp, paid + 10); assert.equal(state.collected.length, count + 1)
 assert.equal(action(state, 'retry'), state, 'A correct question cannot be reset to claim another reward')
})

test('Continue learning after pausing a wrong answer uses another question, while an unanswered continuation stays exact', async () => {
 const { page } = await workshopComponent()
 page.beginReview(); const first = structuredClone(page.question)
 page.answer(first.options.find(item => item.id !== first.answer).id, page.run.serial, page.run.index)
 page.pauseQuiz(); page.openPlayerActivity()
 assert.equal(page.answered, false); assert.equal(page.question.herb.id, first.herb.id)
 assert.notEqual(page.question.prompt.zh, first.prompt.zh)
 const pending = structuredClone(page.question)
 page.pauseQuiz(); page.beginReview(); assert.deepEqual(page.question, pending)
 assert.equal(page.progress.xp, 0); assert.equal(page.progress.collected.length, 0)
})

test('An upgraded already-answered review does not retroactively collect, and its unanswered choices remain unchanged', () => {
 const old = { version: 3, legacyXp: 0, xp: 10, correct: 1, collected: [], read: [], serial: 1,
  run: { serial: 1, mode: 'review', questions: ['baizhu:recognize', 'baizhu:category', 'huangqi:recognize', 'huangqi:category', 'gancao:recognize'], index: 1, answers: ['baizhu'] } }
 const expected = clinicQuestion(old.run), restored = reload(old)
 assert.equal(restored.collected.length, 0); assert.equal(restored.xp, 10)
 assert.deepEqual(clinicQuestion(restored.run), expected)
 const committed = correct(restored)
 assert.deepEqual(committed.collected, ['baizhu']); assert.equal(committed.xp, 20)
 assert.deepEqual(reload(committed), committed)
 const oldAnswer = reload({ ...old, run: { ...old.run, index: 0 } })
 const claimed = action(oldAnswer, 'collect')
 assert.deepEqual(claimed.collected, ['baizhu']); assert.equal(claimed.xp, 10)
 assert.equal(action(claimed, 'collect'), claimed)
 assert.equal(action(startReview(freshWorkshop()), 'collect').collected.length, 0)
})

test('A review success clears only that herb trail cue and keeps its independent pending gathering intact', () => {
 const probe = startReview({ ...freshWorkshop(), serial: 1 }), id = clinicQuestion(probe.run).herb.id
 let state = startGathering(freshWorkshop(), id)
 state = pauseWorkshop(rememberGathering(wrong(state)))
 const pending = structuredClone(state.pausedRuns[0])
 state = startReview(state); assert.equal(clinicQuestion(state.run).herb.id, id)
 state = correct(state)
 assert.equal(state.gatherFocus, ''); assert.ok(state.collected.includes(id))
 assert.deepEqual(state.pausedRuns[0], pending)
 assert.deepEqual(reload(state), state)
})

test('The last correct review answer can visit the cabinet and return to its five-question results', async () => {
 const { page } = await workshopComponent(); page.beginReview()
 for (let index = 0; index < 5; index++) {
  page.answer(page.question.answer, page.run.serial, page.run.index)
  if (index < 4) page.advance(page.run.serial, page.run.index)
 }
 page.bringHome(); assert.equal(page.screen, 'hall'); assert.equal(page.run.index, 5)
 assert.equal(page.cabinetReview.index, 5)
 page.returnToReview(); assert.equal(page.screen, 'summary'); assert.equal(page.roundCorrect, 5)
 assert.equal(page.progress.xp, 50); assert.equal(page.progress.collected.length, 5)
})

test('Question-angle history and review revisions are bounded without granting progress from malformed metadata', () => {
 const sample = correct(startReview(freshWorkshop()))
 const bad = { ...sample, studyQuestions: { ...sample.studyQuestions, unknown: 'bad', huangqi: 'baizhu:apply', gancao: '__proto__' } }
 const normalized = reload(bad)
 assert.equal(Object.keys(normalized.studyQuestions).length, 1)
 assert.equal(normalized.xp, sample.xp); assert.deepEqual(normalized.collected, sample.collected)
 for (const revision of [-1, 0.5, 1000001, '1']) {
  const restored = reload({ ...sample, run: { ...sample.run, revision } })
  assert.equal(restored.run, null); assert.equal(restored.xp, sample.xp)
 }
})
