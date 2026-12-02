import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

const root = new URL('../../', import.meta.url)
const version = JSON.parse(readFileSync(new URL('tools/garden/release.json', root))).version
const build = new URL('.build/mobile/' + version + '/mp-weixin/', root)

function store(locale) {
  let definition
  const language = { localeState: { current: locale }, syncPlatformLanguage() {} }
  const vendor = { nextTick: cb => cb(), nextTick$1: cb => cb(), _export_sfc: (d, extras) => Object.assign(d, Object.fromEntries(extras)), e: (...xs) => Object.assign({}, ...xs), t: String, n: x => x, s: x => x, f: (xs, cb) => Array.from(xs, cb), o: x => x, p: x => x }
  runInNewContext(readFileSync(new URL('pages/store/store.js', build), 'utf8'), {
    require: name => name.endsWith('/vendor.js') ? vendor : name.endsWith('/i18n.js') ? language : {},
    wx: { createPage: d => { definition = d } }
  })
  const page = definition.data()
  for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
  for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
  return { page, definition, language, render: () => definition.render.call(page, page, [], page, {}, page, page) }
}
const words = v => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(words) : []

test('Fresh compiled store category menu expands, selects, translates and closes without altering the catalog', () => {
  for (const locale of ['zh-CN', 'en-US']) {
    const { page, definition, language, render } = store(locale), before = JSON.stringify(page.products)
    const heading = locale === 'en-US' ? 'Product categories' : '商品分类'
    assert.equal(page.categoriesOpen, false)
    assert.equal(page.categoriesOpen, false)
    assert.ok(words(render()).includes(heading), 'Parent passes the localized title to the shared component')
    page.categoriesOpen = true
    assert.ok(words(render()).includes(heading))
    page.selectCategory('fragrance')
    assert.equal(page.categoriesOpen, false)
    assert.equal(page.categoryScrollReady, true)
    assert.equal(page.filteredProducts.length, 2)
    assert.ok(page.filteredProducts.every(p => p.category === 'fragrance'))
    page.selectCategory('unrecognised')
    assert.equal(page.activeCategory, 'fragrance')
    language.localeState.current = locale === 'en-US' ? 'zh-CN' : 'en-US'
    definition.watch.locale.call(page)
    assert.equal(page.activeCategory, 'fragrance')
    page.categoriesOpen = true
    assert.equal(definition.onBackPress.call(page), true)
    assert.equal(definition.onBackPress.call(page), false)
    page.categoriesOpen = true
    definition.onHide.call(page)
    assert.equal(page.categoriesOpen, false)
    assert.equal(page.activeCategory, 'fragrance')
    assert.equal(JSON.stringify(page.products), before)
  }
})

function icon(bytes) {
  let at = 8, width, height, alpha, compressed = []
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  while (at < bytes.length) {
    const size = bytes.readUInt32BE(at), kind = bytes.subarray(at + 4, at + 8).toString(), data = bytes.subarray(at + 8, at + 8 + size)
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); assert.equal(data[8], 4); assert.equal(data[9], 3) }
    if (kind === 'tRNS') alpha = [...data]
    if (kind === 'IDAT') compressed.push(data)
    at += 12 + size
  }
  const raw = inflateSync(Buffer.concat(compressed)), stride = 1 + Math.ceil(width / 2)
  const pixel = (x, y) => { assert.equal(raw[y * stride], 0); const b = raw[y * stride + 1 + Math.floor(x / 2)]; return alpha[x % 2 ? b & 15 : b >> 4] }
  return { width, height, alpha, pixel }
}

test('Native learning video icon really contains a screen and play mark, transparent background and antialiased 81px pixels', () => {
  for (const name of ['study-active.png', 'study-normal.png']) {
    const bytes = readFileSync(new URL('mobile/static/tabbar/' + name, root)), img = icon(bytes)
    assert.equal(img.width, 81); assert.equal(img.height, 81)
    assert.equal(img.alpha.length, 16)
    assert.equal(img.pixel(0, 0), 0)
    assert.ok(img.pixel(20, 40) > 200, 'Screen outline must render')
    assert.equal(img.pixel(29, 40), 0, 'Screen interior stays transparent')
    assert.ok(img.pixel(41, 40) > 200, 'Play mark must render')
    const points = []
    for (let y=0;y<81;y++) for(let x=0;x<81;x++) if(img.pixel(x,y)>32) points.push([x,y])
    const left=Math.min(...points.map(p=>p[0])), right=Math.max(...points.map(p=>p[0])), top=Math.min(...points.map(p=>p[1])), bottom=Math.max(...points.map(p=>p[1]))
    assert.ok(right-left+1 >= 44 && right-left+1 <= 46, 'Painted width matches the 45–46px adjacent native glyphs')
    assert.ok(Math.abs((left+right)/2 - 40.5) <= 1)
    assert.ok(Math.abs((top+bottom)/2 - 40) <= 1)
    assert.deepEqual(readFileSync(new URL('static/tabbar/' + name, build)), bytes)
  }
})


test('Both catalogs use the same compiled category control with selection validation and explicit close actions', () => {
  let definition
  const vendor = { _export_sfc: (d, extras) => Object.assign(d, Object.fromEntries(extras)), e: (...xs) => Object.assign({}, ...xs), t: String, n: x=>x, s:x=>x, f:(xs,cb)=>Array.from(xs,cb), o:x=>x, p:x=>x }
  runInNewContext(readFileSync(new URL('components/CategoryFilter.js', build), 'utf8'), { require:()=>vendor, wx:{ createComponent:d=>{definition=d} } })
  for (const title of ['课程分类','商品分类','Course categories','Product categories']) {
    const calls=[], page={ items:[{id:'all',label:'全部'},{id:'tea',label:'养生茶饮'},{id:'bracelets',label:'草本手串'},{id:'skincare',label:'草本护肤'}], selected:'all', open:false, prefix:'qa-', anchor:'qa-all', title, moreLabel:'更多', closeLabel:'关闭', topSpace:14,bottomSpace:16, $emit:(...args)=>calls.push(args) }
    Object.assign(page,Object.fromEntries(Object.entries(definition.methods).map(([k,v])=>[k,v.bind(page)])))
    const render=()=>definition.render.call(page,page,[],page,{},page,page)
    assert.equal(words(render()).includes(title),false)
    page.open=true; assert.ok(words(render()).includes(title))
    page.choose('skincare'); assert.deepEqual(calls,[['select','skincare'],['close']])
    page.choose('invalid'); assert.equal(calls.length,2)
  }
  for(const name of ['pages/store/store','components/LearningLibrary']) assert.ok(readFileSync(new URL(name+'.wxml',build),'utf8').includes('category-filter'))
})
