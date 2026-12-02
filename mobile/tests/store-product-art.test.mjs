import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import test from 'node:test'

const root = new URL('../../', import.meta.url)
const release = JSON.parse(readFileSync(new URL('tools/garden/release.json', root)))
const build = new URL('.build/mobile/' + release.version + '/mp-weixin/', root)
const enabled = ['3.0.2', '3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version)
const atlas = ['3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version) ? 'static/store/products-v3.jpg' : 'static/store/products.webp'

function productComponent(locale = 'zh-CN') {
  const assets = {}, warnings = [], loads = []
  runInNewContext(readFileSync(new URL('common/assets.js', build), 'utf8'), { exports: assets })
  let component
  const vendor = { _export_sfc: (definition, additions) => Object.assign(definition, Object.fromEntries(additions)), s: value => value, e: (...parts) => Object.assign({}, ...parts), t: value => String(value), o: handler => handler }
  runInNewContext(readFileSync(new URL('components/StoreProductArt.js', build), 'utf8'), {
    require: name => name.endsWith('/vendor.js') ? vendor : name.endsWith('/store-product-image.js') ? { STORE_PRODUCT_INITIAL: '/' + atlas, STORE_PRODUCT_FALLBACK: '/' + atlas, loadStoreProductImage: force => { loads.push(force); return Promise.resolve('wxfile://tmp/store-hd.jpg') } } : name.endsWith('/i18n.js') ? { tr: (zh, en) => locale === 'en-US' ? en : zh } : assets,
    wx: { createComponent: definition => { component = definition } },
    console: { warn: (...args) => warnings.push(args) }
  })
  return { component, warnings, loads }
}

function productPage(component, category = 'tea', size = 102) {
  const page = { ...(component.data?.() || {}), category, size }
  for (const [name, getter] of Object.entries(component.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
  for (const [name, method] of Object.entries(component.methods || {})) page[name] = method.bind(page)
  return { page, render: () => component.render.call(page, page, {}, page, {}, page, page) }
}

test('Actual WeChat product images carry explicit native pixel geometry for all four atlas cells', { skip: !enabled }, () => {
  const { component } = productComponent()
  for (const [category, column, row] of [['tea', 0, 0], ['bracelets', 1, 0], ['fragrance', 0, 1], ['skincare', 1, 1]]) {
    for (const size of [80, 96, 102]) {
      const { render } = productPage(component, category, size)
      const rendered = render()
      const geometry = Object.values(rendered).find(value => value && typeof value === 'object' && value.position === 'absolute')
      assert.ok(geometry, 'Native style binding must contain the crop geometry')
      assert.equal(geometry.width, size * 2 + 'px')
      assert.equal(geometry.height, size * 2 + 'px')
      assert.equal(geometry.left, -column * size + 'px')
      assert.equal(geometry.top, -row * size + 'px')
      assert.equal(geometry.maxWidth, 'none')
      assert.ok(Object.values(rendered).includes('/' + atlas))
    }
  }
  const css = readFileSync(new URL('components/StoreProductArt.wxss', build), 'utf8')
  assert.doesNotMatch(css, /(?:^|\})[^{}]*\simage(?:\.|\s|\{)/, 'Component element selectors are not reliable on physical Mini Program clients')
  assert.match(readFileSync(new URL('components/StoreProductArt.wxml', build), 'utf8'), /<image[^>]*style=/)
})

test('Real-phone preview explicitly retains the exact offline product atlas once', { skip: !enabled }, () => {
  const config = JSON.parse(readFileSync(new URL('project.config.json', build)))
  assert.deepEqual(config.packOptions.include.filter(item => item.value === atlas), [{ type: 'file', value: atlas }])
  const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
  assert.equal(digest(new URL(atlas, build)), digest(new URL('mobile/' + atlas, root)))
})

test('Phone store atlas is a real baseline JPEG; old WebP is absent from source and every export', { skip: !['3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version) }, () => {
  for (const folder of ['mobile/', '.build/mobile/' + release.version + '/h5/', '.build/mobile/' + release.version + '/mp-weixin/', '.build/mobile/' + release.version + '/www/']) {
    const base = new URL(folder, root)
    assert.equal(existsSync(new URL('static/store/products.webp', base)), false)
    const bytes = readFileSync(new URL(atlas, base))
    assert.equal(bytes.subarray(0, 2).toString('hex'), 'ffd8')
    assert.equal(bytes.subarray(-2).toString('hex'), 'ffd9')
    let at = 2, frame
    while (at < bytes.length) {
      assert.equal(bytes[at++], 0xff)
      const marker = bytes[at++], length = bytes.readUInt16BE(at)
      if (marker === 0xc0) { frame = { precision: bytes[at + 2], height: bytes.readUInt16BE(at + 3), width: bytes.readUInt16BE(at + 5), components: bytes[at + 7] }; break }
      assert.notEqual(marker, 0xc2, 'Use baseline JPEG rather than progressive JPEG')
      at += length
    }
    assert.deepEqual(frame, { precision: 8, height: 256, width: 256, components: 3 })
  }
})

test('Real image errors show a localized retry action and retry remounts the JPEG', { skip: !['3.0.3', '3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version) }, () => {
  for (const locale of ['zh-CN', 'en-US']) {
    const { component, warnings } = productComponent(locale)
    const { page, render } = productPage(component)
    assert.ok(Object.values(render()).includes('/' + atlas))
    page.imageError({ detail: { errMsg: 'Synthetic image decoder failure' } })
    const failed = Object.values(render())
    assert.ok(failed.includes(locale === 'en-US' ? 'Image unavailable' : '图片暂不可用'))
    assert.ok(failed.includes(locale === 'en-US' ? 'Tap to retry' : '点击重试'))
    assert.equal(warnings.length, 1)
    page.retryImage()
    assert.equal(page.loadFailed, false)
    assert.ok(Object.values(render()).includes('/' + atlas))
  }
})


test('Emitted product component promotes HD, retains fallback on render errors and forces a manual reload', { skip: !['3.0.4', '3.0.5', '3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version) }, async () => {
  const { component, loads } = productComponent()
  const { page, render } = productPage(component)
  await page.refreshImage()
  assert.equal(page.source, 'wxfile://tmp/store-hd.jpg')
  assert.ok(Object.values(render()).includes(page.source))
  page.imageError({ detail: { errMsg: 'Synthetic HD render error' } })
  assert.equal(page.source, '/' + atlas)
  assert.equal(page.hdUnavailable, true)
  assert.equal(page.loadFailed, false)
  assert.ok(Object.values(render()).includes('重试图片'))
  await page.retryImage()
  assert.equal(page.source, 'wxfile://tmp/store-hd.jpg')
  assert.equal(page.hdUnavailable, false)
  assert.deepEqual(loads, [false, true])
  const blocked = productPage(component).page
  const pending = blocked.refreshImage()
  component.beforeUnmount.call(blocked)
  await pending
  assert.equal(blocked.source, '/' + atlas, 'Unmounted component must ignore a late download')
})
