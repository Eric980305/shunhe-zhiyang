import assert from 'node:assert/strict'
import test from 'node:test'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import * as game from '../common/clinic-workshop.js'
import { HERB_TRANSFER_CLUES } from '../common/clinic-herb-practice.js'
import { CASEBOOK_READINGS } from '../common/clinic-casebook.js'
import { CASE_FORMULA_NAMES, caseFormulaContext } from '../common/clinic-case-formulas.js'
import { workshopComponent } from './helpers/clinic-workshop.mjs'

const reload = state => game.restoreWorkshop(JSON.parse(JSON.stringify(state)))
const act = (state, type, extra = {}) => game.workshopAction(state, { type, serial: state.run.serial, index: state.run.index, ...extra })

test('Wrong recognition returns to its highlighted trail, then asks a new question about the same material', async () => {
 const { page, calls } = await workshopComponent()
 page.beginEncounter('gancao')
 const original = page.question
 page.answer(original.options.find(item => item.id !== original.answer).id, page.run.serial, 0)
 page.retryEncounter()
 assert.equal(page.screen, 'route', 'A wrong answer should guide the reader back to the specific herb')
 assert.equal(page.routeId, game.routeForHerb('gancao').id)
 assert.equal(page.targetHerbId, 'gancao')
 assert.equal(page.needsPractice('gancao'), true)
 assert.equal(calls.at(-1).scroll.scrollTop, 488, 'Bring the highlighted card into view')
 page.beginEncounter('gancao')
 assert.equal(page.screen, 'quiz'); assert.equal(page.answered, false)
 assert.equal(page.question.answer, 'gancao')
 assert.notEqual(page.question.prompt.zh, original.prompt.zh, 'Shuffling the same question is not transfer learning')
 assert.notEqual(page.question.prompt.en, original.prompt.en)
 assert.equal(page.progress.xp, 0); assert.deepEqual(page.progress.collected, [])
})

test('A delayed retry focus cannot scroll a different screen after the reader changes groups', async () => {
 const { page, calls } = await workshopComponent()
 page.beginEncounter('gancao')
 page.answer(page.question.options.find(item => item.id !== 'gancao').id, page.run.serial, 0)
 let focus
 page.$nextTick = callback => { focus = callback }
 page.retryEncounter(); assert.equal(typeof focus, 'function')
 page.backToGroups(); const before = calls.length
 focus(); assert.equal(calls.length, before)
 assert.equal(page.screen, 'map'); assert.equal(page.targetHerbId, '')
})

test('A casebook material visit reads an uncollected introduction without a false homecoming or collection', async () => {
 const { page } = await workshopComponent()
 page.openCollectedDrawer('maidong')
 assert.equal(page.selectedHerb.id, 'maidong'); assert.equal(page.dialogRegion.id, 'blood')
 assert.equal(page.cabinetArrivalId, ''); assert.equal(page.homecomingHerbId, '')
 assert.equal(page.isCollected('maidong'), false); assert.equal(page.progress.xp, 0)
 assert.equal(page.detailPurpose, page.selectedHerb.overview)
})

test('A correct answer opens its cabinet introduction and subsequent visits never reopen its answered quiz', async () => {
 const { page, saved } = await workshopComponent()
 page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
 assert.equal(page.screen, 'hall'); assert.equal(page.dialogRegion.id, 'qi')
 assert.equal(page.selectedHerb?.id, 'baizhu', 'Go to cabinet should show the material introduction')
 const earned = saved().xp, before = JSON.stringify(page.progress.run)
 page.closeCabinet(); page.go('route'); page.beginEncounter('baizhu')
 assert.equal(page.selectedHerb?.id, 'baizhu')
 assert.notEqual(page.screen, 'quiz')
 assert.equal(page.progress.xp, earned); assert.equal(JSON.stringify(page.progress.run), before)
})

test('Explicit repeat practice changes the substantive prompt for every herb while preserving its answer and saved choices', () => {
 assert.equal(typeof game.practiceGathering, 'function')
 for (const herb of CLINIC_HERBS) {
  let state = game.startGathering(game.freshWorkshop(), herb.id, () => 0.2)
  const first = game.clinicQuestion(state.run)
  state = act(state, 'answer', { option: first.answer })
  state = act(state, 'advance')
  state = game.practiceGathering(reload(state), herb.id, () => 0.6)
  const second = game.clinicQuestion(state.run)
  assert.equal(second.answer, herb.id)
  assert.notEqual(second.prompt.zh, first.prompt.zh, herb.id)
  assert.notEqual(second.prompt.en, first.prompt.en, herb.id)
  assert.deepEqual(game.clinicQuestion(reload(state).run), second)
  assert.equal(state.xp, 10); assert.deepEqual(state.collected, [herb.id])
 }
})

test('Each of the 42 materials has three distinct bilingual angles that rotate without immediate repeats', () => {
 assert.equal(Object.keys(HERB_TRANSFER_CLUES).length, 42)
 for (const herb of CLINIC_HERBS) {
  let state = game.freshWorkshop(), last = null
  const seen = new Set()
  for (let attempt = 0; attempt < 7; attempt++) {
   state = game.practiceGathering(reload(state), herb.id, () => 0.4)
   const question = game.clinicQuestion(state.run)
   assert.equal(question.answer, herb.id)
   assert.equal(new Set(question.options.map(item => item.id)).size, 4)
   assert.notEqual(question.prompt.zh, last?.prompt.zh)
   assert.notEqual(question.prompt.en, last?.prompt.en)
   assert.doesNotMatch(question.prompt.en, /[\u4e00-\u9fff]/)
   if (question.kind !== 'recognize') assert.ok(!question.prompt.zh.includes(herb.name.zh), 'Do not reveal the answer in the new clue: ' + herb.id)
   seen.add(question.id); last = question
   state = act(state, 'answer', { option: question.options.find(item => item.id !== herb.id).id })
  }
  assert.equal(seen.size, 3); assert.equal(state.xp, 0); assert.equal(state.collected.length, 0)
 }
})

test('Retrying an answered paused herb preserves an independent review and another unanswered herb exactly', () => {
 let state = game.startGathering(game.freshWorkshop(), 'baizhu', () => 0.1)
 const a = structuredClone(state.run)
 state = game.startGathering(state, 'gancao', () => 0.2)
 state = act(state, 'answer', { option: game.clinicQuestion(state.run).options.find(item => item.id !== 'gancao').id })
 state = game.startReview(state, () => 0.3)
 const review = structuredClone(state.run), serial = state.serial
 state = game.practiceGathering(reload(state), 'gancao', () => 0.8)
 assert.equal(state.serial, serial + 1); assert.equal(game.clinicQuestion(state.run).id, 'gancao:apply')
 const retry = structuredClone(state.run)
 assert.equal(game.practiceGathering(state, 'gancao'), state, 'Repeated taps cannot replace an unanswered new question')
 state = game.startGathering(reload(state), 'baizhu'); assert.deepEqual(state.run, a)
 state = game.startReview(reload(state)); assert.deepEqual(state.run, review)
 state = game.startGathering(reload(state), 'gancao'); assert.deepEqual(state.run, retry)
})

test('Old wrong answers migrate to a different question without replaying rewards or corrupting old option order', () => {
 let state = game.startGathering(game.freshWorkshop(), 'huangqi', () => 0.4)
 state = act(state, 'answer', { option: game.clinicQuestion(state.run).options.find(item => item.id !== 'huangqi').id })
 delete state.gatherHistory
 const old = structuredClone(state.run), options = game.clinicQuestion(old).options
 state = reload(state)
 assert.deepEqual(state.run, old); assert.deepEqual(game.clinicQuestion(state.run).options, options)
 state = game.practiceGathering(state, 'huangqi', () => 0.9)
 assert.equal(game.clinicQuestion(state.run).id, 'huangqi:apply')
 assert.equal(game.workshopAction(state, { type: 'answer', serial: old.serial, index: 0, option: 'huangqi' }), state)
 const paid = act(state, 'answer', { option: 'huangqi' })
 assert.equal(paid.xp, 10); assert.equal(act(paid, 'answer', { option: 'huangqi' }), paid)
 assert.deepEqual(reload(paid).collected, ['huangqi'])
})

test('History is bounded to valid known materials and cannot invent earned collections', () => {
 const state = game.freshWorkshop()
 state.gatherHistory = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => ['bad-' + i, { question: 'baizhu:apply', correct: true }]))
 Object.assign(state.gatherHistory, { baizhu: { question: 'baizhu:apply', correct: true }, gancao: { question: 'gancao:caution', correct: false }, huangqi: { question: 'baizhu:apply', correct: false } })
 const restored = reload(state)
 assert.deepEqual(Object.keys(restored.gatherHistory), ['gancao'])
 assert.equal(restored.xp, 0); assert.deepEqual(restored.collected, [])
 let limit = game.startGathering(game.freshWorkshop(), 'gancao')
 limit = act(limit, 'answer', { option: game.clinicQuestion(limit.run).options.find(item => item.id !== 'gancao').id })
 limit.serial = 1000000
 assert.equal(game.practiceGathering(limit, 'gancao'), limit)
})

test('All eight case guides connect the original formula, exact material set and decoction without changing the clinical record', () => {
 assert.equal(Object.keys(CASE_FORMULA_NAMES).length, CASEBOOK_READINGS.length)
 for (const reading of CASEBOOK_READINGS) {
  const before = JSON.stringify(reading), context = caseFormulaContext(reading)
  assert.equal(context.name, reading.formula); assert.equal(context.ingredientCount, reading.prescription.length)
  assert.deepEqual(context.steps.map(item => item.id), ['materials', 'set', 'decoction'])
  assert.equal(context.compatibility, reading.compatibility); assert.equal(context.source, reading.source)
  for (const text of [context.name, context.familiarName, context.explanation, ...context.steps.flatMap(item => [item.title, item.body])]) {
   assert.ok(text.zh && text.en); assert.doesNotMatch(text.en, /[\u4e00-\u9fff]/)
  }
  assert.equal(JSON.stringify(reading), before)
 }
 assert.equal(caseFormulaContext(null), null)
 assert.equal(caseFormulaContext({ id: 'guessed-formula', prescription: [] }), null)
 assert.equal(caseFormulaContext(CASEBOOK_READINGS.find(item => item.id === 'dryness-20160927')).kind, 'encounter')
 assert.equal(caseFormulaContext(CASEBOOK_READINGS.find(item => item.id === 'dysmenorrhea-20230715')).kind, 'pair')
})
