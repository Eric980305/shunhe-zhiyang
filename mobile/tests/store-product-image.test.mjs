import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

const root = new URL('../../', import.meta.url)
const release = JSON.parse(readFileSync(new URL('tools/garden/release.json', root)))
const build = new URL('.build/mobile/' + release.version + '/mp-weixin/', root)
const meta = JSON.parse(readFileSync(new URL('mobile/assets/store-products-manifest.json', root)))
const compiledFile = new URL('common/store-product-image.js', build)

function loader({ cached = false, offline = false, status = 200, size = meta.bytes, width = meta.width, height = meta.height, type = 'jpeg', persist = true } = {}, compiled = false) {
  const files = new Set(), downloads = [], copies = []
  const context = { exports: {}, wx: { env: { USER_DATA_PATH: 'wxfile://usr' } } }
  const fs = {
    statSync(file) { if (!files.has(file)) throw Error('Missing'); return { size } },
    copyFileSync(from, to) { if (!persist) throw Error('Quota'); copies.push([from, to]); files.add(to) }
  }
  context.uni = {
    getFileSystemManager() { return fs },
    getImageInfo(o) { queueMicrotask(() => o.success({ width, height, type })) },
    downloadFile(o) { downloads.push(o); queueMicrotask(() => { if (offline) return o.fail(Error('Offline')); files.add('wxfile://tmp/store.jpg'); o.success({ statusCode: status, tempFilePath: 'wxfile://tmp/store.jpg' }) }) }
  }
  if (compiled) {
    context.require = name => { assert.equal(name, './vendor.js'); return { index: context.uni, wx$1: context.wx } }
    runInNewContext(readFileSync(compiledFile, 'utf8'), context)
  } else {
    const source = readFileSync(new URL('mobile/common/store-product-image.js', root), 'utf8')
      .replace(/\/\/ #ifndef MP-WEIXIN[\s\S]*?\/\/ #endif/g, '').replace(/^export /gm, '')
    runInNewContext(source + '\nObject.assign(exports, {loadStoreProductImage, STORE_PRODUCT_FALLBACK, STORE_PRODUCT_INITIAL})', context)
  }
  const cache = 'wxfile://usr/' + meta.filename
  if (cached) files.add(cache)
  return { ...context.exports, files, downloads, copies, cache }
}

if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(existsSync(compiledFile), 'Fresh WeChat build required for HD cache checks')
for (const compiled of [false, ...(existsSync(compiledFile) ? [true] : [])]) {
  const fixture = o => loader(o, compiled), label = compiled ? 'Compiled store HD: ' : 'Source store HD: '
  test(label + 'coalesces first loads and reuses validated public-art cache', async () => {
    const image = fixture(), first = image.loadStoreProductImage(), second = image.loadStoreProductImage()
    assert.equal(first, second)
    assert.equal(image.STORE_PRODUCT_INITIAL, image.STORE_PRODUCT_FALLBACK)
    assert.equal(await first, image.cache)
    assert.equal(await image.loadStoreProductImage(), image.cache)
    assert.equal(image.downloads.length, 1)
    assert.equal(image.copies.length, 1)
    assert.equal(image.downloads[0].url, 'https://health.linkwise.site/app-assets/store/' + meta.filename)
    assert.equal(image.downloads[0].header, undefined)
    assert.ok(image.downloads[0].timeout <= 10000)
  })
  test(label + 'cached HD works offline; deliberate retry bypasses the cache', async () => {
    const image = fixture({ cached: true, offline: true })
    assert.equal(await image.loadStoreProductImage(), image.cache)
    assert.equal(image.downloads.length, 0)
    assert.equal(await image.loadStoreProductImage(true), image.STORE_PRODUCT_FALLBACK)
    assert.equal(image.downloads.length, 1)
    assert.equal(await image.loadStoreProductImage(), image.cache, 'Failed reload must not destroy usable cached artwork')
  })
  test(label + 'network, HTTP, corrupt bytes, dimensions and type errors retain fallback and permit retry', async () => {
    for (const o of [{ offline: true }, { status: 404 }, { size: 10 }, { width: 256 }, { height: 256 }, { type: 'png' }, { cached: true, width: 256 }]) {
      const image = fixture(o)
      assert.equal(await image.loadStoreProductImage(), image.STORE_PRODUCT_FALLBACK)
      assert.equal(image.copies.length, 0)
      await image.loadStoreProductImage()
      assert.equal(image.downloads.length, 2)
    }
  })
  test(label + 'quota failure retains and reuses validated temporary HD in this session', async () => {
    const image = fixture({ persist: false })
    assert.equal(await image.loadStoreProductImage(), 'wxfile://tmp/store.jpg')
    assert.equal(await image.loadStoreProductImage(), 'wxfile://tmp/store.jpg')
    assert.equal(image.downloads.length, 1)
    assert.equal(image.copies.length, 0)
  })
}

test('HD source has 512px cells at quality 90, bundles exactly on App/H5 and stays outside the MP media package', () => {
  const bytes = readFileSync(new URL('mobile/assets/' + meta.file, root))
  const digest = b => createHash('sha256').update(b).digest('hex')
  assert.equal(digest(bytes), meta.sha256)
  assert.equal(bytes.length, meta.bytes)
  assert.equal(bytes.subarray(0, 2).toString('hex'), 'ffd8')
  const frame = bytes.indexOf(Buffer.from([0xff, 0xc0]))
  assert.ok(frame > 0)
  assert.equal(bytes.readUInt16BE(frame + 5), 1024)
  assert.equal(bytes.readUInt16BE(frame + 7), 1024)
  assert.ok(meta.cellWidth >= 112 * 3, 'Each product needs enough real pixels for a DPR 3 phone')
  assert.ok(meta.encodingQuality >= 90)
  for (const platform of ['h5', 'www']) {
    const base = new URL('.build/mobile/' + release.version + '/' + platform + '/assets/', root)
    const filename = readdirSync(base).find(n => /^store-products-hd[.-]/.test(n))
    assert.ok(filename, platform)
    assert.equal(digest(readFileSync(new URL(filename, base))), meta.sha256)
  }
  const paths = readdirSync(build, { recursive: true }).map(String)
  assert.equal(paths.some(n => /store-products-hd/.test(n)), false)
  const sizes = JSON.parse(readFileSync(new URL('.build/mobile/' + release.version + '/wechat-size.json', root)))
  assert.equal(sizes.mediaBytes - (['3.0.36','3.0.37', '3.0.38'].includes(release.version)?sizes.clinicMediaBytes:0), ['3.0.6', '3.0.7', '3.0.8', '3.0.9', '3.0.10', '3.0.11', '3.0.12', '3.0.13', '3.0.14', '3.0.15', '3.0.16', '3.0.17', '3.0.18', '3.0.19', '3.0.20', '3.0.21', '3.0.22', '3.0.23', '3.0.24', '3.0.25', '3.0.26', '3.0.27', '3.0.28', '3.0.29', '3.0.30', '3.0.31', '3.0.32', '3.0.33', '3.0.34', '3.0.35', '3.0.36', '3.0.37', '3.0.38', '3.0.39', '3.0.40', '3.0.41', '3.0.42', '3.0.43', '3.0.44', '3.0.45'].includes(release.version) ? 199661 : release.version === '3.0.5' ? 199845 : 199979)
})
