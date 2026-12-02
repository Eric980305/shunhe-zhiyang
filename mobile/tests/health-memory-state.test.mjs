import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function healthPage() {
	const source = await readFile(new URL('../pages/health/health.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
	const stubs = `const accountState = { user: { id: 'owner', nickname: '清风小鹿', saveConsultations: true } };
const localeState = { current: 'zh-CN' }; const tr = value => value, syncPlatformLanguage = () => {}, restoreSession = async () => {};
let handler = async () => ({ notes: '我对花生过敏', updatedAt: 1, revision: 1 });
export const calls = []; export const dialogs = []; export const timers = new Map(); let timerId = 0; const setTimeout = callback => { timers.set(++timerId, callback); return timerId; }; const clearTimeout = id => timers.delete(id);
const healthMemory = async (...args) => { calls.push(args); return handler(...args); };
export function configure(fn) { handler = fn; } export function setUser(value) { accountState.user = value; }
const uni = { showModal(options) { dialogs.push(options); } };\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + script).toString('base64')}#${Math.random()}`)
	const definition = module.default, page = definition.data()
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	return { page, module, definition }
}

test('Processed profile is read-only and an empty profile names the current nickname', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	assert.equal(page.saved, '我对花生过敏'); assert.equal(page.draft, '')
	assert.equal(page.updatedAt, 1)
	module.configure(async () => ({ notes: '', updatedAt: null, revision: 0 }))
	await page.load()
	assert.equal(page.emptyProfile, '暂无清风小鹿用户画像')
	const source = await readFile(new URL('../pages/health/health.vue', import.meta.url), 'utf8')
	assert.match(source, /class="health-summary">{{ saved }}/)
	assert.doesNotMatch(source, /v-model="saved"/)
})

test('Submitted instructions stay separate until AI completion supplies the new profile', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	page.draft = '补充每天散步半小时'
	module.configure(async () => ({ notes: '我对花生过敏', updatedAt: 1, revision: 1, update: { id: 'job', state: 'queued', updatedAt: 2 } }))
	await page.save()
	assert.deepEqual(module.calls.at(-1), ['PUT', '补充每天散步半小时', 1, 'zh-CN'])
	assert.equal(page.saved, '我对花生过敏'); assert.equal(page.draft, '补充每天散步半小时')
	assert.ok(page.updating); assert.equal(page.notice, ''); assert.equal(module.timers.size, 1)
	module.configure(async () => ({ notes: '自述对花生过敏。每天散步约半小时。', updatedAt: 3, revision: 2, update: { id: 'job', state: 'completed', updatedAt: 3 } }))
	await page.load()
	assert.equal(page.saved, '自述对花生过敏。每天散步约半小时。'); assert.equal(page.draft, '')
	assert.equal(page.revision, 2); assert.match(page.notice, /AI 已更新/)
	assert.equal(module.timers.size, 0)
	definition.onHide.call(page)
	assert.equal(page.saved, ''); assert.equal(page.update, null); assert.equal(page.updatedAt, null)
})

test('Revisiting fetches automatic AI summaries without filling the instruction input', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	definition.onHide.call(page)
	const timestamp = new Date(2026, 9, 21, 18, 1).getTime()
	module.configure(async () => ({ notes: '自述腰膝酸软、记忆力下降。', updatedAt: timestamp, revision: 2 }))
	await definition.onShow.call(page)
	assert.equal(page.saved, '自述腰膝酸软、记忆力下降。'); assert.equal(page.draft, '')
	assert.equal(page.formatUpdatedAt(page.updatedAt), '2026-10-21 18:01')
	page.draft = '正在输入的补充'
	module.configure(async () => ({ notes: '更新后的 AI 摘要', updatedAt: timestamp, revision: 3, update: { id: 'auto', state: 'failed', updatedAt: timestamp } }))
	await page.load()
	assert.equal(page.draft, '正在输入的补充'); assert.equal(page.notice, '')
})

test('Account changes and hiding discard late profile reads and pending polls', async () => {
	for (const boundary of ['account', 'hide']) {
		const { page, module, definition } = await healthPage()
		let resolve
		module.configure(() => new Promise(done => { resolve = done }))
		page.visible = true
		const loading = page.load()
		if (boundary === 'account') { module.setUser(null); definition.watch['user.id'].call(page) }
		else definition.onHide.call(page)
		resolve({ notes: 'Old private profile', updatedAt: 1, revision: 1 }); await loading
		assert.equal(page.saved, ''); assert.equal(page.ready, false); assert.equal(module.timers.size, 0)
	}
})

test('Clearing asks for confirmation and cancels a pending profile even if no summary exists', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	const cancelled = page.remove(); module.dialogs.at(-1).success({ confirm: false }); await cancelled
	assert.equal(page.saved, '我对花生过敏')
	page.saved = ''; page.update = { id: 'job', state: 'running', updatedAt: 1 }; page.schedule()
	module.configure(async () => ({ notes: '', updatedAt: null, revision: 2, update: { id: 'job', state: 'cancelled', updatedAt: 2 } }))
	const removed = page.remove(); module.dialogs.at(-1).success({ confirm: true }); await removed
	assert.deepEqual(module.calls.at(-1), ['DELETE'])
	assert.equal(page.saved, ''); assert.equal(page.updating, false); assert.equal(module.timers.size, 0)
})

test('Failure or stale revisions keep the processed profile and the pending instruction', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	page.draft = '删除之前的晚睡记录'
	module.configure(async () => { throw { status: 409 } })
	await page.save()
	assert.equal(page.draft, '删除之前的晚睡记录'); assert.equal(page.saved, '我对花生过敏')
	assert.match(page.error, /重新读取/)
	module.configure(async () => ({ notes: '我对花生过敏', updatedAt: 1, revision: 1, update: { id: 'job', state: 'failed', updatedAt: 2 } }))
	page.submittedId = 'job'; await page.load()
	assert.equal(page.draft, '删除之前的晚睡记录'); assert.equal(page.notice, '')
})

test('A late poll cannot restore the profile after the user has cleared it', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	let resolve
	module.configure(() => new Promise(done => { resolve = done }))
	const oldRead = page.load()
	module.configure(async () => ({ notes: '', updatedAt: null, revision: 2 }))
	const clearing = page.remove(); module.dialogs.at(-1).success({ confirm: true }); await clearing
	resolve({ notes: 'Old private profile', updatedAt: 1, revision: 1 }); await oldRead
	assert.equal(page.saved, ''); assert.equal(page.revision, 2)
})

test('Private profile input is bounded and never persisted on the device', async () => {
	const { page, module, definition } = await healthPage()
	await definition.onShow.call(page)
	page.draft = 'x'.repeat(2001); await page.save()
	module.setUser({ id: 'owner', saveConsultations: false }); page.draft = '新情况'; await page.save()
	assert.deepEqual(module.calls, [[]])
	const source = await readFile(new URL('../pages/health/health.vue', import.meta.url), 'utf8')
	assert.doesNotMatch(source, /setStorage|localStorage|console\./)
})
