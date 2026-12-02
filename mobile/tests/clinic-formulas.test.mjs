import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'
import { FORMULA_LESSONS, formulaById, formulasForDrawer, formulasForHerb } from '../common/clinic-formulas.js'
import { FORMULA_STUDY_KEY, freshFormulaStudy, restoreFormulaStudy, openFormulaLesson, turnFormulaPage, answerFormulaLesson, retryFormulaLesson, formulaLearnedCount, nextFormulaLesson } from '../common/clinic-formula-study.js'
const reload = state => restoreFormulaStudy(JSON.parse(JSON.stringify(state)))
const practice = (state, id) => turnFormulaPage(openFormulaLesson(state, id), id, 'practice')

test('Six sourced formula lessons keep exact ingredient identities and bilingual explanations', () => {
 assert.equal(FORMULA_LESSONS.length, 6); assert.equal(new Set(FORMULA_LESSONS.map(item => item.id)).size, 6)
 for (const item of FORMULA_LESSONS) {
  for (const copy of [item.name, item.topic, item.summary, item.purpose, item.idea, item.remember, item.caution, item.traditional, item.question.prompt, item.question.explanation, ...item.ingredients.map(x => x.name), ...item.question.choices.map(x => x.text)]) {
   assert.ok(copy.zh.trim()); assert.ok(copy.en.trim()); assert.doesNotMatch(copy.en, /[\u4e00-\u9fff]/)
  }
  assert.equal(item.question.choices.length, 2); assert.equal(new Set(item.question.choices.map(x => x.id)).size, 2)
  assert.equal(item.question.choices.filter(x => x.id === item.question.answer).length, 1)
  assert.ok(item.sources.length >= 2); for (const ref of item.sources) assert.match(ref.url, /^https:\/\//)
  for (const material of item.ingredients.filter(x => x.herbId)) assert.ok(CLINIC_HERBS.some(x => x.id === material.herbId), material.herbId)
  assert.ok(formulasForDrawer(item.drawer).includes(item))
 }
 assert.ok(formulasForHerb('shanzha').some(x => x.id === 'baohe'))
 assert.equal(formulaById('sijunzi').ingredients[0].name.zh, '人参'); assert.equal(formulaById('sijunzi').ingredients[0].herbId, '', 'Ren Shen must not be silently linked to Dang Shen')
 assert.equal(formulaById('erchen').ingredients.find(x => x.name.zh === '橘红').herbId, '', 'Ju Hong must not be substituted with Chen Pi')
 assert.equal(formulaById('guizhi').ingredients.find(x => x.name.zh === '芍药').herbId, '', 'Keep the source material name rather than inventing a variant')
 assert.doesNotMatch(JSON.stringify(FORMULA_LESSONS), /\d+(?:g|克|毫升|mL)|每天\d|每日\d/)
})

test('A paused formula never blocks selecting a different formula, and each page/answer survives reload', () => {
 let state = practice(freshFormulaStudy(), 'sijunzi')
 state = answerFormulaLesson(state, 'sijunzi', 'food'); const a = structuredClone(state.lessons.sijunzi)
 state = practice(state, 'baohe'); assert.equal(state.lastId, 'baohe'); assert.equal(state.lessons.baohe.page, 'practice'); assert.deepEqual(state.lessons.sijunzi, a)
 const b = structuredClone(state.lessons.baohe)
 state = openFormulaLesson(reload(state), 'sijunzi'); assert.equal(state.lastId, 'sijunzi'); assert.deepEqual(state.lessons.sijunzi, a); assert.deepEqual(state.lessons.baohe, b)
 state = retryFormulaLesson(state, 'sijunzi'); assert.equal(state.lessons.sijunzi.answer, '')
 state = answerFormulaLesson(state, 'sijunzi', 'qi'); assert.equal(formulaLearnedCount(reload(state)), 1)
})

test('Reading does not mark learned; invalid, duplicate and stale answers cannot change another selected lesson', () => {
 let state = openFormulaLesson(freshFormulaStudy(), 'sijunzi')
 assert.equal(formulaLearnedCount(state), 0); assert.equal(answerFormulaLesson(state, 'sijunzi', 'qi'), state)
 state = practice(state, 'sijunzi'); const old = state
 state = practice(state, 'baohe')
 assert.equal(answerFormulaLesson(state, 'sijunzi', 'qi'), state)
 assert.equal(answerFormulaLesson(state, 'baohe', 'bad'), state)
 assert.equal(answerFormulaLesson(state, '__proto__', 'food'), state)
 state = answerFormulaLesson(state, 'baohe', 'food'); assert.equal(formulaLearnedCount(state), 1)
 assert.equal(answerFormulaLesson(state, 'baohe', 'blood'), state)
 assert.equal(old.lessons.sijunzi.answer, '', 'Reducers must not mutate an earlier saved snapshot')
})

test('Completing all six and revisiting a learned formula preserves its mark without changing workshop XP', () => {
 let state = freshFormulaStudy()
 for (let count = 0; count < 6; count++) {
  const lesson = nextFormulaLesson(state); assert.ok(lesson)
  state = practice(state, lesson.id); state = answerFormulaLesson(state, lesson.id, lesson.question.answer)
  state = reload(state); assert.equal(formulaLearnedCount(state), count + 1)
 }
 assert.equal(nextFormulaLesson(state), null)
 state = practice(state, 'sijunzi'); state = retryFormulaLesson(state, 'sijunzi'); state = answerFormulaLesson(state, 'sijunzi', 'food')
 assert.equal(formulaLearnedCount(reload(state)), 6)
 assert.equal('xp' in state, false); assert.equal('collected' in state, false)
 assert.notEqual(FORMULA_STUDY_KEY, 'shunhe_clinic_workshop_v1')
})

test('Malformed and future formula saves are bounded to six valid lessons without touching other storage', () => {
 for (const bad of [undefined, null, '', [], { version: 2, lessons: {} }, { version: 1, lessons: [] }]) assert.deepEqual(restoreFormulaStudy(bad), freshFormulaStudy())
 const saved = { version: 1, lastId: '__proto__', lessons: { unknown: { page: 'read' }, sijunzi: { page: 'bad', learned: true }, baohe: { page: 'practice', answer: 'invalid', learned: 'true' }, siwu: { page: 'practice', answer: 'pair', learned: false } } }
 const restored = restoreFormulaStudy(saved)
 assert.equal(restored.lastId, ''); assert.equal(restored.lessons.sijunzi, undefined); assert.equal(restored.lessons.baohe.answer, ''); assert.equal(restored.lessons.baohe.learned, false); assert.equal(restored.lessons.siwu.learned, true)
 assert.equal(Object.keys(restored.lessons).length, 2)
 assert.equal(openFormulaLesson(restored, 'invalid'), restored); assert.equal(turnFormulaPage(restored, 'siwu', 'bad'), restored)
})

async function component({ locale = 'zh-CN', stored, unavailable = false, initialDrawer = '', initialLesson = '' } = {}) {
 const source = await readFile(new URL('../components/ClinicFormulaShelf.vue', import.meta.url), 'utf8')
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^import AppIcon[^\n]*$/m, 'const AppIcon = {}')
  .replaceAll(/'\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../common/' + path, import.meta.url).href))
 let saved = stored, failed = unavailable; const events = []
 globalThis.__formulaHarness = { uni: { getStorageSync(key) { assert.equal(key, FORMULA_STUDY_KEY); if (failed) throw Error('Unavailable'); return saved }, setStorageSync(key, value) { assert.equal(key, FORMULA_STUDY_KEY); if (failed) throw Error('Unavailable'); saved = structuredClone(value) }, pageScrollTo() {}, setClipboardData(options) { events.push(['copy', options.data]); options.success() }, showToast() {} } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const {uni}=globalThis.__formulaHarness;\n' + script + '\n//' + Math.random()).toString('base64'))
 delete globalThis.__formulaHarness
 const page = { ...module.default.data(), locale, initialDrawer, initialLesson, $nextTick: callback => callback(), $emit: (...args) => events.push(args) }
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 module.default.mounted.call(page)
 return { page, saved: () => saved, events, enableStorage: () => { failed = false } }
}

test('Real lesson handlers resume only the explicitly selected formula and reset optional disclosures', async () => {
 const first = await component(); const { page } = first
 page.openLesson('sijunzi'); page.setPage('practice'); page.answer('food', 'sijunzi'); page.ingredientsOpen = page.moreOpen = true; page.backToList()
 page.openLesson('baohe'); assert.equal(page.lesson.id, 'baohe'); assert.equal(page.lessonState.page, 'read'); assert.equal(page.ingredientsOpen, false); assert.equal(page.moreOpen, false)
 page.setPage('practice'); page.answer('qi', 'sijunzi'); assert.equal(page.lessonState.answer, '', 'Late lesson-A callback cannot answer lesson B')
 const resumed = await component({ stored: first.saved() }); assert.equal(resumed.page.lesson, null, 'Entry shows an explicit list/resume choice')
 resumed.page.openLesson('sijunzi'); assert.equal(resumed.page.lessonState.answer, 'food'); resumed.page.retry(); resumed.page.answer('qi'); assert.equal(resumed.page.correct, true); assert.equal(resumed.page.learnedCount, 1)
 resumed.page.continueLearning(); assert.equal(resumed.page.lesson.id, 'baohe')
})

test('Drawer and direct-herb links choose the requested lesson rather than a different paused one', async () => {
 const first = await component(); first.page.openLesson('sijunzi'); first.page.setPage('practice')
 const next = await component({ stored: first.saved(), initialDrawer: 'food', initialLesson: 'baohe' })
 assert.equal(next.page.lesson.id, 'baohe'); assert.equal(next.page.filtered, true); assert.deepEqual(next.page.visibleLessons.map(x => x.id), ['baohe'])
 next.page.backToList(); assert.equal(next.page.recommendation.id, 'baohe')
 const emptyCategory = await component({ initialDrawer: 'warm' }); assert.equal(emptyCategory.page.visibleLessons.length, 6, 'No empty dead end for a drawer without an introductory formula')
})

test('Unavailable storage still allows the full learning loop and a later save recovers its state', async () => {
 const c = await component({ unavailable: true, locale: 'en-US' }); const { page } = c
 assert.equal(page.saveFailed, true); page.openLesson('baohe'); page.setPage('practice'); page.answer('food'); assert.equal(page.correct, true); assert.equal(page.learnedCount, 1); assert.equal(c.saved(), undefined)
 c.enableStorage(); page.continueLearning(); assert.equal(page.saveFailed, false); assert.equal(c.saved().lessons.baohe.learned, true)
 assert.equal(page.words(formulaById('baohe').name), 'Bao He Wan')
 page.copySource(formulaById('baohe').sources[0]); assert.match(c.events.find(item => item[0] === 'copy')[1], /^https:\/\//)
})
