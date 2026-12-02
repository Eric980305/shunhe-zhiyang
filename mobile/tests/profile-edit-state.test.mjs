import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function editor(mini = true, app = false) {
	const source = await readFile(new URL('../pages/profile/edit.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
		.replace(/\/\/ #ifdef MP-WEIXIN([\s\S]*?)\/\/ #endif/g, (_, code) => mini ? code : '')
		.replace(/\/\/ #ifdef APP-PLUS([\s\S]*?)\/\/ #endif/g, (_, code) => app ? code : '')
	const stubs = `const AppMeta = {}; const tr = value => value; const syncPlatformLanguage = () => {};
const accountState = { user: {id:'owner', username:'fixture', nickname:'原昵称', hasAvatar:false, saveConsultations:true} };
export const calls = []; const handlers = {}; let uni; const plus = {os:{name:'Android'},io:{}};
export function configurePicker(value) {plus.io.chooseFile=value;}
export function configure(native = {}, api = {}) { Object.assign(handlers, api); uni = {navigateBack() {calls.push('back')}, switchTab(options) {calls.push(['tab',options.url])}, ...native}; }
export function setUser(value) {accountState.user=value;}
const restoreSession = async () => {await handlers.restore?.()};
const downloadAvatar = async () => {calls.push('download'); return handlers.download ? handlers.download() : '/tmp/existing.png'};
const saveProfile = async value => {calls.push(['profile',value]); await handlers.save?.(value)};
const uploadAvatar = async value => {calls.push(['avatar',value]); await handlers.upload?.(value)};\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + script + `\n// ${Math.random()}`).toString('base64')}`)
	const definition = module.default, page = definition.data()
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	module.configure()
	return { page, module, definition, show: () => definition.onShow.call(page), hide: () => definition.onHide.call(page), unload: () => definition.onUnload.call(page) }
}

test('Native picker foregrounding preserves unsaved nickname/avatar drafts without submitting them', async () => {
	const { page, module, show, hide } = await editor()
	await show()
	page.chooseAvatar({ detail: { avatarUrl: '/tmp/selected.png' } })
	page.nicknameBlur({ detail: { value: '未保存的昵称' } })
	hide(); await show()
	assert.equal(page.nickname, '未保存的昵称')
	assert.equal(page.avatarDraft, '/tmp/selected.png')
	assert.deepEqual(module.calls, [])
	assert.equal(page.canEdit, true)
})

test('Saving a separate editor serializes profile/avatar writes, rejects double taps and returns after both succeed', async () => {
	const { page, module, show } = await editor()
	await show()
	let release
	module.configure({}, { save: () => new Promise(resolve => { release = resolve }) })
	page.chooseAvatar({ detail: { avatarUrl: '/tmp/chosen.png' } })
	page.nicknameBlur({ detail: { value: ' 新昵称 ' } })
	const saving = page.save()
	assert.equal(page.busy, true)
	await page.save()
	assert.deepEqual(module.calls, [['profile', '新昵称']])
	release(); await saving
	assert.deepEqual(module.calls, [['profile', '新昵称'], ['avatar', '/tmp/chosen.png'], 'back'])
	assert.equal(page.saved, true)
	assert.equal(page.avatarDraft, '')
	assert.equal(page.busy, false)
	await page.save()
	assert.equal(module.calls.length, 3)
})

test('An existing downloaded avatar is display-only and is never reuploaded by a nickname-only save', async () => {
	const { page, module, show } = await editor(false)
	module.setUser({ id: 'owner', nickname: '已有昵称', username: 'fixture', hasAvatar: true, saveConsultations: true })
	await show()
	assert.equal(page.avatarPath, '/tmp/existing.png')
	page.nickname = '仅改昵称'
	await page.save()
	assert.deepEqual(module.calls, ['download', ['profile', '仅改昵称'], 'back'])
	assert.equal(page.miniProgram, false)
})

test('A partial avatar failure keeps the editor and chosen image available for an explicit retry', async () => {
	const { page, module, show } = await editor()
	await show()
	module.configure({}, { upload: async () => { throw { status: 413 } } })
	page.nickname = '新昵称'; page.chooseAvatar({ detail: { avatarUrl: '/tmp/large.png' } })
	await page.save()
	assert.match(page.error, /1 MB/)
	assert.equal(page.avatarDraft, '/tmp/large.png')
	assert.equal(page.saved, false)
	assert.equal(page.busy, false)
	assert.ok(!module.calls.includes('back'))
	module.configure({}, { upload: async () => {} })
	await page.save()
	assert.equal(module.calls.at(-1), 'back')
	assert.equal(page.saved, true)
})

test('Leaving during a pending nickname write prevents late avatar uploads, navigation and draft resurrection', async () => {
	const { page, module, show, unload } = await editor()
	await show()
	let release
	module.configure({}, { save: () => new Promise(resolve => { release = resolve }) })
	page.nickname = '离开前'; page.avatarDraft = '/tmp/unsent.png'
	const saving = page.save()
	unload(); release(); await saving
	assert.deepEqual(module.calls, [['profile', '离开前']])
	assert.equal(page.nickname, '')
	assert.equal(page.avatarDraft, '')
	assert.equal(page.ownerId, '')
	assert.equal(page.active, false)
})

test('Account changes invalidate pending writes and cannot upload an old draft or leave the new account page', async () => {
	const { page, module, definition, show } = await editor()
	await show()
	let release
	module.configure({}, { save: () => new Promise(resolve => { release = resolve }) })
	page.nickname = '旧账号'; page.avatarDraft = '/tmp/old-account.png'
	const saving = page.save()
	module.setUser({ id: 'other', nickname: '新账号', hasAvatar: false })
	definition.watch['user.id'].call(page, 'other')
	release(); await saving; await page.load()
	assert.deepEqual(module.calls, [['profile', '旧账号']])
	assert.equal(page.nickname, '新账号')
	assert.equal(page.avatarDraft, '')
	assert.equal(page.ownerId, 'other')
})

test('App gallery selection requests only one album image and rejects callbacks from an old account', async () => {
	const { page, module, definition, show, hide } = await editor(false)
	await show()
	let picker
	module.configure({ chooseImage(options) { picker = options } })
	page.chooseImage()
	assert.deepEqual(picker.sourceType, ['album'])
	assert.equal(picker.count, 1)
	hide(); await show()
	picker.success({ tempFilePaths: ['/tmp/app-chosen.png'] })
	assert.equal(page.avatarDraft, '/tmp/app-chosen.png')
	picker.fail({ errMsg: 'chooseImage:fail cancel' })
	assert.equal(page.error, '')
	module.setUser({ id: 'other', nickname: '另一账号', hasAvatar: false })
	definition.watch['user.id'].call(page, 'other')
	await page.load()
	picker.success({ tempFilePaths: ['/tmp/stale.png'] })
	assert.equal(page.avatarDraft, '')
	assert.deepEqual(module.calls, [])
})

test('A background save completes without navigating away until the editor is foregrounded again', async () => {
	const { page, module, show, hide } = await editor()
	await show()
	let release
	module.configure({}, { save: () => new Promise(resolve => { release = resolve }) })
	page.nickname = '后台保存'
	const saving = page.save()
	hide(); release(); await saving
	assert.equal(page.saved, true)
	assert.equal(page.busy, false)
	assert.deepEqual(module.calls, [['profile', '后台保存']])
	await show()
	assert.equal(module.calls.at(-1), 'back')
})

test('Android uses the existing File picker, validates an image and accepts only the compressed result without Gallery permissions', async () => {
	const { page, module, show } = await editor(false, true)
	await show()
	let picked, decoded, compressed
	module.configurePicker((options, success, fail) => { assert.equal(options.multiple, false); picked = { success, fail } })
	module.configure({ getImageInfo(options) { decoded = options }, compressImage(options) { compressed = options } })
	page.chooseImage()
	picked.fail({ code: -2, message: 'User canceled' })
	assert.equal(page.error, '')
	picked.success({ files: ['content://synthetic/chosen'] })
	assert.equal(decoded.src, 'content://synthetic/chosen')
	decoded.success({ path: '/tmp/private-selected.png' })
	assert.equal(compressed.src, '/tmp/private-selected.png')
	assert.equal(compressed.compressedWidth, 512)
	assert.equal(compressed.compressedHeight, 512)
	compressed.success({ tempFilePath: '/tmp/compressed-avatar.jpg' })
	assert.equal(page.avatarDraft, '/tmp/compressed-avatar.jpg')
	page.chooseImage(); picked.success({ files: ['/tmp/not-an-image.pdf'] })
	decoded.fail({ errMsg: 'private native decoder details' })
	assert.ok(page.error && !page.error.includes('private'))
	assert.equal(page.avatarDraft, '/tmp/compressed-avatar.jpg')
	assert.deepEqual(module.calls, [])
})

test('Cancelling a draft never writes profile data and a direct-entry Back falls back to the Profile tab', async () => {
	const { page, module, show, unload } = await editor()
	await show()
	module.configure({ navigateBack(options) { options.fail() } })
	page.nickname = '不提交'; page.avatarDraft = '/tmp/not-submitted.png'
	page.cancel(); unload()
	assert.deepEqual(module.calls, [['tab', '/pages/profile/profile']])
	assert.equal(page.nickname, '')
	assert.equal(page.avatarDraft, '')
})

test('Late private-avatar reads cannot restore another owner or a page that has been closed', async () => {
	const { page, module, show, unload } = await editor()
	let release
	module.setUser({ id: 'owner', nickname: '原昵称', hasAvatar: true })
	module.configure({}, { download: () => new Promise(resolve => { release = resolve }) })
	const loading = show()
	await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
	assert.equal(typeof release, 'function')
	unload(); release('/tmp/private-old.png'); await loading
	assert.equal(page.avatarPath, '')
	assert.equal(page.ownerId, '')
})
