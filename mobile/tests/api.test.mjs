import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('Schema rejection gives a safe localized question error rather than raw validation details', async () => {
	const { api, calls } = await transport()
	for (const locale of ['zh-CN', 'en-US']) {
		const pending = api.startChat({ conversationId: 'chat', turnId: 'turn', question: '测试问题', locale })
		calls.at(-1).success({ statusCode: 422, data: { detail: [{ type: 'extra_forbidden', loc: ['body', 'turnId'], input: 'private-input' }] } })
		await assert.rejects(pending, error => error.status === 422 && (locale === 'en-US' ? /not submitted/ : /问题未提交/).test(error.message) && !/private-input|extra_forbidden|Request rejected/.test(error.message))
	}
})

test('Stop and single-message deletion validate identity, completion, and quote metadata', async () => {
	const { api, calls, login } = await transport()
	await login()
	const value = { id: 'chat', messages: [{ id: 'turn-user', role: 'user', content: '问题', stopped: true }], pending: null }
	const stopping = api.cancelChat('chat', 'turn')
	assert.ok(calls.at(-1).url.endsWith('/conversations/chat/turns/turn/cancel'))
	assert.equal(calls.at(-1).method, 'POST')
	calls.at(-1).success({ statusCode: 200, data: { conversation: value } })
	assert.deepEqual(await stopping, value)
	const removing = api.deleteMessage('chat', 'turn-user')
	assert.equal(calls.at(-1).method, 'DELETE')
	assert.ok(calls.at(-1).url.endsWith('/conversations/chat/messages/turn-user'))
	calls.at(-1).success({ statusCode: 200, data: { conversation: value } })
	await assert.rejects(removing, /Deletion was not confirmed/)
	for (const mutate of [() => api.cancelChat('chat', 'turn'), () => api.deleteMessage('chat', 'turn-user')]) {
		// Each late/wrong-conversation envelope must fail closed.
		const mutation = mutate()
		calls.at(-1).success({ statusCode: 200, data: { conversation: { ...value, id: 'other' } } })
		await assert.rejects(mutation)
	}
	for (const quote of [{ id: 'q', role: 'system', content: 'bad' }, { id: 'q', role: 'user', content: 'x'.repeat(2001) }]) assert.throws(() => api.validateConversation({ ...value, messages: [{ ...value.messages[0], quote }] }))
	assert.deepEqual(api.validateConversation({ ...value, messages: [{ ...value.messages[0], quote: { id: 'q', role: 'assistant', content: '参考内容' } }] }).messages[0].quote.role, 'assistant')
})

test('Private image transfers use bearer headers, validate metadata and never expose public URLs', async () => {
	const { api, calls, login } = await transport()
	await login(true)
	const image = { id: '7c807c9f-c91d-48b0-964d-50fd6533f1a1', mimeType: 'image/jpeg', bytes: 512, width: 100, height: 80 }
	const uploading = api.uploadChatImage('chat', 'local.png')
	assert.ok(calls.at(-1).url.endsWith('/conversations/chat/images'))
	assert.equal(calls.at(-1).header.Authorization, 'Bearer synthetic-session-token-for-testing')
	assert.equal(calls.at(-1).name, 'file')
	calls.at(-1).success({ statusCode: 201, data: JSON.stringify({ image }) })
	assert.deepEqual(await uploading, image)
	const downloading = api.downloadChatImage('chat', image.id)
	assert.ok(!calls.at(-1).url.includes('token')); assert.ok(calls.at(-1).header.Authorization)
	calls.at(-1).success({ statusCode: 200, tempFilePath: 'private-temporary.jpg' })
	assert.equal(await downloading, 'private-temporary.jpg')
	assert.throws(() => api.validateConversation({ id: 'chat', messages: [{ id: 'user', role: 'user', content: '', images: [{ ...image, id: '../../private' }] }] }))
	assert.throws(() => api.validateConversation({ id: 'chat', messages: [{ id: 'user', role: 'user', content: '', images: [image, image] }] }))
	const deleting = api.removeChatImage('chat', image.id)
	assert.equal(calls.at(-1).method, 'DELETE'); calls.at(-1).success({ statusCode: 204 }); await deleting
})

test('A late image upload cannot attach its response to a different account', async () => {
	const { api, calls, login } = await transport(); await login(true)
	const pending = api.uploadChatImage('chat', 'old-owner.png')
	const upload = calls.at(-1)
	await login(true)
	upload.success({ statusCode: 201, data: { image: { id: '7c807c9f-c91d-48b0-964d-50fd6533f1a1', mimeType: 'image/jpeg', bytes: 512, width: 100, height: 80 } } })
	await assert.rejects(pending, /Account changed/)
})

async function transport({ mode = 'production', hostname } = {}) {
	const storage = new Map()
	const calls = []
	globalThis.uni = {
		getStorageSync: key => storage.get(key),
		setStorageSync: (key, value) => storage.set(key, value),
		removeStorageSync: key => storage.delete(key),
		request: options => calls.push(options),
		uploadFile: options => calls.push(options),
		downloadFile: options => calls.push(options),
		login: options => calls.push(options)
	}
	const source = (await readFile(new URL('../common/api.js', import.meta.url), 'utf8'))
		.replace("import { reactive } from 'vue'", 'const reactive = value => value')
		.replace("'./birth-context.js'", JSON.stringify(new URL('../common/birth-context.js', import.meta.url).href))
		.replace("'./chat-images.js'", JSON.stringify(new URL('../common/chat-images.js', import.meta.url).href))
		.replaceAll('process.env.NODE_ENV', JSON.stringify(mode))
	const origin = `const location = ${hostname ? JSON.stringify({ protocol: 'http:', hostname }) : 'undefined'}\n`
	const api = await import(`data:text/javascript;base64,${Buffer.from(origin + source + `\n// ${Math.random()}`).toString('base64')}`)
	async function login(saveConsultations = false) {
		const promise = api.signIn('synthetic-user', 'synthetic-password')
		calls.at(-1).success({ statusCode: 200, data: {
			user: { id: 'synthetic-account', username: 'synthetic-user', saveConsultations },
			accessToken: 'synthetic-session-token-for-testing', tokenType: 'Bearer'
		} })
		await promise
	}
	return { api, calls, storage, login }
}

test('Completion waiting uses one bounded native status GET and keeps legacy reads immediate', async () => {
	const { api, calls } = await transport()
	const conversation = { id: 'chat', messages: [], pending: null }
	const ordinary = api.getConversation('chat')
	assert.ok(calls.at(-1).url.endsWith('/conversations/chat'))
	calls.at(-1).success({ statusCode: 200, data: { conversation } })
	await ordinary
	const waiting = api.getConversation('chat', { waitMs: 10000 })
	assert.ok(calls.at(-1).url.endsWith('/conversations/chat?waitMs=10000'))
	assert.equal(calls.at(-1).method, 'GET')
	assert.equal(calls.at(-1).timeout, 15000)
	calls.at(-1).success({ statusCode: 200, data: { conversation } })
	assert.deepEqual(await waiting, conversation)
	const count = calls.length
	for (const waitMs of [-1, 10001, 1.5, '10000', NaN]) await assert.rejects(api.getConversation('chat', { waitMs }), /Invalid completion wait/)
	assert.equal(calls.length, count, 'Invalid waits must never submit requests')
})

test('Bearer transport, 401 revocation and safe network failure', async () => {
	const { api, calls, storage, login } = await transport()
	await login()
	const promise = api.request('/bootstrap')
	assert.match(calls.at(-1).header.Authorization, /^Bearer /)
	assert.equal(calls.at(-1).timeout, 15000)
	calls.at(-1).success({ statusCode: 401, data: { detail: 'Please sign in.' } })
	await assert.rejects(promise, error => error.status === 401)
	assert.equal(api.accountState.user, null)
	assert.equal(storage.has('wellness_session'), false)
	const offline = api.request('/health')
	calls.at(-1).fail({ errMsg: 'untrusted transport detail' })
	await assert.rejects(offline, error => !error.message.includes('untrusted'))
})

test('WeChat entry sends only a fresh code and consumes the normal session envelope', async () => {
	const { api, calls, storage } = await transport()
	const pending = api.signInWithWeChat()
	assert.equal(calls.at(-1).provider, 'weixin')
	calls.at(-1).success({ code: 'synthetic-one-use-code' })
	await Promise.resolve()
	assert.deepEqual(calls.at(-1).data, { code: 'synthetic-one-use-code' })
	assert.ok(calls.at(-1).url.endsWith('/auth/wechat/mini'))
	assert.equal(calls.at(-1).header.Authorization, undefined)
	calls.at(-1).success({ statusCode: 200, data: { user: { id: 'wx-user', username: '微信用户', saveConsultations: false, nickname: '', hasAvatar: false, wechatLinked: true }, accessToken: 'synthetic-wechat-session-token', tokenType: 'Bearer' } })
	assert.equal((await pending).id, 'wx-user')
	assert.equal(storage.get('wellness_session'), 'synthetic-wechat-session-token')
})

test('Cancelled or late native WeChat login cannot create or switch an account', async () => {
	const { api, calls, login } = await transport()
	const cancelled = api.signInWithWeChat()
	calls.at(-1).fail({ errMsg: 'private native message' })
	await assert.rejects(cancelled, error => !error.message.includes('private'))
	assert.equal(api.accountState.user, null)
	await login()
	const pending = api.signInWithWeChat()
	const native = calls.at(-1)
	const logout = api.signOut()
	calls.at(-1).success({ statusCode: 204 })
	await logout
	native.success({ code: 'stale-code' })
	await assert.rejects(pending, error => error.status === 409)
	assert.equal(api.accountState.user, null)
})

test('Linking uses the existing session and invalid code does not revoke it', async () => {
	const { api, calls, login } = await transport()
	await login()
	const pending = api.linkWeChat()
	calls.at(-1).success({ code: 'new-code' })
	await Promise.resolve()
	assert.ok(calls.at(-1).url.endsWith('/auth/wechat/mini/link'))
	assert.match(calls.at(-1).header.Authorization, /^Bearer /)
	calls.at(-1).success({ statusCode: 400, data: { detail: 'Code expired.' } })
	await assert.rejects(pending, error => error.status === 400)
	assert.equal(api.accountState.user.id, 'synthetic-account')
})

test('Phone binding sends the native code with the session and keeps only masked display data', async () => {
	const { api, calls, storage, login } = await transport()
	await login()
	const user = { ...api.accountState.user, wechatLinked: true, phoneMasked: '****0000' }
	const pending = api.bindWeChatPhone('native-phone-code')
	assert.ok(calls.at(-1).url.endsWith('/auth/wechat/mini/phone'))
	assert.deepEqual(calls.at(-1).data, { code: 'native-phone-code' })
	assert.match(calls.at(-1).header.Authorization, /^Bearer /)
	calls.at(-1).success({ statusCode: 200, data: { user } })
	await pending
	assert.deepEqual(api.accountState.user, user)
	assert.ok(!JSON.stringify([...storage]).includes('0000'))
	const clear = api.removePhone()
	assert.equal(calls.at(-1).method, 'DELETE')
	assert.ok(calls.at(-1).url.endsWith('/auth/phone'))
	calls.at(-1).success({ statusCode: 200, data: { user: { ...user, phoneMasked: '' } } })
	await clear
	assert.equal(api.accountState.user.phoneMasked, '')
})

test('Phone permission errors and malformed or late responses never switch the account', async () => {
	const { api, calls, login } = await transport()
	await login()
	const user = api.accountState.user
	const denied = api.bindWeChatPhone('denied-code')
	calls.at(-1).success({ statusCode: 403, data: { detail: 'Not enabled.' } })
	await assert.rejects(denied, error => error.status === 403)
	assert.equal(api.accountState.user, user)
	const invalid = api.bindWeChatPhone('invalid-response')
	calls.at(-1).success({ statusCode: 200, data: { user: { ...user, phoneMasked: '+8613800000000' } } })
	await assert.rejects(invalid, /Invalid profile/)
	assert.equal(api.accountState.user, user)
	const pending = api.bindWeChatPhone('late-code')
	const old = calls.at(-1)
	const logout = api.signOut()
	calls.at(-1).success({ statusCode: 204 }); await logout
	old.success({ statusCode: 200, data: { user: { ...user, phoneMasked: '****0000' } } })
	await assert.rejects(pending, error => error.status === 409)
	assert.equal(api.accountState.user, null)
})

test('Profile and private avatar requests keep consent and reject stale account data', async () => {
	const { api, calls, login } = await transport()
	await login()
	const user = { ...api.accountState.user, nickname: '浚民', hasAvatar: true, wechatLinked: true }
	const profile = api.saveProfile('浚民')
	assert.deepEqual(calls.at(-1).data, { nickname: '浚民' })
	calls.at(-1).success({ statusCode: 200, data: { user } })
	await profile
	assert.equal(api.accountState.user.saveConsultations, false)
	const upload = api.uploadAvatar('/tmp/synthetic-avatar.png')
	assert.ok(calls.at(-1).url.endsWith('/auth/avatar'))
	assert.equal(calls.at(-1).name, 'file')
	calls.at(-1).success({ statusCode: 200, data: JSON.stringify({ user }) })
	await upload
	const download = api.downloadAvatar()
	const old = calls.at(-1)
	assert.match(old.header.Authorization, /^Bearer /)
	assert.ok(!old.url.includes('token='))
	const logout = api.signOut()
	calls.at(-1).success({ statusCode: 204 })
	await logout
	old.success({ statusCode: 200, tempFilePath: '/tmp/previous-account.png' })
	await assert.rejects(download, error => error.status === 409)
	assert.equal(api.accountState.user, null)
})

test('Late response cannot restore a revoked account', async () => {
	const { api, calls, login } = await transport()
	await login()
	const old = api.request('/bootstrap')
	const oldCall = calls.at(-1)
	const logout = api.signOut()
	calls.at(-1).success({ statusCode: 204 })
	await logout
	oldCall.success({ statusCode: 200, data: { private: 'synthetic old-account data' } })
	await assert.rejects(old, error => error.status === 409)
	assert.equal(api.accountState.user, null)
})

test('Task identity and conversation shapes fail closed', async () => {
	const { api, calls, login } = await transport()
	await login()
	const request = api.startChat({ conversationId: 'expected', question: 'Synthetic question' })
	calls.at(-1).success({ statusCode: 202, data: { state: 'running', conversationId: 'other', turnId: 'id' } })
	await assert.rejects(request, /Invalid task/)
	const wrongTurn = api.startChat({ conversationId: 'expected', turnId: 'expected-turn', question: 'Synthetic question' })
	calls.at(-1).success({ statusCode: 202, data: { state: 'running', conversationId: 'expected', turnId: 'other-turn' } })
	await assert.rejects(wrongTurn, /Invalid task/)
	const identifiers = Array.from({ length: 200 }, () => api.createTurnId())
	assert.equal(new Set(identifiers).size, identifiers.length)
	for (const identifier of identifiers) assert.match(identifier, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
	assert.throws(() => api.validateConversation({ id: 'id', messages: [{ id: 'message', role: 'system', content: 'Untrusted' }] }), /Invalid conversation/)
	const pending = api.validateConversation({ id: 'id', messages: [], pending: { stage: 'answer', startedAt: 1 } })
	assert.equal(pending.pending.stage, 'answer')
	const queued = api.validateConversation({ id: 'id', messages: [], pending: { stage: 'queued', startedAt: 1, queuePosition: 192, pollAfterMs: 5000 } })
	assert.equal(queued.pending.queuePosition, 192)
	for (const queuePosition of [-1, 1.5, '200', NaN]) assert.throws(() => api.validateConversation({ id: 'id', messages: [], pending: { stage: 'queued', startedAt: 1, queuePosition } }), /Invalid queue/)
	for (const pollAfterMs of [0, 999, 15001, '5000', Infinity]) assert.throws(() => api.validateConversation({ id: 'id', messages: [], pending: { stage: 'queued', startedAt: 1, pollAfterMs } }), /Invalid polling/)
})

test('Native multipart upload carries auth and parses JSON errors', async () => {
	const { api, calls, login } = await transport()
	await login()
	const upload = api.uploadDocument('private-library', '/synthetic/path.txt', 'notes.txt')
	assert.equal(calls.at(-1).name, 'file')
	assert.equal(calls.at(-1).formData.filename, 'notes.txt')
	assert.match(calls.at(-1).header.Authorization, /^Bearer /)
	calls.at(-1).success({ statusCode: 409, data: JSON.stringify({ detail: 'Duplicate document.' }) })
	await assert.rejects(upload, error => error.status === 409)
})

test('Production origin cannot be replaced by arbitrary URLs', async () => {
	const { api, storage } = await transport()
	storage.set('wellness_development_api', 'https://untrusted.example/api/v1')
	assert.equal(api.apiBase(), 'https://health.linkwise.site/api/v1')
	assert.throws(() => api.setDevelopmentApiBase('https://untrusted.example/api/v1'))
	storage.set('wellness_development_api', 'http://127.0.0.1:18085/api/v1')
	assert.equal(api.apiBase(), 'https://health.linkwise.site/api/v1')
})

test('Local Web development connects without a manual console setup', async () => {
	for (const hostname of ['localhost', '127.0.0.1']) {
		const { api, calls } = await transport({ mode: 'development', hostname })
		assert.equal(api.apiBase(), `http://${hostname}:18085/api/v1`)
		const pending = api.request('/health', { authenticated: false })
		assert.equal(calls.at(-1).url, `http://${hostname}:18085/api/v1/health`)
		calls.at(-1).success({ statusCode: 200, data: { status: 'ok' } })
		await pending
	}
})

test('Explicit LAN development origin takes precedence and clears the session', async () => {
	const { api, storage, login } = await transport({ mode: 'development', hostname: 'localhost' })
	await login()
	api.setDevelopmentApiBase('http://192.168.1.10:18085/api/v1')
	assert.equal(api.apiBase(), 'http://192.168.1.10:18085/api/v1')
	assert.equal(api.accountState.user, null)
	assert.equal(storage.has('wellness_session'), false)
	assert.throws(() => api.setDevelopmentApiBase('https://untrusted.example/api/v1'))
})

test('Other Web origins and native development have no automatic local routing', async () => {
	for (const hostname of [undefined, 'untrusted.example', '192.168.1.10']) {
		const { api } = await transport({ mode: 'development', hostname })
		assert.equal(api.apiBase(), 'https://health.linkwise.site/api/v1')
	}
})

test('Translation transport uses short native requests and validates job, locale and polling identity', async () => {
	const { api, calls, login } = await transport()
	await login()
	const job = { id: 'job', locale: 'en-US', state: 'queued', messages: [], error: null, pollAfterMs: 1500 }
	const started = api.startTranslation('saved', 'en-US')
	assert.ok(calls.at(-1).url.endsWith('/conversations/saved/translation'))
	assert.equal(calls.at(-1).timeout, 15000)
	assert.deepEqual(calls.at(-1).data, { locale: 'en-US' })
	calls.at(-1).success({ statusCode: 202, data: { translation: job } })
	assert.equal((await started).id, 'job')
	for (const invalid of [{ ...job, locale: 'zh-CN' }, { ...job, id: 'other' }, { ...job, pollAfterMs: 0 }, { ...job, messages: [{ id: 'a', content: 5 }] }]) {
		const polled = api.getTranslation('saved', 'job', 'en-US')
		calls.at(-1).success({ statusCode: 200, data: { translation: invalid } })
		await assert.rejects(polled, /translation|Translation/)
	}
})

test('Profile instructions use authenticated AI updates without device persistence', async () => {
	const { api, calls, storage, login } = await transport()
	await login()
	for (const [method, notes] of [['GET', ''], ['PUT', '自述：花生过敏。'], ['DELETE', '']]) {
		const pending = api.healthMemory(method, notes, 2)
		assert.ok(calls.at(-1).url.endsWith('/auth/health-memory'))
		assert.match(calls.at(-1).header.Authorization, /^Bearer /)
		assert.equal(calls.at(-1).method, method)
		assert.deepEqual(calls.at(-1).data, method === 'PUT' ? { instruction: notes, revision: 2, locale: 'zh-CN' } : undefined)
		calls.at(-1).success({ statusCode: 200, data: { healthMemory: { notes, updatedAt: notes ? 1 : null, revision: 3 } } })
		assert.equal((await pending).notes, notes)
	}
	assert.deepEqual([...storage.keys()], ['wellness_session'])
	const invalid = api.healthMemory()
	calls.at(-1).success({ statusCode: 200, data: { healthMemory: { notes: 'x'.repeat(2001), updatedAt: 1, revision: 1 } } })
	await assert.rejects(invalid, /Invalid health memory/)
	const stale = api.healthMemory()
	const response = calls.at(-1)
	const logout = api.signOut(); calls.at(-1).success({ statusCode: 204 }); await logout
	response.success({ statusCode: 200, data: { healthMemory: { notes: 'Private stale note', updatedAt: 1, revision: 1 } } })
	await assert.rejects(stale, error => error.status === 409)
})

const birthQi = { version: 'dahan-six-qi-v1', timezone: 'Asia/Shanghai', boundaryDay: false, candidates: [{ year: 2026, ganzhi: '丙午', annualMovement: '水运', movementStrength: '太过', governingQi: '少阴君火', earthQi: '阳明燥金', phase: '二之气', mainQi: '少阴君火', guestQi: '厥阴风木', startDate: '2026-03-20', endDate: '2026-05-21' }] }
const genderEnvelope = gender => ({ birthProfile: null, gender, currentYunqi: birthQi })
test('Independent gender sync updates only account-scoped memory, rejects pre-write reads and clears on signout', async () => {
 const { api, calls, storage, login } = await transport(); await login(true)
 const first = api.birthInformation(); const oldRead = calls.at(-1)
 const saving = api.birthInformation('PATCH', { gender: 'male' })
 assert.deepEqual(calls.at(-1).data, { gender: 'male' })
 calls.at(-1).success({ statusCode: 200, data: genderEnvelope('male') }); await saving
 assert.equal(api.birthState.gender, 'male'); assert.equal(api.birthState.owner, api.accountState.user.id)
 const revision = api.birthState.revision
 oldRead.success({ statusCode: 200, data: genderEnvelope('unspecified') }); await assert.rejects(first, error => error.status === 409)
 assert.equal(api.birthState.gender, 'male')
 const read = api.birthInformation(); calls.at(-1).success({ statusCode: 200, data: genderEnvelope('female') }); await read
 assert.equal(api.birthState.gender, 'female'); assert.equal(api.birthState.revision, revision, 'Reads never start refresh loops')
 assert.doesNotMatch(JSON.stringify([...storage]), /gender|birthProfile|female|male/)
 const logout = api.signOut(); calls.at(-1).success({ statusCode: 204 }); await logout
 assert.equal(api.birthState.owner, ''); assert.equal(api.birthState.gender, 'unspecified')
})

test('Birth transport fails closed for malformed gender, failed writes, late owners and withdrawn consent', async () => {
 const { api, calls, login } = await transport(); await login(true)
 const invalid = api.birthInformation(); calls.at(-1).success({ statusCode: 200, data: genderEnvelope('other') }); await assert.rejects(invalid, /Invalid birth/)
 assert.equal(api.birthState.owner, '')
 const failed = api.birthInformation('PATCH', { gender: 'male' }); calls.at(-1).fail(); await assert.rejects(failed)
 assert.equal(api.birthState.gender, 'unspecified')
 const saving = api.birthInformation('PATCH', { gender: 'female' }); const oldWrite = calls.at(-1)
 const consent = api.saveConsent(false); calls.at(-1).success({ statusCode: 200, data: { user: { ...api.accountState.user, saveConsultations: false } } }); await consent
 oldWrite.success({ statusCode: 200, data: genderEnvelope('female') }); await assert.rejects(saving, error => error.status === 409)
 assert.equal(api.birthState.owner, ''); assert.equal(api.birthState.gender, 'unspecified')
 await login(true)
 const late = api.birthInformation(); const lateRead = calls.at(-1)
 const logout = api.signOut(); calls.at(-1).success({ statusCode: 204 }); await logout
 lateRead.success({ statusCode: 200, data: genderEnvelope('male') }); await assert.rejects(late, error => error.status === 409)
 assert.equal(api.birthState.owner, '')
})


test('New readers wait for a hidden-view autosave and overlapping writes cannot race', async () => {
 const { api, calls, login } = await transport(); await login(true)
 const saving = api.birthInformation('PATCH', { gender: 'female' }); const write = calls.at(-1), count = calls.length
 const reading = api.birthInformation(); assert.equal(calls.length, count)
 await assert.rejects(api.birthInformation('PATCH', { gender: 'male' }), error => error.status === 409)
 assert.equal(calls.length, count)
 write.success({ statusCode: 200, data: genderEnvelope('female') }); await saving
 assert.equal(calls.at(-1).method, 'GET'); calls.at(-1).success({ statusCode: 200, data: genderEnvelope('female') }); await reading
 assert.equal(api.birthState.gender, 'female')
})
