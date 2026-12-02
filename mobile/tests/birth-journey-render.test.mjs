import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const root = new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const available = existsSync(new URL('pages/birth/birth.js', root))
test('Required build includes the birth and story screens', () => {
 if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(available, 'Compile fresh WeChat resources first')
})
function screen(file, { locale = 'zh-CN', user = null, props = {} } = {}) {
 let definition
 const vendor = {
  _export_sfc: (component, fields) => Object.assign(component, Object.fromEntries(fields)),
  e: (...parts) => Object.assign({}, ...parts), t: value => String(value ?? ''),
  n: value => value, s: value => value, f: (items, each) => Array.from(items, each),
  o: value => value, p: value => value, sr: () => {},
  index: { getStorageSync() {}, setStorageSync() {}, pageScrollTo() {}, showToast() {}, switchTab() {} }
 }
 const content = {}
 for (const name of ['clinic-garden-herbs', 'clinic-reading-context', 'clinic-herb-practice', 'clinic-journey', 'clinic-herbs', 'assets', 'birth-context', 'clinic-workshop', 'clinic-exploration']) {
  const exports = {}; runInNewContext(readFileSync(new URL('common/' + name + '.js', root), 'utf8'), { exports, require(path) { return content[path.split('/').at(-1)] } }); content[name + '.js'] = exports
 }
 const api = { accountState: { user }, birthState: { owner: '', gender: 'unspecified', revision: 0 }, restoreSession: async () => {}, birthInformation: async () => { throw Error('No network in emitted-render checks') } }
 runInNewContext(readFileSync(new URL(file, root), 'utf8'), {
  require(name) {
   const basename = name.split('/').at(-1)
   if (basename === 'vendor.js') return vendor
   if (basename === 'i18n.js') return { localeState: { current: locale }, tr: (zh, en) => locale === 'en-US' ? en : zh, syncPlatformLanguage() {} }
   if (basename === 'api.js') return api
   assert.ok(basename in content, 'Unknown generated dependency: ' + name)
   return content[basename]
  },
  wx: { createPage(value) { definition = value }, createComponent(value) { definition = value } }
 })
 const page = { ...(definition.data?.() || {}), ...props }
 for (const [key, method] of Object.entries(definition.methods || {})) page[key] = method.bind(page)
 for (const [key, getter] of Object.entries(definition.computed || {})) Object.defineProperty(page, key, { get: () => getter.call(page) })
 return { page, content, render: () => JSON.stringify(definition.render.call(page, page, [], props, {}, page, page)) }
}

test('Fresh WeChat birth UI renders guests, loading, failed read and saved and automatic-sync states without eager-null crashes', { skip: !available }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  assert.ok(screen('pages/birth/birth.js', { locale }).render().includes(locale === 'zh-CN' ? '登录' : 'Sign in'))
  const { page, render } = screen('pages/birth/birth.js', { locale, user: { id: 'synthetic', saveConsultations: true } })
  assert.doesNotThrow(render); page.error = 'Unavailable'; assert.ok(render().includes('Unavailable'))
  page.calendar = 'lunar'; page.month = 12; page.day = 21; assert.doesNotThrow(render)
  assert.ok(render().includes('腊月')); assert.ok(render().includes('廿一'))
  page.saved = { solarDate: '2023-03-22', lunarDate: '2023年闰二月初一', yunqi: { boundaryDay: true, candidates: [] } }
  assert.doesNotThrow(render)
  assert.ok(render().includes('2023-03-22')); assert.ok(render().includes('♂')); assert.ok(render().includes('♀'))
  page.ready = true; page.error = ''; page.notice = 'Auto-saved fixture'; assert.ok(render().includes('Auto-saved fixture'))
 }
})

test('Fresh WeChat story renderer covers every scene, retry, chapter completion and locked chapter list in both languages', { skip: !available }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, content, render } = screen('pages/journey/journey.js', { locale })
  for (const chapter of content['clinic-journey.js'].CLINIC_CHAPTERS) {
   page.progress = { version: 1, chapter: chapter.id, step: 0, completed: [] }
   for (let step = 0; step < chapter.scenes.length; step++) {
    page.progress.step = step
    for (const choice of [null, (chapter.scenes[step].answer + 1) % 3, chapter.scenes[step].answer]) {
     page.choice = choice; assert.ok(render().includes(page.words(chapter.scenes[step].question)))
    }
   }
   page.progress.step = chapter.scenes.length; assert.ok(render().includes(page.words(chapter.stamp)))
  }
  page.showChapters = true; assert.ok(render().includes(locale === 'zh-CN' ? '完成上一章' : 'Complete the previous chapter'))
 }
})

test('Date-only boundary cards retain two explicit candidates in both languages', { skip: !available }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const candidate = { year: 2026, ganzhi: '丙午', annualMovement: '水运', movementStrength: '太过', governingQi: '少阴君火', earthQi: '阳明燥金', phase: '初之气', mainQi: '厥阴风木', guestQi: '太阳寒水', startDate: '2026-01-20', endDate: '2026-03-20' }
  const context = { boundaryDay: true, candidates: [{ ...candidate, year: 2025 }, candidate] }
  const { render } = screen('components/YunqiCard.js', { locale, props: { context, title: '' } })
  assert.ok(render().includes(locale === 'zh-CN' ? '前后两种可能' : 'both possibilities'))
  assert.ok(render().includes('2025') && render().includes('2026'))
 }
})

test('Reading-size controls are removed while lunar/native selectors and the private birth context remain', { skip: !available }, () => {
 for (const file of ['pages/profile/profile.wxml', 'pages/index/index.wxml', 'pages/birth/birth.wxml', 'pages/journey/journey.wxml', 'components/ClinicWorkshop.wxml']) assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /reading-settings|settings-entry|reading-large|clinic-birth-context/i)
 const birth = readFileSync(new URL('pages/birth/birth.wxml', root), 'utf8')
 assert.equal((birth.match(/mode="selector"/g) || []).length, 3)
 assert.doesNotMatch(birth, /<input/)
})


test('Fresh WeChat Yunqi display renders guest, missing date, saved context and failure independently of settings', { skip: !available }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  assert.ok(screen('pages/yunqi/yunqi.js', { locale }).render().includes(locale === 'zh-CN' ? '登录' : 'Sign in'))
  const { page, render } = screen('pages/yunqi/yunqi.js', { locale, user: { id: 'fixture', saveConsultations: true } })
  page.ready = true; assert.ok(render().includes(locale === 'zh-CN' ? '尚未设置完整生日' : 'not complete'))
  page.birth = { solarDate: '1998-05-19', lunarDate: '固定测试', yunqi: { boundaryDay: false, candidates: [] } }; assert.ok(render().includes('1998-05-19'))
  page.birth = null; page.error = 'Fixture unavailable'; assert.ok(render().includes('Fixture unavailable')); assert.ok(!render().includes('1998-05-19'))
  assert.doesNotMatch(readFileSync(new URL('pages/yunqi/yunqi.wxml', root), 'utf8'), /<picker|<input/)
 }
})
