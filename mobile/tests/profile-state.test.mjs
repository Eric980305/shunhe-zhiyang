import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function profilePage(miniProgram = false) {
	const source = await readFile(new URL('../pages/profile/profile.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
		.replace(/\/\/ #ifdef MP-WEIXIN([\s\S]*?)\/\/ #endif/g, (_, code) => miniProgram ? code : '')
		.replace(/\/\/ #ifdef APP-PLUS([\s\S]*?)\/\/ #endif/g, '')
	const stubs = `const AppMeta = {}, AppIcon = {}; const tr = value => value; const localeState = { current: 'zh-CN' }; const syncPlatformLanguage = () => {}; const accountState = { user: { id: 'account', saveConsultations: true } }; const restoreSession = async () => {}; const birthState = { owner: '', gender: 'unspecified', revision: 0 }; const birthInformation = async () => {}; const genderSymbol = value => value === 'male' ? '♂' : value === 'female' ? '♀' : ''; let uni;
export const calls = []; const signIn = async () => calls.push('signIn'); const signOut = async () => calls.push('signOut');
export function configure(value = {}) { uni = { getStorageSync() {}, setStorageSync() {}, navigateTo(options) { calls.push(['navigate', options.url]); options.success?.(); }, ...value }; }
export function setUser(value) { accountState.user = value; }
export function setBirth(value) { Object.assign(birthState, value); }
const signInWithWeChat = async () => { calls.push('weChat'); accountState.user = { id: 'wx', username: '微信用户', nickname: '清风小鹿', hasAvatar: false, wechatLinked: true, saveConsultations: true }; return accountState.user; };
const linkWeChat = async () => calls.push('link'); const saveProfile = async value => calls.push(['profile', value]);
let phoneFailure = 0; export function failPhone(status) { phoneFailure = status; }
const bindWeChatPhone = async code => { calls.push(['phone', code]); if (phoneFailure) { if (phoneFailure === 401) accountState.user = null; throw { status: phoneFailure }; } accountState.user = { ...accountState.user, phoneMasked: '****0000' }; };
const removePhone = async () => { calls.push('removePhone'); accountState.user = { ...accountState.user, phoneMasked: '' }; };
	const uploadAvatar = async value => calls.push(['avatar', value]); const downloadAvatar = async () => '/tmp/private.png';
	const accountSessionKey = () => accountState.user?.id || ''; const supportInfo = async () => ({phoneNumber: '', enabled: true}); const fetchSupportUnread = async () => 0;\n`
	const learningStubs = `const bundledCatalog = {}; let watchHistory = []; const readVideoProgress = () => ({}); const videoWatchHistory = () => watchHistory; export function setWatchHistory(value) { watchHistory = value; }\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + learningStubs + script + `\n// ${Math.random()}`).toString('base64')}`)
	const definition = module.default
	const page = definition.data()
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	return { page, module, definition }
}

test('Registration rejects mismatched passwords before an account request', async () => {
	const { page, module } = await profilePage()
	page.registering = true; page.username = 'synthetic'; page.password = 'first'; page.confirmPassword = 'different'
	await page.submit()
	assert.match(page.error, /不一致/)
	assert.deepEqual(module.calls, [])
	assert.equal(page.busy, false)
})

test('Profile omits consultation history and saving settings while preserving account actions', async () => {
	const source = await readFile(new URL('../pages/profile/profile.vue', import.meta.url), 'utf8')
	const template = source.match(/<template>([\s\S]*?)<script>/)[1]
	assert.equal(/openHistory|changeConsent|privacy-card|navigation-card|<switch/.test(template), false)
	assert.equal(/常用服务|隐私设置|保存咨询记录/.test(template), false)
	const { page, module } = await profilePage()
	module.configure()
	assert.equal(page.changeConsent, undefined)
	assert.equal(page.openHistory, undefined)
	await page.logout()
	assert.deepEqual(module.calls, ['signOut'])
})

test('Profile refreshes the video-history entry on return and opens the dedicated history page', async () => {
	const { page, module, definition } = await profilePage()
	module.configure()
	await definition.onShow.call(page)
	assert.equal(page.learningHistoryCount, 0)
	module.setWatchHistory([{ episode: { id: 'first' } }, { episode: { id: 'second' } }])
	await definition.onShow.call(page)
	assert.equal(page.learningHistoryCount, 2)
	page.openLearningHistory()
	assert.deepEqual(module.calls, [['navigate', '/pages/learning/history']])
	module.setUser(null)
	page.openLearningHistory()
	assert.equal(module.calls.length, 1)
})

test('Mini Program entry displays the generated nickname without an extra profile form', async () => {
	const { page, module } = await profilePage(true)
	module.configure(); module.setUser(null)
	const pending = page.wechatEntry()
	assert.equal(page.busy, true)
	await page.wechatEntry()
	await pending
	assert.deepEqual(module.calls, ['weChat'])
	assert.equal(page.openingEditor, false)
	assert.equal(page.displayName, '清风小鹿')
	assert.equal(page.user.saveConsultations, true)
	assert.equal(page.skipProfile, undefined)
	assert.equal(page.user.id, 'wx')
})

test('Native phone authorization uses only a successful code and ignores cancellation or stale users', async () => {
	const { page, module } = await profilePage(true)
	module.configure()
	const user = { id: 'wx', username: '微信用户', nickname: '清风小鹿', wechatLinked: true, phoneMasked: '', saveConsultations: false }
	module.setUser(user)
	page.preparePhone()
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
	assert.deepEqual(module.calls, [])
	assert.equal(page.error, '')
	page.preparePhone()
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail no permission; private detail' } })
	assert.match(page.phoneNotice, /权限/)
	assert.ok(!page.phoneNotice.includes('private'))
	assert.deepEqual(module.calls, [])
	page.preparePhone()
	module.setUser({ ...user, id: 'other' })
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:ok', code: 'old-account-code' } })
	assert.deepEqual(module.calls, [])
	module.setUser(user)
	page.preparePhone()
	const pending = page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:ok', code: 'native-phone-code' } })
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:ok', code: 'duplicate' } })
	await pending
	assert.deepEqual(module.calls, [['phone', 'native-phone-code']])
	assert.equal(page.user.phoneMasked, '****0000')
	assert.equal(page.user.id, 'wx')
	assert.equal(page.user.saveConsultations, false)
})

test('Native phone permission failures stay visible beside the action after foregrounding', async () => {
	const { page, module, definition } = await profilePage(true)
	module.configure()
	module.setUser({ id: 'wx', wechatLinked: true, saveConsultations: false })
	page.preparePhone()
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail no permission' } })
	assert.equal(page.phoneNotice, '当前小程序暂无手机号授权权限。')
	assert.equal(page.error, '')
	assert.deepEqual(module.calls, [])
	await definition.onShow.call(page)
	assert.equal(page.phoneNotice, '当前小程序暂无手机号授权权限。')
	page.preparePhone()
	assert.equal(page.phoneNotice, '')
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail privacy permission is not authorized' } })
	assert.equal(page.phoneNotice, '手机号隐私授权未完成，请重试。')
	page.preparePhone()
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail unknown; private detail' } })
	assert.equal(page.phoneNotice, '微信未完成手机号授权，请重试。')
	assert.ok(!page.phoneNotice.includes('private'))
	definition.watch['user.id'].call(page)
	assert.equal(page.phoneNotice, '')
})

test('Provider phone failures preserve the account and display brief sanitized messages', async () => {
	const { page, module } = await profilePage(true)
	module.configure()
	module.setUser({ id: 'wx', wechatLinked: true, saveConsultations: false })
	for (const status of [400, 403, 429, 503]) {
		module.failPhone(status)
		page.preparePhone()
		await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:ok', code: 'native-phone-code' } })
		assert.ok(page.phoneNotice && page.phoneNotice.length < 40)
		assert.equal(page.user.id, 'wx')
		assert.equal(page.user.saveConsultations, false)
		assert.equal(page.busy, false)
	}
	module.failPhone(401)
	page.preparePhone()
	await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:ok', code: 'expired-session-code' } })
	assert.equal(page.user, null)
	assert.equal(page.error, '登录已过期，请重新登录。')
})

test('Phone removal requires confirmation and does not affect login or history consent', async () => {
	const { page, module } = await profilePage(true)
	let answer
	module.configure({ showModal: options => { answer = options.success } })
	module.setUser({ id: 'wx', wechatLinked: true, phoneMasked: '****0000', saveConsultations: true })
	const cancelled = page.unbindPhone()
	answer({ confirm: false }); await cancelled
	assert.deepEqual(module.calls, [])
	const confirmed = page.unbindPhone()
	await page.unbindPhone()
	answer({ confirm: true }); await confirmed
	assert.deepEqual(module.calls, ['removePhone'])
	assert.equal(page.user.phoneMasked, '')
	assert.equal(page.user.id, 'wx')
	assert.equal(page.user.saveConsultations, true)
})

test('An account arriving from startup opens the separate optional editor once, independently of history consent', async () => {
	const { page, module, definition } = await profilePage(true)
	const storage = new Map()
	module.configure({ getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) })
	module.setUser({ id: 'startup', username: '微信用户', nickname: '', hasAvatar: false, wechatLinked: true, saveConsultations: false })
	page.promptProfile()
	assert.equal(page.openingEditor, true)
	assert.deepEqual(module.calls, [['navigate', '/pages/profile/edit']])
	assert.equal(page.user.saveConsultations, false)
	await definition.onShow.call(page)
	assert.equal(page.openingEditor, false)
	assert.equal(module.calls.length, 1)
	assert.equal(storage.get('wellness_profile_prompted_startup'), true)
})

test('Legacy Mini Program linking never registers a replacement account', async () => {
	const { page, module } = await profilePage(true)
	module.configure()
	page.linkingExisting = true; page.username = 'existing'; page.password = 'synthetic'
	await page.submit()
	assert.deepEqual(module.calls, ['signIn', 'link'])
	assert.equal(page.password, '')
	assert.equal(page.registering, false)
})

test('Mini Program and App profile edit entries navigate once, recover failed pushes and never expand inline', async () => {
	for (const mini of [false, true]) {
		const { page, module, definition } = await profilePage(mini)
		module.configure()
		module.setUser({ id: 'account', nickname: '已有昵称', saveConsultations: true })
		page.editProfile(); page.editProfile()
		assert.deepEqual(module.calls, [['navigate', '/pages/profile/edit']])
		assert.equal(page.updateProfile, undefined)
		assert.equal(page.nickname, undefined)
		await definition.onShow.call(page)
		let failure
		module.configure({ navigateTo(options) { failure = options.fail } })
		page.editProfile(); failure()
		assert.equal(page.openingEditor, false)
		assert.ok(page.error)
		module.setUser(null); page.editProfile()
		assert.equal(page.openingEditor, false)
	}
})


test('Profile separates settings and Yunqi while showing only the saved scoped gender symbol', async () => {
 const { page, module } = await profilePage()
 module.setBirth({ owner: 'account', gender: 'male' }); assert.equal(page.symbol, '♂')
 module.setBirth({ gender: 'female' }); assert.equal(page.symbol, '♀')
 module.setBirth({ owner: 'other' }); assert.equal(page.symbol, '')
 module.setBirth({ owner: 'account', gender: 'unspecified' }); assert.equal(page.symbol, '')
 module.setBirth({ gender: 'male' }); module.setUser({ id: 'account', saveConsultations: false }); assert.equal(page.symbol, '')
 const source = await readFile(new URL('../pages/profile/profile.vue', import.meta.url), 'utf8')
 assert.match(source, /@click="openBirth"/); assert.match(source, /@click="openYunqi"/)
 assert.match(source, /\.account-gender\.male \{ color: #1674bc/); assert.match(source, /\.account-gender\.female \{ color: #c7354e/)
 assert.doesNotMatch(source, /出生信息与五运六气/)
})
