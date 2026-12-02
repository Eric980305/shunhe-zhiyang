import assert from 'node:assert/strict'
import test from 'node:test'
import { workshopComponent } from './helpers/clinic-workshop.mjs'
import { casebookComponent } from './helpers/clinic-casebook.mjs'
import { clinicReadingContext, normalizeReadingReturn } from '../common/clinic-reading-context.js'
import { clinicStudyTarget } from '../common/clinic-journey.js'
import { CASEBOOK_READINGS } from '../common/clinic-casebook.js'

const clearContext = () => { clinicReadingContext.origin = null; clinicReadingContext.restore = null; clinicReadingContext.parent = null; clinicStudyTarget.cabinet = '' }
const optionsFor = route => Object.fromEntries(new URL('https://local.test' + route).searchParams)

test('The visible introduction continuation escapes a collected wrong-herb loop after another herb replaces its cue', async () => {
 const { page } = await workshopComponent()
 page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
 page.practiceHerb('baizhu'); const missed = structuredClone(page.question)
 page.answer(missed.options.find(option => option.id !== 'baizhu').id, page.run.serial, 0); page.retryEncounter()
 page.beginEncounter('gancao'); page.pauseQuiz(); page.beginEncounter('baizhu')
 assert.equal(page.selectedHerb.id, 'baizhu'); assert.equal(page.encounterState('baizhu').action, '查看介绍')
 assert.equal(page.herbStudyAction('baizhu'), '继续答题，认识该药草')
 page.continueHerb('baizhu')
 assert.equal(page.screen, 'quiz'); assert.equal(page.answered, false)
 assert.equal(page.question.answer, 'baizhu'); assert.notEqual(page.question.prompt.zh, missed.prompt.zh)
 const pending = structuredClone(page.question)
 page.pauseQuiz(); page.readHerb('baizhu'); page.continueHerb('baizhu')
 assert.deepEqual(page.question, pending, 'Unanswered continuation must keep the same prompt and choices')
 assert.equal(page.progress.xp, 10); assert.deepEqual(page.progress.collected, ['baizhu'])
})

test('Uncollected pending and wrong tasks use the same continuation label, with an unchanged prompt only while unanswered', async () => {
 const { page } = await workshopComponent()
 page.beginEncounter('gancao'); const first = structuredClone(page.question)
 page.pauseQuiz(); page.readHerb('gancao')
 assert.equal(page.herbStudyAction('gancao'), '继续答题，认识该药草')
 page.continueHerb('gancao'); assert.deepEqual(page.question, first)
 page.answer(first.options.find(item => item.id !== 'gancao').id, page.run.serial, 0)
 page.pauseQuiz(); page.readHerb('gancao')
 assert.equal(page.herbStudyAction('gancao'), '继续答题，认识该药草')
 page.continueHerb('gancao'); assert.notEqual(page.question.prompt.zh, first.prompt.zh)
 assert.equal(page.question.answer, 'gancao'); assert.equal(page.progress.xp, 0)
})

test('A material visit returns to the same case, expanded sections and reading position without changing herb progress', async () => {
 clearContext()
 const reading = CASEBOOK_READINGS[0]
 const original = await casebookComponent({ reading: reading.id, pattern: reading.patternIds[0] })
 original.page.formulaContextExpanded = true; original.page.ratioExpanded = true
 original.module.default.onPageScroll.call(original.page, { scrollTop: 864 })
 const snapshot = original.page.captureReadingReturn()
 clinicReadingContext.origin = { herbId: 'baizhu', snapshot }; clinicStudyTarget.cabinet = 'baizhu'
 const hall = await workshopComponent(); hall.page.refreshSeason()
 assert.equal(hall.page.selectedHerb.id, 'baizhu'); assert.equal(hall.page.readingReturn.route, snapshot.route)
 const before = structuredClone(hall.page.progress)
 hall.page.returnToReading(); assert.equal(hall.calls.at(-1).navigate, snapshot.route)
 assert.equal(hall.page.readingReturn, null)
 const returned = await casebookComponent(optionsFor(snapshot.route))
 returned.module.default.onReady.call(returned.page)
 assert.equal(returned.page.reading.id, reading.id)
 assert.equal(returned.page.formulaContextExpanded, true); assert.equal(returned.page.ratioExpanded, true)
 assert.equal(returned.calls.at(-1).scrollTop, 864)
 assert.deepEqual(hall.page.progress, before); assert.equal(clinicReadingContext.restore, null)
 returned.page.back()
 assert.equal(returned.calls.at(-1).type, 'replace')
 assert.equal(returned.calls.at(-1).url, returned.page.parentReadingRoute(), 'Back to list must not jump directly to the hall')
 clearContext()
})

test('Case → exact formula → material → exact formula → original case preserves both reading positions', async () => {
 clearContext()
 const reading = CASEBOOK_READINGS[0], original = await casebookComponent({ reading: reading.id })
 original.page.doseHelpExpanded = true; original.module.default.onPageScroll.call(original.page, { scrollTop: 980 })
 original.page.openFormulaLibrary()
 const formula = await casebookComponent({ view: 'formulas' })
 formula.page.receiveFormulaView({ selectedId: 'sijunzi', ingredientsOpen: true, moreOpen: true, showAll: false })
 formula.module.default.onPageScroll.call(formula.page, { scrollTop: 620 })
 formula.page.openFormulaMaterial('gancao')
 assert.equal(clinicReadingContext.origin.snapshot.kind, 'formula')
 const hall = await workshopComponent(); hall.page.refreshSeason(); hall.page.returnToReading()
 const source = hall.calls.at(-1).navigate
 assert.match(source, /formula=sijunzi/)
 const returned = await casebookComponent(optionsFor(source))
 returned.page.formulaReadingReady({ selectedId: 'sijunzi', ...returned.page.returnFormulaView })
 returned.module.default.onReady.call(returned.page)
 assert.equal(returned.page.formulaLessonId, 'sijunzi'); assert.equal(returned.calls.at(-1).scrollTop, 620)
 assert.equal(returned.page.formulaReadingView.ingredientsOpen, true); assert.equal(returned.page.formulaReadingView.moreOpen, true)
 returned.page.back()
 assert.match(returned.calls.at(-1).url, new RegExp('reading=' + reading.id))
 const parent = await casebookComponent(optionsFor(returned.calls.at(-1).url))
 parent.module.default.onReady.call(parent.page)
 assert.equal(parent.page.reading.id, reading.id); assert.equal(parent.page.doseHelpExpanded, true)
 assert.equal(parent.calls.at(-1).scrollTop, 980)
 clearContext()
})

test('Failed return keeps the usable return entry and removes the unused restore request', async () => {
 clearContext()
 const { page, calls } = await workshopComponent(undefined, false, true, true)
 page.readingReturn = normalizeReadingReturn({ route: '/pages/casebook/casebook?reading=' + CASEBOOK_READINGS[0].id, scrollTop: 123 })
 const before = structuredClone(page.progress)
 page.returnToReading()
 assert.ok(page.readingReturn); assert.equal(clinicReadingContext.restore, null)
 assert.match(calls.at(-1).navigate, /reading=/); assert.deepEqual(page.progress, before)
 clearContext()
})

test('Repeated return taps create only one navigation; a failed navigation permits retry', async () => {
 clearContext(); let pending
 const { page, calls } = await workshopComponent(undefined, false, true, options => { pending = options })
 page.readingReturn = normalizeReadingReturn({ route: '/pages/casebook/casebook?view=formulas', kind: 'formula' })
 page.returnToReading(); page.returnToReading()
 assert.equal(calls.filter(item => item.navigate).length, 1); assert.equal(page.readingNavigationPending, true)
 pending.fail(); assert.equal(page.readingNavigationPending, false); assert.ok(page.readingReturn)
 page.returnToReading(); assert.equal(calls.filter(item => item.navigate).length, 2)
 pending.success(); assert.equal(page.readingReturn, null); assert.equal(page.readingNavigationPending, false)
 clearContext()
})

test('Native onShow before child mount cannot consume the formula expansion or reading position', async () => {
 clearContext()
 const route = '/pages/casebook/casebook?view=formulas&formula=sijunzi'
 clinicReadingContext.restore = normalizeReadingReturn({ route, kind: 'formula', scrollTop: 540, formulaView: { ingredientsOpen: true, moreOpen: true } })
 const returned = await casebookComponent(optionsFor(route))
 returned.module.default.onShow.call(returned.page)
 assert.equal(returned.calls.filter(item => item.type === 'scroll').length, 0)
 assert.equal(returned.page.returnScrollTop, 540)
 returned.page.formulaReadingReady({ selectedId: 'sijunzi', ...returned.page.returnFormulaView })
 returned.module.default.onReady.call(returned.page)
 assert.equal(returned.page.formulaReadingView.ingredientsOpen, true)
 assert.equal(returned.page.formulaReadingView.moreOpen, true)
 assert.equal(returned.calls.at(-1).scrollTop, 540)
 clearContext()
})

test('Late reading-position restoration cannot scroll a page after it has been hidden', async () => {
 clearContext()
 const route = '/pages/casebook/casebook?reading=' + CASEBOOK_READINGS[0].id
 clinicReadingContext.restore = normalizeReadingReturn({ route, scrollTop: 765 })
 const current = await casebookComponent(optionsFor(route)), ticks = []
 current.page.$nextTick = callback => ticks.push(callback)
 current.module.default.onReady.call(current.page)
 current.module.default.onHide.call(current.page)
 ticks.shift()()
 assert.equal(current.calls.filter(item => item.type === 'scroll').length, 0)
 clearContext()
})

test('A late native child-ready event waits while hidden and restores only on return to that page', async () => {
 clearContext()
 const route = '/pages/casebook/casebook?view=formulas&formula=sijunzi'
 clinicReadingContext.restore = normalizeReadingReturn({ route, kind: 'formula', scrollTop: 480, formulaView: { ingredientsOpen: true } })
 const current = await casebookComponent(optionsFor(route))
 current.module.default.onShow.call(current.page); current.module.default.onReady.call(current.page)
 current.module.default.onHide.call(current.page)
 current.page.formulaReadingReady({ selectedId: 'sijunzi', ingredientsOpen: true })
 assert.equal(current.calls.filter(item => item.type === 'scroll').length, 0)
 current.module.default.onShow.call(current.page)
 assert.equal(current.calls.at(-1).scrollTop, 480)
 clearContext()
})

test('Reading context accepts only the casebook route and bounded UI state, with at most one parent', () => {
 const route = '/pages/casebook/casebook?view=formulas&formula=sijunzi'
 const value = { route, scrollTop: Infinity, view: { ratioExpanded: true, account: 'not retained' } }
 value.parent = value
 const normalized = normalizeReadingReturn(value)
 assert.equal(normalized.scrollTop, 0); assert.equal(normalized.view.ratioExpanded, true)
 assert.equal('account' in normalized.view, false); assert.equal(normalized.parent.parent, null)
 for (const route of ['https://elsewhere.test', '/pages/profile/profile', '/pages/casebook/casebook#bad', '/pages/casebook/casebook?redirect=x', '/pages/casebook/casebook?view=x&view=y']) assert.equal(normalizeReadingReturn({ route }), null)
})
