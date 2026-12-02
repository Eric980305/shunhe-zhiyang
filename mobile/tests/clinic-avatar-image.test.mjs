import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

const compiledFile = new URL('../unpackage/dist/build/mp-weixin/common/clinic-avatar-image.js', import.meta.url)
const filename = 'avatars-' + createHash('sha256').update(readFileSync(new URL('../assets/clinic-avatars-hd.jpg', import.meta.url))).digest('hex') + '.jpg'

function loader({ cached = false, offline = false, status = 200, size = 160794, width = 720, persist = true } = {}, compiled = false) {
 const source = readFileSync(new URL('../common/clinic-avatar-image.js', import.meta.url), 'utf8')
  .replace(/\/\/ #ifndef MP-WEIXIN[\s\S]*?\/\/ #endif/g, '').replace(/^export /gm, '')
 const files = new Set(), downloads = [], copies = [], context = { exports: {}, wx: { env: { USER_DATA_PATH: 'wxfile://usr' } } }
 const filesystem = {
  statSync(file) { if (!files.has(file)) throw Error('Missing'); return { size } },
  copyFileSync(from, to) { if (!persist) throw Error('Quota'); copies.push([from, to]); files.add(to) }
 }
 context.uni = {
  getFileSystemManager() { return filesystem },
  getImageInfo(options) { queueMicrotask(() => options.success({ width, height: 1296, type: 'jpeg' })) },
  downloadFile(options) { downloads.push(options); queueMicrotask(() => { if (offline) return options.fail(Error('Offline')); files.add('wxfile://tmp/atlas.jpg'); options.success({ statusCode: status, tempFilePath: 'wxfile://tmp/atlas.jpg' }) }) }
 }
 if (compiled) {
  context.require = name => { assert.equal(name, './vendor.js'); return { index: context.uni, wx$1: context.wx } }
  runInNewContext(readFileSync(compiledFile, 'utf8'), context)
 } else runInNewContext(source + '\nObject.assign(exports, {loadClinicAvatarImage, CLINIC_AVATAR_FALLBACK, CLINIC_AVATAR_INITIAL})', context)
 const cache = 'wxfile://usr/' + filename
 if (cached) files.add(cache)
 return { ...context.exports, files, downloads, copies, cache }
}

if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(existsSync(compiledFile), 'Build WeChat before required cache QA')
for (const compiled of [false, ...(existsSync(compiledFile) ? [true] : [])]) {
const fixture = options => loader(options, compiled)
const label = compiled ? 'Fresh compiled WeChat: ' : 'Source WeChat: '

test(label + 'First HD load coalesces, validates and caches public art without account data', async () => {
 const image = fixture()
 assert.equal(image.CLINIC_AVATAR_INITIAL, image.CLINIC_AVATAR_FALLBACK)
 const first = image.loadClinicAvatarImage(), second = image.loadClinicAvatarImage()
 assert.equal(first, second)
 assert.equal(await first, image.cache)
 assert.equal(image.downloads.length, 1); assert.equal(image.copies.length, 1)
 assert.match(image.downloads[0].url, /^https:\/\/health\.linkwise\.site\/app-assets\/clinic\/avatars-[a-f0-9]{64}\.jpg$/)
 assert.equal(image.downloads[0].header, undefined)
 assert.ok(image.downloads[0].timeout <= 10000)
 assert.equal(await image.loadClinicAvatarImage(), image.cache)
 assert.equal(image.downloads.length, 1, 'Later reads reuse persisted pixels')
})

test(label + 'An existing HD cache works offline without a download', async () => {
 const image = fixture({ cached: true, offline: true })
 assert.equal(await image.loadClinicAvatarImage(), image.cache)
 assert.equal(image.downloads.length, 0)
})

test(label + 'Offline, bad HTTP, wrong byte size and invalid image dimensions retain local portraits', async () => {
 for (const options of [{ offline: true }, { status: 404 }, { size: 1000 }, { width: 10 }, { cached: true, width: 10 }]) {
  const image = fixture(options)
  assert.equal(await image.loadClinicAvatarImage(), image.CLINIC_AVATAR_FALLBACK)
  assert.equal(image.copies.length, 0)
  await image.loadClinicAvatarImage()
  assert.equal(image.downloads.length, 2, 'A later hall visit may retry')
 }
})

test(label + 'Cache quota failure still displays the validated temporary HD image', async () => {
 const image = fixture({ persist: false })
 assert.equal(await image.loadClinicAvatarImage(), 'wxfile://tmp/atlas.jpg')
 assert.equal(image.copies.length, 0)
})
}
