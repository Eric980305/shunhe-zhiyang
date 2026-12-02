import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { SEASONAL_FOOD, SEASONAL_SOURCES, seasonForMonth } from '../common/seasonal-food.js'

test('Season hints cover all month boundaries without inferring location or health', () => {
 assert.deepEqual(Array.from({ length: 12 }, (_, i) => seasonForMonth(i + 1)), ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'])
 for (const value of [0, 13, -1, 2.5, '3', null, NaN]) assert.equal(seasonForMonth(value), null)
 assert.equal(SEASONAL_FOOD.length, 4)
 for (const season of SEASONAL_FOOD) {
  assert.equal(season.dishes.length, 2)
  for (const copy of [season.name, season.months, season.title, season.routine, season.routineNote, season.context, season.foods, season.caution, ...season.dishes.flatMap(dish => [dish.name, dish.ingredients, dish.steps])]) {
   assert.ok(copy.zh.trim()); assert.ok(copy.en.trim()); assert.doesNotMatch(copy.en, /[\u4e00-\u9fff]/)
  }
  for (const dish of season.dishes) assert.doesNotMatch(dish.ingredients.zh + dish.steps.zh, /附子|乌头|半夏|减肥|排毒|治愈/)
 }
 assert.deepEqual(SEASONAL_FOOD.map(season => season.routine.zh), ['晚睡早起', '晚睡早起', '早睡早起', '早睡晚起'])
 for (const source of SEASONAL_SOURCES) assert.match(source.url, /^https:\/\/(www\.)?(cmro\.gov\.hk|nhc\.gov\.cn|wsjsw\.linyi\.gov\.cn)\//)
})

async function seasonal(locale, fail = false, pageCount = 2) {
 const source = await readFile(new URL('../pages/seasonal/seasonal.vue', import.meta.url), 'utf8')
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import AppMeta[^\n]*$/m, 'const AppMeta = {}')
  .replace(/^\s*import ClinicBirthContext[^\n]*$/m, 'const ClinicBirthContext = {}')
  .replace(/^\s*import \{ localeState[^\n]*$/m, `const localeState={current:${JSON.stringify(locale)}};const tr=(zh,en)=>localeState.current==='en-US'?en:zh;const syncPlatformLanguage=()=>{};`)
  .replaceAll(/'\.\.\/\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../common/' + path, import.meta.url).href))
 const calls = []
 globalThis.__seasonalHarness = { pageScrollTo() {}, showToast() {}, navigateBack(options) { calls.push(options) }, switchTab(options) { calls.push(options) }, setClipboardData(options) { calls.push(options); (fail ? options.fail : options.success)() } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const uni=globalThis.__seasonalHarness; const getCurrentPages=()=>Array(' + pageCount + ').fill({});\n' + script + '\nexport const setLocale=value=>localeState.current=value;\n//' + Math.random()).toString('base64'))
 delete globalThis.__seasonalHarness
 const page = module.default.data()
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 return { page, calls, module }
}

test('Actual seasonal page switches all seasons, preserves manual choice, copies sources and returns', async () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, calls, module } = await seasonal(locale)
  for (const season of SEASONAL_FOOD) {
   page.selectSeason(season.id); assert.equal(page.season, season)
   module.default.onShow.call(page); assert.equal(page.seasonId, season.id)
   page.copySources(); assert.ok(calls.at(-1).data.includes(SEASONAL_SOURCES[0].url)); assert.ok(page.feedback)
  }
  page.selectSeason('__proto__'); assert.equal(page.seasonId, 'winter')
  module.setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN'); assert.ok(page.words(page.season.title))
  page.back(); assert.equal(calls.at(-1).delta, 1); calls.at(-1).fail(); assert.equal(calls.at(-1).url, '/pages/clinic/clinic')
 }
 const { page } = await seasonal('en-US', true); page.copySources(); assert.match(page.feedback, /Could not copy/)
 const direct = await seasonal('zh-CN', false, 1); direct.page.back(); assert.equal(direct.calls.at(-1).url, '/pages/clinic/clinic')
})

test('Seasonal route stays outside tabs and has no account, health, reward, network or storage access', async () => {
 const page = await readFile(new URL('../pages/seasonal/seasonal.vue', import.meta.url), 'utf8')
 assert.doesNotMatch(page, /common\/api|clinic-workshop|accountState|getStorageSync|setStorageSync|uni\.request|fetch\(|v-html|<web-view/)
 const routes = await readFile(new URL('../pages.json', import.meta.url), 'utf8')
 assert.match(routes, /"path": "pages\/seasonal\/seasonal"/); assert.doesNotMatch(routes.split('"tabBar"')[1], /pages\/seasonal/)
})
