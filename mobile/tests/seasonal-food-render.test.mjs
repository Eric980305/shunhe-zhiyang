import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const root = new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const file = new URL('pages/seasonal/seasonal.js', root)
const hasBuild = existsSync(file)

function seasonal(locale = 'zh-CN', fail = false) {
 let definition, copied
 const localeState = { current: locale }, content = {}, herbs = {}, gardenHerbs = {}
 runInNewContext(readFileSync(new URL('common/clinic-garden-herbs.js', root), 'utf8'), { exports: gardenHerbs })
 for (const [name, exports] of [['seasonal-food', content], ['clinic-herbs', herbs]]) runInNewContext(readFileSync(new URL('common/' + name + '.js', root), 'utf8'), { exports, require(name) { assert.equal(name, './clinic-garden-herbs.js'); return gardenHerbs } })
 const vendor = { s: value => value, sr: value => value, _export_sfc: (page, properties) => Object.assign(page, Object.fromEntries(properties)), e: (...branches) => Object.assign({}, ...branches), t: value => String(value ?? ''), f: (items, render) => Array.from(items, render), o: handler => handler, p: props => props, n: value => value, index: { showToast() {}, setClipboardData(options) { copied = options.data; (fail ? options.fail : options.success)() } } }
 const modules = { '../../common/vendor.js': vendor, '../../common/seasonal-food.js': content, '../../common/clinic-herbs.js': herbs, '../../common/i18n.js': { localeState, tr: (zh, en) => localeState.current === 'en-US' ? en : zh, syncPlatformLanguage() {} } }
 runInNewContext(readFileSync(file, 'utf8'), { require(name) { assert.ok(name in modules); return modules[name] }, wx: { createPage(page) { definition = page } } })
 const page = definition.data()
 for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 return { page, copied: () => copied, render: () => JSON.stringify(definition.render.call(page, page, [], {}, {}, page, page)) }
}

test('Fresh WeChat includes the seasonal non-tab route and hall paper tag', () => {
 if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(hasBuild, 'Build the seasonal route before required QA')
 if (!hasBuild) return
 const app = JSON.parse(readFileSync(new URL('app.json', root), 'utf8'))
 assert.ok(app.pages.includes('pages/seasonal/seasonal')); assert.equal(app.tabBar.list.length, 5)
 assert.ok(!app.tabBar.list.some(tab => tab.pagePath === 'pages/seasonal/seasonal'))
 assert.match(readFileSync(new URL('components/ClinicWorkshop.wxml', root), 'utf8'), /season-entry/)
})

test('Actual WeChat renders every seasonal meal and clipboard success/failure in both languages', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render, copied } = seasonal(locale)
  for (const season of page.seasons) {
   page.selectSeason(season.id)
   assert.ok(render().includes(page.words(season.title)))
   assert.ok(render().includes(page.words(season.routine))); assert.ok(render().includes(page.words(season.routineNote)))
   for (const dish of season.dishes) assert.ok(render().includes(page.words(dish.steps)))
   page.copySources(); assert.ok(copied().includes(page.sources[0].url)); assert.ok(render().includes(page.feedback))
  }
 }
 const { page, render } = seasonal('en-US', true); page.copySources(); assert.match(render(), /Could not copy/)
})
