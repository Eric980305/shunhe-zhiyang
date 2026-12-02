import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function picker(platform, uni, plus) {
 const lines = (await readFile(new URL('../common/chat-images.js', import.meta.url), 'utf8')).split('\n')
 const active = [true], output = []
 for (const line of lines) {
  const marker = line.match(/\/\/ #(ifdef|ifndef|endif)(?: (\S+))?/)
  if (!marker) { if (active.at(-1)) output.push(line); continue }
  if (marker[1] === 'endif') active.pop()
  else active.push(active.at(-1) && (marker[1] === 'ifdef' ? marker[2] === platform : marker[2] !== platform))
 }
 return new Function('uni', 'plus', output.join('\n').replace(/\bexport /g, '') + '\nreturn {chooseChatImages,discardChatImageTemps};')(uni, plus)
}

function android(options = {}) {
 const launches = [], delegated = [], deleted = [], revoked = [], compressed = []
 const previous = (...args) => delegated.push(args)
 const main = {
  onActivityResult: previous,
  getExternalCacheDir: () => 'private-cache', getCacheDir: () => 'fallback-cache', getPackageName: () => 'site.linkwise.health',
  revokeUriPermission: (...args) => revoked.push(args),
  startActivityForResult(intent, request) { launches.push({ intent, request }); if (options.unavailable || (options.fallback && intent.action.endsWith('PICK_IMAGES'))) throw Error('No activity') }
 }
 class Intent {
  constructor(action) { this.action = action; this.extras = {} }
  setType(type) { this.type = type }
  putExtra(key, value) { this.extras[key] = value }
  addFlags(flags) { this.flags = flags }
  addCategory(category) { this.category = category }
  setClipData(clip) { this.clip = clip }
 }
 const photoFile = { getAbsolutePath: () => '/private-cache/capture.jpg', delete: () => deleted.push('capture.jpg') }
 const uri = { toString: () => 'content://site.linkwise.health.dc.fileprovider/capture' }
 const classes = {
  'android.content.Intent': Intent,
  'java.io.File': { createTempFile: (...args) => { assert.deepEqual(args, ['consultation-', '.jpg', 'private-cache']); return photoFile } },
  'androidx.core.content.FileProvider': { getUriForFile: (activity, authority, file) => { assert.equal(activity, main); assert.equal(authority, 'site.linkwise.health.dc.fileprovider'); assert.equal(file, photoFile); return uri } },
  'android.content.ClipData': { newRawUri: (_, value) => value }
 }
 return { main, previous, launches, delegated, deleted, revoked, compressed, uri,
  plus: { os: { name: 'Android' }, android: { runtimeMainActivity: () => main, importClass: name => { assert.ok(name in classes, name); return classes[name] }, invoke: (object, method, ...args) => object[method](...args) } },
  uni: { getImageInfo: value => options.badImage ? value.fail(Error('not image')) : value.success({ path: value.src, width: options.large ? 6000 : 1200, height: options.large ? 4000 : 900 }), compressImage: value => { compressed.push(value); value.success({ tempFilePath: '_doc/compressed.jpg' }) } }
 }
}

test('Android photo picker is image-only, caps/deduplicates URIs and preserves unrelated activity callbacks', async () => {
 const host = android(), api = await picker('APP-PLUS', host.uni, host.plus)
 const pending = api.chooseChatImages(2, 'album')
 const { intent, request } = host.launches[0]
 assert.equal(intent.action, 'android.provider.action.PICK_IMAGES'); assert.equal(intent.type, 'image/*')
 assert.equal(intent.extras['android.provider.extra.PICK_IMAGES_MAX'], 2)
 host.main.onActivityResult(99, -1, null); assert.equal(host.delegated.length, 1)
 const values = ['one', 'two', 'three']
 host.main.onActivityResult(request, -1, { getClipData: () => ({ getItemCount: () => values.length, getItemAt: index => ({ getUri: () => ({ toString: () => 'content://images/' + values[index] }) }) }) })
 assert.deepEqual(await pending, [{ path: 'content://images/one', size: 0 }, { path: 'content://images/two', size: 0 }])
 assert.equal(host.main.onActivityResult, host.previous); assert.equal(host.compressed.length, 0)
})

test('Android camera captures full resolution through the existing FileProvider, not the returned thumbnail', async () => {
 const host = android(), api = await picker('APP-PLUS', host.uni, host.plus)
 const pending = api.chooseChatImages(3, 'camera'), { intent, request } = host.launches[0]
 assert.equal(intent.action, 'android.media.action.IMAGE_CAPTURE')
 assert.equal(intent.extras.output, host.uri); assert.equal(intent.clip, host.uri); assert.equal(intent.flags, 3)
 host.main.onActivityResult(request, -1, null)
 assert.deepEqual(await pending, [{ path: 'file:///private-cache/capture.jpg', size: 0, temporary: true }])
 assert.equal(host.main.onActivityResult, host.previous); assert.equal(host.deleted.length, 0); assert.equal(host.revoked.length, 1)
})

test('Android capture cancellation/failure releases callbacks, URI grants and private temporary files', async () => {
 for (const options of [{}, { unavailable: true }, { badImage: true }]) {
  const host = android(options), api = await picker('APP-PLUS', host.uni, host.plus)
  const pending = api.chooseChatImages(1, 'camera')
  if (!options.unavailable) host.main.onActivityResult(host.launches[0].request, options.badImage ? -1 : 0, null)
  if (options.unavailable || options.badImage) await assert.rejects(pending, /未能选择图片/)
  else assert.deepEqual(await pending, [])
  assert.equal(host.main.onActivityResult, host.previous); assert.equal(host.deleted.length, 1); assert.equal(host.revoked.length, 1)
 }
})

test('Android older devices fall back to image-filtered selection and large captures keep detail at 3072px', async () => {
 const host = android({ fallback: true, large: true }), api = await picker('APP-PLUS', host.uni, host.plus)
 const pending = api.chooseChatImages(3, 'album'), fallback = host.launches[1]
 assert.equal(fallback.intent.action, 'android.intent.action.GET_CONTENT')
 assert.equal(fallback.intent.type, 'image/*'); assert.equal(fallback.intent.extras['android.intent.extra.ALLOW_MULTIPLE'], true)
 await assert.rejects(api.chooseChatImages(1, 'camera'), /未能选择图片/)
 host.main.onActivityResult(fallback.request, -1, { getClipData: () => null, getData: () => ({ toString: () => 'content://large/image' }) })
 assert.deepEqual(await pending, [{ path: '_doc/compressed.jpg', size: 0, temporary: true }])
 assert.equal(host.compressed[0].compressedWidth, 3072); assert.equal(host.compressed[0].compressedHeight, 2048); assert.equal(host.compressed[0].quality, 90)
})

test('Web and WeChat image pickers cap selection, reject oversized files and allow cancellation', async () => {
 for (const platform of ['H5', 'MP-WEIXIN']) {
  let options
  const api = await picker(platform, { chooseImage: value => { options = value }, chooseMedia: value => { options = value } })
  const pending = api.chooseChatImages(2)
  assert.deepEqual(options.sourceType, ['album'])
  options.success({ tempFiles: [{ path: 'one.png' }, { tempFilePath: 'two.png' }, { path: 'three.png' }] })
  assert.equal((await pending).length, 2)
  const oversized = api.chooseChatImages(1)
  options.success({ tempFiles: [{ path: 'huge.png', size: 8 * 1024 * 1024 + 1 }] })
  await assert.rejects(oversized, /小于8MB/)
  const cancelled = api.chooseChatImages(1); options.fail({ errMsg: 'chooseImage:fail cancel' })
  assert.deepEqual(await cancelled, [])
  const camera = api.chooseChatImages(3, 'camera')
  assert.deepEqual(options.sourceType, ['camera']); assert.equal(options.count, 1)
  options.success({ tempFilePaths: ['camera.jpg'] }); assert.equal((await camera)[0].path, 'camera.jpg')
 }
})
