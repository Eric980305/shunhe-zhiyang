import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function historyPage(failDelete) {
	const source = await readFile(new URL('../components/ConversationHistory.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
	const displayLanguage = await readFile(new URL('../common/display-language.js', import.meta.url), 'utf8')
	const stubs = `${displayLanguage.replace('export function', 'function')}\nconst tr = (zh, en) => localeState.current === 'en-US' ? en : zh;
const localeState = { current: 'zh-CN' };
const restoreSession = async () => {}; const accountState = { user: { id: 'synthetic-account', saveConsultations: true } };
const activeConversationKey = expert => 'synthetic-account:' + expert; const expertName = value => value; const EXPERT_IDS = ['integrative', 'healing', 'frontier'];
let uni, request, translate = async () => { throw new Error('Unconfigured translation'); };
const startTranslation = (...args) => translate(...args), getTranslation = (...args) => translate(...args);
export function configureTranslation(value) { translate = value; }
export function setLocale(value) { localeState.current = value; }
export function setUser(value) { accountState.user = value; }
function clearActiveConversation(id) {
	for (const expert of ['integrative', 'healing', 'frontier']) {
		const key = activeConversationKey(expert)
		if (key && uni.getStorageSync(key) === id) uni.removeStorageSync(key)
	}
}
 export function configure(value) { uni = value.uni; request = value.request; }\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + script + `\n// ${Math.random()}`).toString('base64')}`)
	const storage = new Map([['synthetic-account:integrative', 'deleted-id'], ['synthetic-account:healing', 'other-id']])
	module.configure({
		uni: { showModal: options => options.success({ confirm: true }), getStorageSync: key => storage.get(key), removeStorageSync: key => storage.delete(key) },
		request: async () => { if (failDelete) throw new Error('Deletion failed.') }
	})
	const definition = module.default
	const page = definition.data()
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	page.$emit = () => {}; page.visible = true; page.items = [{ id: 'deleted-id', title: '原始问题', expertId: 'integrative' }]
	return { page, storage, definition, setLocale: module.setLocale, setUser: module.setUser, configureTranslation: module.configureTranslation }
}

test('Deleting history clears its active pointer and preserves other expert history', async () => {
	const { page, storage } = await historyPage(false)
	await page.remove({ id: 'deleted-id' })
	assert.equal(storage.has('synthetic-account:integrative'), false)
	assert.equal(storage.get('synthetic-account:healing'), 'other-id')
})

test('A failed history deletion preserves its active pointer', async () => {
	const { page, storage } = await historyPage(true)
	await page.remove({ id: 'deleted-id' })
	assert.equal(storage.get('synthetic-account:integrative'), 'deleted-id')
	assert.equal(page.error, 'Deletion failed.')
})

test('History dates stay YYYY-MM-DD in both languages at local day boundaries', async () => {
	const { page, setLocale } = await historyPage(false)
	const localMidnight = new Date(2026, 0, 2, 0, 5)
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		assert.equal(page.dateText(localMidnight.getTime()), '2026-01-02')
		assert.equal(page.dateText(localMidnight.toISOString()), '2026-01-02')
		assert.equal(page.dateText(new Date(2026, 9, 13, 23, 59).getTime()), '2026-10-13')
		assert.equal(page.dateText('invalid date'), '—')
	}
})

test('History translates titles as one batch without rewriting IDs or originals', async () => {
	const { page, setLocale, configureTranslation } = await historyPage(false)
	const original = page.items[0]
	let calls = 0
	configureTranslation(async (id, locale) => {
		calls++; assert.equal(id, 'history'); assert.equal(locale, 'en-US')
		return { id: 'title-job', locale, state: 'complete', messages: [{ id: original.id, content: 'Original question' }] }
	})
	setLocale('en-US')
	await page.refreshTranslation()
	assert.equal(page.titleText(original), 'Original question')
	assert.equal(original.title, '原始问题')
	assert.equal(original.id, 'deleted-id')
	await page.refreshTranslation()
	assert.equal(calls, 1)
	setLocale('zh-CN')
	assert.equal(page.titleText(original), original.title)
})

test('History polls bounded jobs without displaying foreign titles on failure until explicit retry', async t => {
	const { page, setLocale, configureTranslation } = await historyPage(false)
	setLocale('en-US')
	let timer, calls = 0
	t.mock.method(globalThis, 'setTimeout', (callback, delay) => { assert.equal(delay, 1500); timer = callback; return 1 })
	t.mock.method(globalThis, 'clearTimeout', () => {})
	configureTranslation(async () => {
		calls++
		return { id: 'title-job', locale: 'en-US', state: calls === 1 ? 'running' : calls === 2 ? 'failed' : 'complete', pollAfterMs: 1500, messages: calls < 3 ? [] : [{ id: 'deleted-id', content: 'Original question' }] }
	})
	await page.refreshTranslation()
	assert.equal(page.translationBusy, true)
	assert.equal(page.titleText(page.items[0]), 'Loading…')
	await timer()
	assert.equal(page.translationError, true)
	assert.equal(page.titleText(page.items[0]), 'Content unavailable')
	assert.equal(page.items[0].title, '原始问题')
	await page.refreshTranslation()
	assert.equal(calls, 2)
	await page.refreshTranslation(true)
	assert.equal(page.translationError, false)
	assert.equal(page.titleText(page.items[0]), 'Original question')
})

test('Mixed history titles follow each locale before translation and after failure', async () => {
	const { page, setLocale } = await historyPage(false)
	const chinese = { id: 'zh', title: '怎样改善睡眠？' }
	const english = { id: 'en', title: 'How can I sleep better?' }
	page.items = [chinese, english]
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		page.resetTranslation()
		const matching = locale === 'zh-CN' ? chinese : english
		const foreign = locale === 'zh-CN' ? english : chinese
		assert.equal(page.titleText(matching), matching.title)
		assert.equal(page.titleText(foreign), locale === 'zh-CN' ? '加载中…' : 'Loading…')
		page.translationError = true
		assert.equal(page.titleText(matching), matching.title)
		assert.equal(page.titleText(foreign), locale === 'zh-CN' ? '内容暂不可用' : 'Content unavailable')
	}
})

test('Late history translations cannot survive language, account, consent, visibility or list changes', async () => {
	for (const boundary of ['locale', 'account', 'consent', 'visible', 'list']) {
		const { page, setLocale, setUser, configureTranslation } = await historyPage(false)
		setLocale('en-US')
		let resolve
		configureTranslation(() => new Promise(value => { resolve = value }))
		const pending = page.refreshTranslation()
		if (boundary === 'locale') setLocale('zh-CN')
		if (boundary === 'account') setUser({ id: 'other-account', saveConsultations: true })
		if (boundary === 'consent') setUser({ id: 'synthetic-account', saveConsultations: false })
		if (boundary === 'visible') page.visible = false
		if (boundary === 'list') page.items = [{ id: 'different', title: '另一个问题' }]
		resolve({ id: 'stale', locale: 'en-US', state: 'complete', messages: [{ id: 'deleted-id', content: 'Stale title' }] })
		await pending
		assert.notEqual(page.translation && page.translation.id, 'stale', boundary)
		page.resetTranslation()
	}
})
