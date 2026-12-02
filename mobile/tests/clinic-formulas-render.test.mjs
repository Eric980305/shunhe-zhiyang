import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const root = new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const hasBuild = existsSync(new URL('components/ClinicFormulaShelf.js', root))
function compiled(locale = 'zh-CN', stored, unavailable = false, initialLesson = '', restoreView = null) {
 let definition, saved = stored; const calls = [], cache = new Map()
 const vendor = { sr: x => x, e: (...x) => Object.assign({}, ...x), t: x => String(x ?? ''), n: x => x, f: (items, render) => Array.from(items, render), o: x => x, p: x => x, s: x => x, _export_sfc: (component, props) => Object.assign(component, Object.fromEntries(props)), index: { getStorageSync(key) { assert.equal(key, 'shunhe_clinic_formula_learning_v1'); if (unavailable) throw Error('Unavailable'); return saved }, setStorageSync(key, value) { assert.equal(key, 'shunhe_clinic_formula_learning_v1'); if (unavailable) throw Error('Unavailable'); saved = JSON.parse(JSON.stringify(value)) }, pageScrollTo() {}, setClipboardData(options) { calls.push(options.data); options.success() }, showToast() {} } }
 function load(url) {
  if (url.pathname.endsWith('/vendor.js')) return vendor
  if (cache.has(url.href)) return cache.get(url.href)
  const exports = {}; cache.set(url.href, exports)
  runInNewContext(readFileSync(url, 'utf8'), { exports, require: name => load(new URL(name, url)), wx: { createComponent(component) { definition = component } } })
  return exports
 }
 load(new URL('components/ClinicFormulaShelf.js', root))
 const page = { ...definition.data(), locale, initialDrawer: '', initialLesson, restoreView, $nextTick: callback => callback(), $emit: (...args) => calls.push(args) }
 for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 definition.mounted.call(page)
 return { page, calls, saved: () => saved, render: () => JSON.stringify(definition.render.call(page, page, [], page, page, page, page)) }
}

test('Actual WeChat formula handlers complete all six bilingual read/exercise/retry/next flows independently', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const c = compiled(locale); const { page } = c
  assert.match(c.render(), locale === 'zh-CN' ? /认识方药/ : /Understand formulas/)
  for (const lesson of page.lessons) {
   page.openLesson(lesson.id); assert.equal(page.lesson.id, lesson.id)
   const reading = c.render(); assert.ok(reading.includes(page.words(lesson.purpose))); assert.ok(reading.includes(page.words(lesson.remember)))
   page.ingredientsOpen = true; for (const material of lesson.ingredients) assert.ok(c.render().includes(page.words(material.name)))
   page.setPage('practice'); const wrong = lesson.question.choices.find(x => x.id !== lesson.question.answer)
   page.answer(wrong.id, lesson.id); assert.equal(page.correct, false); assert.ok(c.render().includes(page.words(lesson.question.explanation)))
   page.retry(); page.answer(lesson.question.answer, lesson.id); assert.equal(page.correct, true)
   const restored = compiled(locale, c.saved(), false, lesson.id); assert.equal(restored.page.correct, true); assert.equal(restored.page.lessonState.learned, true)
  }
  assert.equal(page.learnedCount, 6); assert.equal(page.nextLesson, null); page.continueLearning(); assert.equal(page.lesson, null)
  assert.equal(c.saved().xp, undefined, 'New learning does not rewrite the old workshop model')
 }
})

test('Actual WeChat direct selection beats a different paused formula and keeps its question after reload', { skip: !hasBuild }, () => {
 const first = compiled(); first.page.openLesson('sijunzi'); first.page.setPage('practice'); const before = JSON.stringify(first.page.progress.lessons.sijunzi)
 const next = compiled('zh-CN', first.saved(), false, 'baohe'); assert.equal(next.page.lesson.id, 'baohe'); assert.equal(next.page.lessonState.page, 'read')
 next.page.setPage('practice'); next.page.answer('qi', 'sijunzi'); assert.equal(next.page.lessonState.answer, '')
 next.page.backToList(); next.page.openLesson('sijunzi'); assert.equal(JSON.stringify(next.page.lessonState), before)
})

test('Actual WeChat formula fallback stays usable when local saving fails, without claiming it was persisted', { skip: !hasBuild }, () => {
 const c = compiled('en-US', undefined, true); c.page.openLesson('suanzaoren'); c.page.setPage('practice'); c.page.answer('formula')
 assert.equal(c.page.correct, true); assert.equal(c.page.saveFailed, true); assert.equal(c.saved(), undefined)
 assert.match(c.render(), /This device cannot save progress/)
 assert.match(c.render(), /Pause here/)
 c.page.copySource(c.page.lesson.sources[0]); assert.match(c.calls.find(item => typeof item === 'string'), /^https:\/\//)
})


test('Native formula view restoration reports expanded content after mount without relying on parent component refs', { skip: !hasBuild }, () => {
 const c = compiled('zh-CN', undefined, false, 'sijunzi', { ingredientsOpen: true, moreOpen: true, showAll: false })
 assert.equal(c.page.ingredientsOpen, true); assert.equal(c.page.moreOpen, true)
 const ready = c.calls.find(item => item[0] === 'reading-ready')
 assert.equal(ready[1].selectedId, 'sijunzi'); assert.equal(ready[1].ingredientsOpen, true)
 assert.match(c.render(), /收起完整组成/)
 c.page.ingredientsOpen = false; c.page.emitReadingView()
 assert.equal(c.calls.at(-1)[0], 'reading-view'); assert.equal(c.calls.at(-1)[1].ingredientsOpen, false)
})
