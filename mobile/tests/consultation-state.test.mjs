import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }

const savedConversation = (messages = [], pending = null) => ({ id: 'chat', messages, pending, settings: { expertId: 'integrative' } })

test('Only accepted active turns wait for completion; initial and uncertain reads stay immediate', async t => {
	t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1800000000000 })
	for (const [isReplying, accepting, pendingTurnId, expected, options] of [[false, false, '', 0], [true, true, 'turn', 0], [true, false, '', 0], [true, false, 'turn', 10000], [true, false, 'turn', 0, { waitForCompletion: false }]]) {
		const { page, configureChat } = await consultationPage()
		page.conversationId = 'chat'; page.pollingVisible = true
		Object.assign(page, { isReplying, accepting, pendingTurnId })
		let requested
		configureChat({ get: async (id, options) => { requested = { id, ...options }; return savedConversation() } })
		await page.refreshConversation(options)
		assert.deepEqual(requested, { id: 'chat', waitMs: expected })
		page.stopPolling(); page.stopElapsedTimer()
	}
})

test('Thinking seconds start before acceptance, advance locally and stop on completion', async t => {
	t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1800000000000 })
	const { page, configureChat } = await consultationPage()
	page.pollingVisible = true; page.conversationId = 'chat'; page.messageText = '计时测试'
	const acceptance = deferred()
	let conversation = savedConversation([{ id: 'created-turn-user', role: 'user', content: '计时测试' }], { turnId: 'created-turn', stage: 'queued', startedAt: Date.now() + 2000, pollAfterMs: 15000 })
	configureChat({ start: () => acceptance.promise, get: async () => conversation })
	const sending = page.sendMessage()
	assert.equal(page.progressText, '行业专家AI正在思考分析中... 0s')
	t.mock.timers.tick(2100)
	assert.equal(page.progressText, '行业专家AI正在思考分析中... 2s')
	const timer = page.elapsedTimer
	acceptance.resolve({ turnId: 'created-turn' }); await sending
	assert.match(page.progressText, /2s$/)
	assert.equal(page.elapsedTimer, timer, 'Acceptance must not create a second interval')
	conversation.pending.stage = 'answer'; page.applyConversation(conversation)
	t.mock.timers.tick(1000)
	assert.equal(page.progressText, '行业专家AI正在思考分析中... 3s')
	conversation = savedConversation([...conversation.messages, { id: 'created-turn-assistant', role: 'assistant', content: '合成回答' }])
	page.applyConversation(conversation)
	assert.equal(page.isReplying, false)
	assert.equal(page.elapsedTimer, null)
	t.mock.timers.tick(5000)
	assert.equal(page.elapsedSeconds, 3)
})

test('Restored thinking time catches up after hiding and clears on unload or a different turn', async t => {
	t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1800000000000 })
	const { page, configureChat, onHide, onShow, onUnload } = await consultationPage()
	const conversation = savedConversation([], { turnId: 'restored-turn', stage: 'answer', startedAt: Date.now() - 12500, pollAfterMs: 15000 })
	configureChat({ get: async () => conversation })
	page.pollingVisible = true; page.conversationId = 'chat'; page.applyConversation(conversation)
	assert.equal(page.progressText, '行业专家AI正在思考分析中... 12s')
	t.mock.timers.tick(1500)
	assert.equal(page.elapsedSeconds, 14)
	onHide()
	assert.equal(page.elapsedTimer, null)
	t.mock.timers.tick(6000)
	assert.equal(page.elapsedSeconds, 14)
	await onShow()
	assert.equal(page.elapsedSeconds, 20)
	t.mock.timers.tick(1000)
	assert.equal(page.elapsedSeconds, 21)
	onUnload()
	assert.equal(page.elapsedTimer, null)
	t.mock.timers.tick(3000)
	assert.equal(page.elapsedSeconds, 21)
	page.isReplying = false; page.pollingVisible = true
	page.openSavedConversation(savedConversation([], { turnId: 'other-turn', stage: 'answer', startedAt: Date.now() - 2000, pollAfterMs: 15000 }))
	assert.equal(page.elapsedSeconds, 2, 'A different saved task must not inherit an old start time')
	page.resetConversation()
	assert.equal(page.elapsedTimer, null)
	assert.equal(page.elapsedSeconds, 0)
})

test('Confirmed stop, definite rejection and account or consent changes release the thinking timer', async t => {
	t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1800000000000 })
	for (const outcome of ['stop', 'reject', 'account', 'consent']) {
		const { page, configureChat, setUser, onAccountChange, onConsentChange } = await consultationPage()
		page.pollingVisible = true; page.conversationId = 'chat'; page.messageText = '合成计时问题'
		const acceptance = deferred()
		configureChat({ start: () => acceptance.promise, cancel: async () => savedConversation([{ id: 'created-turn-user', role: 'user', content: '合成计时问题', stopped: true }]) })
		const sending = page.sendMessage()
		t.mock.timers.tick(1100)
		assert.equal(page.elapsedSeconds, 1)
		if (outcome === 'stop') await page.stopGenerating()
		if (outcome === 'reject') acceptance.reject(Object.assign(new Error('Rejected'), { status: 422 }))
		if (outcome === 'account') { setUser({ id: 'other', saveConsultations: true }); onAccountChange() }
		if (outcome === 'consent') { setUser({ id: 'account', saveConsultations: false }); onConsentChange(false) }
		if (outcome !== 'reject') acceptance.resolve({ turnId: 'created-turn' })
		await sending
		assert.equal(page.isReplying, false, outcome)
		assert.equal(page.elapsedTimer, null, outcome)
		const elapsed = page.elapsedSeconds
		t.mock.timers.tick(3000)
		assert.equal(page.elapsedSeconds, elapsed, outcome)
	}
})

test('A status read with no conversation or a deleted conversation releases elapsed updates', async t => {
	t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1800000000000 })
	for (const outcome of ['missing', 'deleted']) {
		const { page, configureChat } = await consultationPage()
		const acceptance = deferred()
		configureChat({ start: () => acceptance.promise, get: async () => { throw Object.assign(new Error('Not found'), { status: 404 }) } })
		page.pollingVisible = true; page.conversationId = 'chat'; page.messageText = '合成状态问题'
		const sending = page.sendMessage()
		t.mock.timers.tick(1000)
		if (outcome === 'missing') page.conversationId = ''
		await page.refreshConversation()
		assert.equal(page.isReplying, false)
		assert.equal(page.elapsedTimer, null, outcome)
		acceptance.resolve({ turnId: 'created-turn' }); await sending
	}
})

test('Long multiline quotes become a short single-line preview without changing the source', async () => {
	const { page } = await consultationPage()
	const content = '“饮食有节”不是吃得越少越好，而是三餐规律。\n\n1. 早餐：温和启动\n起床后可在有食欲时规律进餐。\n\n2. 午餐：作为三餐主体。'.repeat(30)
	page.messages = [{ id: 'source-assistant', role: 'expert', content }]
	const preview = page.quoteText({ id: 'source-assistant', role: 'assistant' })
	assert.ok(Array.from(preview).length <= 33, 'The preview must not fill the composer')
	assert.doesNotMatch(preview, /[\r\n\t]/)
	assert.match(preview, /…$/)
	assert.equal(page.messages[0].content, content)
	page.messages[0].content = '你好\n\n  早安\t世界'
	assert.equal(page.quoteText({ id: 'source-assistant' }), '你好 早安 世界')
	page.messages[0].content = '😀'.repeat(40)
	assert.equal(page.quoteText({ id: 'source-assistant' }), '😀'.repeat(32) + '…')
})

test('The submitted question appears before draft creation and acceptance, then reconciles once', async () => {
	const { page, configureChat } = await consultationPage()
	page.messageText = '饮食有节，具体在三餐中怎么做？'; page.backendConnected = true
	const draft = deferred(), acceptance = deferred()
	configureChat({ create: () => draft.promise, start: () => acceptance.promise })
	const sending = page.sendMessage()
	assert.equal(page.messages.filter(item => item.role === 'user' && item.content === page.submissionQuestion).length, 1)
	assert.equal(page.messageText, '')
	assert.equal(page.progressText, '行业专家AI正在思考分析中... 0s')
	draft.resolve(savedConversation()); await new Promise(resolve => setImmediate(resolve))
	assert.equal(page.messages.filter(item => item.role === 'user').length, 1)
	acceptance.resolve({ turnId: 'created-turn' }); await sending
	page.applyConversation(savedConversation([{ id: 'created-turn-user', role: 'user', content: page.submissionQuestion }], { turnId: 'created-turn', stage: 'queued', startedAt: Date.now() }))
	assert.equal(page.messages.filter(item => item.role === 'user').length, 1)
	assert.equal(page.messages[0].id, 'created-turn-user')
	assert.match(page.progressText, /排队中/)
	page.applyConversation(savedConversation([{ id: 'created-turn-user', role: 'user', content: page.submissionQuestion }, { id: 'created-turn-assistant', role: 'assistant', content: '三餐规律。' }]))
	assert.equal(page.isReplying, false)
	assert.equal(page.messages.length, 2)
})

test('Definite rejection restores the draft and quote and permits one explicit retry', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.messageText = '请解释引用'; page.backendConnected = true
	page.messages = [{ id: 'source-assistant', role: 'expert', content: '原回答' }]
	page.quotedMessage = { id: 'source-assistant', role: 'assistant' }
	let attempts = 0
	configureChat({ start: async () => { attempts++; throw Object.assign(new Error('问题未提交，请稍后重试。'), { status: 422 }) } })
	await page.sendMessage()
	assert.equal(attempts, 1)
	assert.equal(page.isReplying, false)
	assert.equal(page.canSend, true)
	assert.equal(page.messageText, '请解释引用')
	assert.equal(page.messages.length, 1)
	assert.equal(page.localQuestion, null)
	assert.equal(page.quotedMessage.id, 'source-assistant')
	assert.match(page.error, /问题未提交/)
	configureChat({ start: async () => { attempts++; return { turnId: 'created-turn' } } })
	await page.sendMessage()
	assert.equal(attempts, 2)
	assert.equal(page.messages.filter(item => item.role === 'user').length, 1)
	assert.equal(page.quotedMessage, null)
})

test('Uncertain submission keeps its question visible and blocks duplicate submission until status confirms it', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.messageText = '网络中断时的问题'; page.backendConnected = true
	let attempts = 0
	configureChat({ start: async () => { attempts++; throw new Error('Disconnected') }, get: async () => savedConversation() })
	await page.sendMessage()
	assert.equal(page.messages[0].content, '网络中断时的问题')
	assert.equal(page.messages[0].local, true)
	assert.equal(page.isReplying, true)
	assert.equal(page.pendingTurnId, 'created-turn')
	assert.match(page.error, /请勿重复提交/)
	await page.sendMessage('不能重复提交')
	assert.equal(attempts, 1)
	configureChat({ get: async () => savedConversation([{ id: 'created-turn-user', role: 'user', content: '网络中断时的问题' }], { turnId: 'created-turn', stage: 'answer', startedAt: Date.now() }) })
	await page.refreshConversation()
	assert.equal(page.messages.length, 1)
	assert.equal(page.localQuestion, null)
	assert.equal(page.isReplying, true)
	assert.equal(page.error, '')
})

test('An empty status read during acceptance cannot erase the question or quote source', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.messageText = '请解释引用'
	const source = { id: 'source-assistant', role: 'expert', content: '参考原文' }
	page.messages = [source]; page.quotedMessage = { id: source.id, role: 'assistant' }
	const acceptance = deferred()
	configureChat({ start: () => acceptance.promise, get: async () => savedConversation([{ ...source, role: 'assistant' }]) })
	const sending = page.sendMessage()
	await page.refreshConversation()
	assert.equal(page.messages.length, 2)
	assert.equal(page.quoteText(page.messages[1].quote), '参考原文')
	assert.equal(page.messageContent(page.messages[1]), '请解释引用')
	acceptance.resolve({ turnId: 'created-turn' }); await sending
})

test('Failed draft creation and pre-admission stop restore the question without losing saved messages', async () => {
	for (const failure of ['create', 'stop']) {
		const { page, configureChat } = await consultationPage()
		page.messageText = '可重试的问题'
		if (failure === 'create') {
			configureChat({ create: async () => { throw new Error('Offline') } })
			await page.sendMessage()
		} else {
			page.conversationId = 'chat'
			const acceptance = deferred()
			configureChat({ start: () => acceptance.promise, cancel: async () => savedConversation() })
			const sending = page.sendMessage()
			await page.stopGenerating()
			acceptance.resolve({ turnId: 'created-turn' }); await sending
		}
		assert.equal(page.messageText, '可重试的问题')
		assert.equal(page.localQuestion, null)
		assert.equal(page.isReplying, false)
		assert.equal(page.messages[0].welcome, true)
	}
})

test('Unconfirmed questions display verbatim and cannot be quoted or deleted', async () => {
	const { page, configureNative, setLocale } = await consultationPage()
	page.conversationId = 'chat'
	const message = { id: 'created-turn-user', role: 'user', content: '中文原问题', local: true }
	configureNative({ showActionSheet: () => assert.fail('Unsaved messages have no server actions') })
	setLocale('en-US')
	assert.equal(page.messageContent(message), '中文原问题')
	await page.openMessageActions(message)
})

test('Account and consent changes erase ephemeral questions and reject late acceptance without device persistence', async () => {
	for (const boundary of ['account', 'consent']) {
		const { page, storage, setUser, configureChat, onAccountChange, onConsentChange } = await consultationPage()
		const acceptance = deferred(), question = '只属于当前账号的未确认问题'
		page.conversationId = 'chat'; page.messageText = question
		configureChat({ start: () => acceptance.promise })
		const sending = page.sendMessage()
		assert.equal(page.localQuestion.content, question)
		if (boundary === 'account') { setUser({ id: 'other', saveConsultations: true }); onAccountChange() }
		else { setUser({ id: 'account', saveConsultations: false }); onConsentChange(false) }
		acceptance.resolve({ turnId: 'created-turn' }); await sending
		assert.equal(page.localQuestion, null)
		assert.equal(page.submissionQuestion, '')
		assert.equal(page.messageText, '')
		assert.equal(page.messages[0].welcome, true)
		assert.equal(page.isReplying, false)
		assert.equal(JSON.stringify([...storage]).includes(question), false)
	}
})

test('Stop during acceptance uses its client turn ID and rejects a late 202, even when hidden', async () => {
	const { page, configureChat, onHide } = await consultationPage()
	page.conversationId = 'chat'; page.messageText = '我的新问题'
	const acceptance = deferred(), cancellation = deferred(), cancelled = []
	configureChat({ start: () => acceptance.promise, cancel: async (id, turn) => { cancelled.push([id, turn]); return cancellation.promise } })
	const sending = page.sendMessage()
	assert.equal(page.isReplying, true)
	const stopping = page.stopGenerating()
	assert.equal(page.progressText, '正在停止...')
	assert.deepEqual(cancelled, [['chat', 'created-turn']])
	onHide()
	cancellation.resolve(savedConversation([{ id: 'created-turn-user', role: 'user', content: '我的新问题', stopped: true }]))
	await stopping
	acceptance.resolve({ turnId: 'turn' })
	await sending
	assert.deepEqual(cancelled, [['chat', 'created-turn']])
	assert.equal(page.isReplying, false)
	assert.equal(page.isStopping, false)
	assert.equal(page.messages.length, 1)
	assert.equal(page.messages[0].stopped, true)
})

test('Stop before draft creation returns never submits a question or consumes its draft', async () => {
	const { page, configureChat } = await consultationPage()
	const draft = deferred()
	page.messageText = '尚未提交的问题'
	configureChat({ create: () => draft.promise, start: () => assert.fail('No paid request after stop') })
	const sending = page.sendMessage()
	await page.stopGenerating()
	draft.resolve(savedConversation())
	await sending
	assert.equal(page.isReplying, false)
	assert.equal(page.messageText, '尚未提交的问题')
})

test('Late status requests cannot restore a cancelled answer; stop failure remains retryable', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.isReplying = true; page.pendingTurnId = 'turn'
	const stale = deferred(); let attempts = 0
	configureChat({ get: () => stale.promise, cancel: async () => { if (++attempts === 1) throw new Error('Private transport data'); return savedConversation([{ id: 'turn-user', role: 'user', content: '问题', stopped: true }]) } })
	const refreshing = page.refreshConversation()
	await page.stopGenerating()
	assert.equal(page.isReplying, true)
	assert.equal(page.isStopping, false)
	assert.match(page.error, /停止尚未确认/)
	assert.doesNotMatch(page.error, /Private/)
	await page.stopGenerating()
	stale.resolve(savedConversation([{ id: 'late', role: 'assistant', content: '必须丢弃' }]))
	await refreshing
	assert.equal(page.messages.some(item => item.id === 'late'), false)
	assert.equal(page.isReplying, false)
})

test('Lost acceptance is stopped without waiting for the network result or resubmitting', async () => {
	const { page, configureChat } = await consultationPage()
	const acceptance = deferred(), calls = []
	page.conversationId = 'chat'; page.messageText = '问题'
	configureChat({ start: () => { calls.push('start'); return acceptance.promise }, get: async () => savedConversation([{ id: 'recovered-user', role: 'user', content: '问题' }]), cancel: async (_, turn) => { calls.push(turn); return savedConversation([{ id: 'recovered-user', role: 'user', content: '问题', stopped: true }]) } })
	const sending = page.sendMessage()
	await page.stopGenerating()
	acceptance.reject(new Error('Disconnected'))
	await sending
	assert.deepEqual(calls, ['start', 'created-turn'])
	assert.equal(page.isReplying, false)
})

test('Account switching rejects late cancellation and acceptance responses', async () => {
	const { page, configureChat, setUser } = await consultationPage()
	page.conversationId = 'chat'; page.isReplying = true; page.pendingTurnId = 'turn'
	const response = deferred()
	configureChat({ cancel: () => response.promise })
	const stopping = page.stopGenerating()
	setUser({ id: 'new-account', saveConsultations: true })
	page.messages = [{ id: 'other', role: 'user', content: '另一个用户' }]
	response.resolve(savedConversation([{ id: 'private', role: 'assistant', content: '旧用户' }]))
	await stopping
	assert.equal(page.messages[0].id, 'other')
})

test('Message actions keep Quote, Copy, Delete order and copy the complete displayed body in either language', async () => {
	const { page, configureNative, setLocale } = await consultationPage()
	page.conversationId = 'chat'; page.isReplying = true
	const copied = [], notices = [], menus = []
	configureNative({ showActionSheet: options => { menus.push(options.itemList); options.success({ tapIndex: 1 }) }, setClipboardData: options => { copied.push(options.data); options.success({}) }, showToast: options => notices.push(options.title), showModal: () => assert.fail('Copy must never open a delete confirmation') })
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		for (const role of ['user', 'expert']) {
			const original = ('多行原消息。\n\n保留全文、标点和表情😀。\n').repeat(50)
			const body = locale === 'en-US' ? ('Full translated message.\n\nPreserve every paragraph and emoji 😀.\n').repeat(50) : original
			const message = { id: `${locale}-${role}`, role, content: original, quote: { id: 'reference', content: 'Do not copy this preview.' } }
			page.messages = [message]; page.translation = { state: 'complete', locale, messages: [{ id: message.id, content: body }] }
			await page.openMessageActions(message)
			assert.deepEqual(menus.at(-1), locale === 'zh-CN' ? ['引用', '复制', '删除'] : ['Quote', 'Copy', 'Delete'])
			assert.equal(copied.at(-1), body)
			assert.equal(notices.at(-1), locale === 'zh-CN' ? '已复制' : 'Copied')
			assert.equal(page.messages[0].content, original)
			assert.equal(page.quotedMessage, null)
		}
	}
	page.messages = [{ id: 'failed', role: 'expert', failed: true, content: 'Private failure detail' }]
	configureNative({ showActionSheet: options => { menus.push(options.itemList); options.success({ tapIndex: 0 }) }, setClipboardData: options => { copied.push(options.data); options.success({}) }, showToast: () => {} })
	await page.openMessageActions(page.messages[0])
	assert.deepEqual(menus.at(-1), ['Copy', 'Delete'])
	assert.equal(copied.at(-1), "I couldn't answer just now. Please try again shortly.")
})

test('Cancelled or stale message menus never write to the clipboard', async () => {
	for (const outcome of ['cancel', 'account', 'conversation', 'deleted']) {
		const { page, configureNative, setUser } = await consultationPage()
		page.conversationId = 'chat'; page.messages = [{ id: 'message', role: 'user', content: '合成问题' }]
		let sheet
		configureNative({ showActionSheet: options => { sheet = options }, setClipboardData: () => assert.fail('A stale or cancelled menu must not copy') })
		const action = page.openMessageActions(page.messages[0])
		if (outcome === 'cancel') sheet.fail({})
		else {
			if (outcome === 'account') setUser({ id: 'other', saveConsultations: true })
			if (outcome === 'conversation') page.conversationId = 'other-chat'
			if (outcome === 'deleted') page.messages = []
			sheet.success({ tapIndex: 1 })
		}
		await action
	}
})

test('Copy uses the current message and localizes failures without exposing clipboard errors', async () => {
	const { page, configureNative, setLocale } = await consultationPage()
	page.conversationId = 'chat'
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		const original = { id: 'message', role: 'user', content: locale === 'zh-CN' ? '旧内容' : 'Old content' }
		page.messages = [original]
		let copied, notice
		const updated = locale === 'zh-CN' ? '更新后的当前内容' : 'Updated current content'
		configureNative({ showActionSheet: options => { page.messages = [{ ...original, content: updated }]; options.success({ tapIndex: 1 }) }, setClipboardData: options => { copied = options.data; options.fail({ errMsg: 'Private clipboard implementation error' }) }, showToast: options => { notice = options.title } })
		await page.openMessageActions(original)
		assert.equal(copied, updated)
		assert.equal(notice, locale === 'zh-CN' ? '复制失败，请重试。' : 'Copy failed. Please retry.')
		assert.doesNotMatch(notice, /Private|implementation/)
	}
})

test('Quote goes only to the next accepted question and keeps source role out of fresh question text', async () => {
	const { page, configureChat, configureNative } = await consultationPage()
	page.conversationId = 'chat'; page.messageText = '请解释这句'
	page.messages = [{ id: 'source-assistant', role: 'expert', content: '专家的原回答' }]
	configureNative({ showActionSheet: options => options.success({ tapIndex: 0 }) })
	await page.openMessageActions(page.messages[0])
	assert.deepEqual(page.quotedMessage, { id: 'source-assistant', role: 'assistant' })
	assert.equal(page.quoteText(page.quotedMessage), '专家的原回答')
	const sent = []
	configureChat({ start: async value => { sent.push(value); return { turnId: 'new' } }, get: async () => savedConversation(page.messages.map(item => ({ ...item, role: 'assistant' }))) })
	await page.sendMessage()
	assert.equal(sent[0].question, '请解释这句')
	assert.equal(sent[0].quotedMessageId, 'source-assistant')
	assert.equal(page.quotedMessage, null)
})

test('Delete removes one message, cancels its quote, refreshes history and ignores stale polls', async () => {
	const { page, configureChat, configureNative } = await consultationPage()
	page.conversationId = 'chat'
	page.messages = [{ id: 'question', role: 'user', content: '问题' }, { id: 'answer', role: 'expert', content: '回答' }]
	page.quotedMessage = { id: 'question', role: 'user' }
	let historyLoads = 0
	page.$refs.history = { load: () => historyLoads++ }
	configureNative({ showActionSheet: options => options.success({ tapIndex: 2 }), showModal: options => options.success({ confirm: true }) })
	const stale = deferred(), removed = []
	configureChat({ get: () => stale.promise, remove: async (id, message) => { removed.push([id, message]); return savedConversation([{ id: 'answer', role: 'assistant', content: '回答' }]) } })
	const refreshing = page.refreshConversation()
	await page.openMessageActions(page.messages[0])
	stale.resolve(savedConversation([{ id: 'question', role: 'user', content: '不可恢复' }]))
	await refreshing
	assert.deepEqual(removed, [['chat', 'question']])
	assert.equal(page.hasConversation, true)
	assert.equal(page.messages.length, 1)
	assert.equal(page.messages[0].id, 'answer')
	assert.equal(page.quotedMessage, null)
	assert.equal(historyLoads, 1)
	assert.equal(page.messageBusy, false)
})

test('Delete while answering asks for stop; cancelled action sheets and welcome messages do nothing', async () => {
	const { page, configureChat, configureNative } = await consultationPage()
	page.conversationId = 'chat'; page.isReplying = true
	page.messages = [{ id: 'question', role: 'user', content: '问题' }]
	const toast = []
	configureChat({ remove: () => assert.fail('Cannot mutate active context') })
	configureNative({ showActionSheet: options => options.success({ tapIndex: 2 }), showToast: options => toast.push(options.title), showModal: () => assert.fail('No delete modal during answer') })
	await page.openMessageActions(page.messages[0])
	assert.deepEqual(toast, ['请先停止当前回答'])
	await page.openMessageActions({ welcome: true })
	configureNative({ showActionSheet: options => options.fail({}) })
	await page.openMessageActions(page.messages[0])
})

test('Plus expands locally, source choices preserve drafts and missing capability blocks only sending', async () => {
 const { page, configureChat, calls } = await consultationPage()
 page.backendConnected = true; page.imageUploadsAvailable = false
 const chosen = []
 configureChat({ choose: async (count, source) => { chosen.push([count, source]); return [{ path: 'local-synthetic.png' }] }, upload: () => assert.fail('No upload before capability'), start: () => assert.fail('No task before capability') })
 page.toggleAttachmentPanel()
 assert.equal(page.attachmentPanelOpen, true); assert.deepEqual(chosen, [])
 assert.equal(page.error, '')
 await page.chooseImages('album')
 assert.deepEqual(chosen, [[3, 'album']]); assert.equal(page.pendingImages.length, 1)
 assert.equal(page.pendingImages[0].attachmentId, undefined)
 assert.equal(page.attachmentPanelOpen, false)
 assert.equal(page.messageText, ''); assert.equal(page.canSend, true)
 await page.sendMessage()
 assert.match(page.attachmentError, /服务暂未就绪/); assert.equal(page.error, '')
 assert.equal(page.isReplying, false); assert.equal(page.pendingImages.length, 1)
 assert.equal(calls.includes('create'), false)
 page.removeDraftImage(page.pendingImages[0].key)
 assert.equal(page.pendingImages.length, 0); assert.equal(page.canSend, false)
 assert.equal(page.attachmentError, '')
})

test('Guest/offline selection is local, cancellation keeps existing images and picking errors stay in composer', async () => {
 const { page, configureChat, setUser } = await consultationPage()
 setUser(null); page.backendConnected = false
 assert.equal(page.canAttach, true)
 page.toggleAttachmentPanel(); assert.equal(page.attachmentPanelOpen, true)
 configureChat({ choose: async (_, source) => { assert.equal(source, 'camera'); return [{ path: 'camera.jpg' }] } })
 await page.chooseImages('camera')
 assert.equal(page.pendingImages.length, 1); assert.equal(page.canSend, false)
 configureChat({ choose: async () => [] }); await page.chooseImages('album')
 assert.equal(page.pendingImages.length, 1)
 configureChat({ choose: async () => { throw Error('picker failed') } }); await page.chooseImages('album')
 assert.equal(page.attachmentError, 'picker failed'); assert.equal(page.error, '')
 page.pendingImages = [1,2,3].map(key => ({ key, path: 'local.jpg' }))
 assert.equal(page.canAttach, false)
 page.clearImageDrafts(); assert.equal(page.attachmentPanelOpen, false); assert.equal(page.attachmentError, '')
})

test('Only owned camera/compression temporaries are discarded; original gallery images stay untouched', async () => {
 const { page, calls } = await consultationPage()
 page.pendingImages = [{ key: 'camera', path: 'file://private-cache.jpg', temporary: true }, { key: 'album', path: 'original-album.jpg' }]
 page.removeDraftImage('camera'); page.removeDraftImage('album')
 assert.deepEqual(calls.filter(call => Array.isArray(call)), [['discard-images', 'file://private-cache.jpg']])
})

test('Partial upload failure retains drafts and reuses uploaded IDs on the next deliberate send', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.backendConnected = true
	page.pendingImages = [{ key: 'one', owner: 'account', path: 'one.png' }, { key: 'two', owner: 'account', path: 'two.png' }]
	let uploads = 0, sends = 0, shouldFail = true, submitted
	configureChat({ upload: async (_, path) => { uploads++; if (shouldFail && path === 'two.png') throw Error('upload disconnected'); return { id: path === 'one.png' ? 'image-one' : 'image-two' } }, start: async value => { sends++; submitted = value; return { turnId: 'created-turn' } } })
	await page.sendMessage()
	assert.equal(uploads, 2); assert.equal(sends, 0); assert.equal(page.pendingImages.length, 2)
	assert.equal(page.pendingImages[0].attachmentId, 'image-one'); assert.equal(page.messageText, '')
	shouldFail = false; await page.sendMessage()
	assert.equal(uploads, 3); assert.equal(sends, 1)
	assert.deepEqual(submitted.imageIds, ['image-one', 'image-two'])
	assert.match(submitted.question, /解读图片/)
	assert.equal(page.pendingImages.length, 0); assert.equal(page.submissionImages.length, 0)
})

test('Stopping an upload restores local images without starting a model task', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.pendingImages = [{ key: 'one', owner: 'account', path: 'one.png' }]
	const uploading = deferred()
	let aborted = 0
	configureChat({ upload: (_, path, onTask) => { onTask({ abort() { aborted++; uploading.reject(Error('aborted')) } }); return uploading.promise }, start: () => assert.fail('No paid work while uploading') })
	const pending = page.sendMessage()
	assert.equal(page.pendingStage, 'upload')
	await page.stopGenerating(); await pending
	assert.equal(aborted, 1); assert.equal(page.isReplying, false); assert.equal(page.stopRequested, false)
	assert.equal(page.pendingImages.length, 1); assert.equal(page.pendingTurnId, '')
})

test('Account switching rejects a late picker and cleans a late private image download', async () => {
	const { page, configureChat, setUser, onAccountChange, calls } = await consultationPage()
	page.backendConnected = true; page.imageUploadsAvailable = true
	const picking = deferred()
	configureChat({ choose: () => picking.promise })
	const selected = page.chooseImages()
	setUser({ id: 'other', saveConsultations: true }); onAccountChange()
	picking.resolve([{ path: 'old-private-photo.png' }]); await selected
	assert.deepEqual(page.pendingImages, []); assert.equal(page.pickingImages, false)
	page.conversationId = 'other-chat'; page.messages = [{ id: 'user', role: 'user', images: [{ id: 'image' }] }]
	const downloading = deferred()
	configureChat({ download: () => downloading.promise })
	const reading = page.loadMessageImages()
	setUser({ id: 'third', saveConsultations: true }); onAccountChange()
	downloading.resolve('temporary-private-download.jpg'); await reading
	assert.deepEqual(page.imageCache, {})
	assert.ok(calls.some(call => Array.isArray(call) && call.includes('temporary-private-download.jpg')))
})

test('Leaving during an upload cannot start a late task or expose an old draft', async () => {
	const { page, configureChat, onUnload } = await consultationPage()
	page.conversationId = 'chat'; page.pendingImages = [{ key: 'one', owner: 'account', path: 'one.png' }]
	const uploading = deferred()
	configureChat({ upload: (_, path, onTask) => { onTask({ abort() { uploading.reject(Error('unloaded')) } }); return uploading.promise }, start: () => assert.fail('No task after unloading') })
	const pending = page.sendMessage(); onUnload(); await pending
	assert.equal(page.isReplying, false); assert.deepEqual(page.pendingImages, [])
})

test('Definite task rejection retains photos and does not automatically resubmit', async () => {
	const { page, configureChat } = await consultationPage()
	page.conversationId = 'chat'; page.pendingImages = [{ key: 'one', owner: 'account', path: 'one.png' }]
	let sends = 0
	configureChat({ upload: async () => ({ id: 'image-one' }), start: async () => { sends++; throw Object.assign(Error('queue full'), { status: 429 }) } })
	await page.sendMessage()
	assert.equal(sends, 1); assert.equal(page.isReplying, false)
	assert.equal(page.pendingImages[0].attachmentId, 'image-one')
})

test('Removing a saved image message releases its downloaded preview cache', async () => {
	const { page, calls } = await consultationPage()
	page.conversationId = 'chat'; page.imageCache = { old: 'private-cache.jpg' }; page.downloadedImagePaths = ['private-cache.jpg']
	page.messages = []; await page.loadMessageImages()
	assert.deepEqual(page.imageCache, {}); assert.deepEqual(page.downloadedImagePaths, [])
	assert.ok(calls.some(call => Array.isArray(call) && call.includes('private-cache.jpg')))
})

async function consultationPage(miniProgram = false) {
	const source = await readFile(new URL('../pages/index/index.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
		.replace(/\/\/ #ifdef MP-WEIXIN([\s\S]*?)\/\/ #endif/g, (_, code) => miniProgram ? code : '')
	const displayLanguage = await readFile(new URL('../common/display-language.js', import.meta.url), 'utf8')
	const stubs = `${displayLanguage.replace('export function', 'function')}\nconst AppMeta = {}, ConversationHistory = {}; const tr = (zh, en) => localeState.current === 'en-US' ? en : zh;
const localeState = { current: 'zh-CN' }; const accountState = { user: { id: 'account', saveConsultations: true } };
const syncPlatformLanguage = () => {}; const EXPERT_IDS = ['integrative', 'healing', 'frontier']; const expertName = value => value;
const activeConversationKey = expert => 'account:' + expert; let uni;
export const calls = [];
let restore = async () => {}, wechat = async () => { accountState.user = { id: 'wx', username: '微信用户', nickname: '', hasAvatar: false, wechatLinked: true, saveConsultations: true }; return accountState.user; };
export function configureRestore(value) { restore = value; } export function configureWeChat(value) { wechat = value; }
const restoreSession = async () => { calls.push('restore'); return restore(); }, signInWithWeChat = async () => { calls.push('wechat'); return wechat(); };
const request = async () => { calls.push('bootstrap'); return {}; };
let translate = async () => { throw new Error('Unconfigured translation'); };
const startTranslation = (...args) => translate(...args), getTranslation = (...args) => translate(...args);
export function configureTranslation(value) { translate = value; }
let chatApi = {};
const CHAT_IMAGE_LIMIT = 3;
const chooseChatImages = (...args) => chatApi.choose(...args), discardChatImageTemps = paths => { if (paths.length) calls.push(['discard-images', ...paths]); };
const uploadChatImage = (...args) => chatApi.upload(...args), downloadChatImage = (...args) => chatApi.download(...args), removeChatImage = (...args) => chatApi.removeImage(...args);
export function configureChat(value) { chatApi = value; }
const createTurnId = () => 'created-turn';
const getConversation = (...args) => chatApi.get(...args), createConversation = (...args) => chatApi.create(...args), startChat = (...args) => chatApi.start(...args), cancelChat = (...args) => chatApi.cancel(...args), deleteMessage = (...args) => chatApi.remove(...args);
export function setUser(value) { accountState.user = value; }
export function configure(value) { uni = value; } export function setLocale(value) { localeState.current = value; }\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + script + `\n// ${Math.random()}`).toString('base64')}`)
	const storage = new Map([['account:integrative', 'old-tcm'], ['account:healing', 'old-healing']])
	const platform = { hideKeyboard() {}, getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key), switchTab: options => module.calls.push(options.url) }
	module.configure(platform)
	const definition = module.default
	const page = definition.data()
	page.imageUploadsAvailable = true
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	page.$nextTick = action => action()
	page.$refs = {}
	return { page, storage, setLocale: module.setLocale, setUser: module.setUser, configureChat: module.configureChat, configureTranslation: module.configureTranslation, calls: module.calls, configureRestore: module.configureRestore, configureWeChat: module.configureWeChat, configureNative: value => module.configure({ ...platform, ...value }), onShow: definition.onShow.bind(page), onHide: definition.onHide.bind(page), onUnload: definition.onUnload.bind(page), onAccountChange: definition.watch['user.id'].bind(page), onConsentChange: definition.watch['user.saveConsultations'].bind(page) }
}

test('Mini Program asks on initial opening; cancel never logs in or repeats on tab return', async () => {
	const { page, calls, setUser, configureNative, onShow, onHide } = await consultationPage(true)
	setUser(null)
	const modals = []
	configureNative({ showModal: options => { modals.push(options); options.success({ confirm: false }) } })
	await onShow()
	assert.equal(modals.length, 1)
	assert.equal(modals[0].title, '登录顺和知养')
	assert.equal(modals[0].confirmText, '授权登录')
	assert.equal(modals[0].content, '使用微信账号登录，无需注册。')
	assert.deepEqual(calls, ['restore'])
	onHide(); await onShow()
	assert.equal(modals.length, 1)
	assert.equal(page.user, null)
})

test('Startup confirmation logs in with history enabled and keeps the optional profile skippable', async () => {
	const { page, calls, setUser, configureNative, onShow } = await consultationPage(true)
	setUser(null)
	configureNative({ showModal: options => options.success({ confirm: true }) })
	await onShow()
	assert.deepEqual(calls, ['restore', 'wechat', '/pages/profile/profile'])
	assert.equal(page.user.id, 'wx')
	assert.equal(page.user.saveConsultations, true)
})

test('Restored sessions and non-Mini-Program guests bypass the startup prompt', async () => {
	for (const miniProgram of [false, true]) {
		const { page, calls, configureNative, onShow, setUser, configureRestore } = await consultationPage(miniProgram)
		configureNative({ showModal() { assert.fail('An existing session must not prompt') } })
		if (!miniProgram) setUser(null)
		else { setUser(null); configureRestore(async () => setUser({ id: 'restored', nickname: '', hasAvatar: false, saveConsultations: false })) }
		await onShow()
		assert.equal(page.startupLoginPrompted, false)
		assert.equal(calls.includes('wechat'), false)
		assert.equal(calls.includes('bootstrap'), miniProgram)
	}
})

test('Expired sessions prompt once, provider failure permits retry, and hidden-page dialogs cannot log in', async () => {
	const failed = await consultationPage(true)
	failed.setUser(null)
	failed.configureRestore(async () => { throw Object.assign(new Error('Expired'), { status: 401 }) })
	failed.configureWeChat(async () => { throw Object.assign(new Error('Synthetic provider data'), { status: 503 }) })
	failed.configureNative({ showModal: options => options.success({ confirm: true }) })
	await failed.onShow()
	assert.match(failed.page.error, /暂不可用/)
	assert.doesNotMatch(failed.page.error, /Synthetic/)
	failed.page.openProfile()
	assert.equal(failed.calls.at(-1), '/pages/profile/profile')
	const hidden = await consultationPage(true)
	hidden.setUser(null)
	let modal
	hidden.configureNative({ showModal: options => { modal = options } })
	const pending = hidden.onShow()
	await new Promise(resolve => setImmediate(resolve))
	hidden.onHide(); modal.success({ confirm: true }); await pending
	assert.equal(hidden.calls.includes('wechat'), false)
})

test('Restored queued questions show bilingual position and slower bounded polling', async t => {
	const { page, setLocale } = await consultationPage()
	const delays = []
	t.mock.method(globalThis, 'setTimeout', (callback, delay) => { delays.push(delay); return 1 })
	t.mock.method(globalThis, 'clearTimeout', () => {})
	page.pollingVisible = true
	const conversation = { messages: [{ id: 'question', role: 'user', content: 'Synthetic question' }], pending: { stage: 'queued', startedAt: Date.now(), queuePosition: 192, pollAfterMs: 5000, safetyNotice: 'Synthetic immediate safety notice' } }
	page.applyConversation(conversation)
	assert.equal(page.isReplying, true)
	assert.equal(page.pendingSafetyNotice, 'Synthetic immediate safety notice')
	assert.match(page.progressText, /排队中 · 第 192 位/)
	assert.ok(delays.at(-1) >= 5000 && delays.at(-1) < 6000)
	setLocale('en-US')
	assert.match(page.progressText, /Queued · Position 192/)
	conversation.pending = { stage: 'answer', startedAt: Date.now(), pollAfterMs: 1500 }
	page.applyConversation(conversation)
	assert.ok(delays.at(-1) >= 1500 && delays.at(-1) < 1800)
	assert.match(page.progressText, /^Expert AI is thinking and analyzing\.\.\. \d+s$/)
	conversation.pending = null
	page.applyConversation(conversation)
	assert.equal(page.isReplying, false)
	assert.equal(page.pendingSafetyNotice, '')
})

test('New chat stays bound to the current expert and preserves other active chats', async () => {
	const { page, storage } = await consultationPage()
	page.selectedExpertId = 'healing'; page.conversationId = 'old-healing'
	page.historyOpen = true
	page.newConversation()
	assert.equal(page.selectedExpertId, 'healing')
	assert.equal(page.conversationId, '')
	assert.equal(page.historyOpen, false)
	assert.equal(storage.has('account:healing'), false)
	assert.equal(storage.get('account:integrative'), 'old-tcm')
	assert.equal(page.messages[0].welcome, true)
})

test('Opening history displays its expert and restores messages without resubmission', async () => {
	const { page } = await consultationPage()
	page.historyOpen = true
	page.openSavedConversation({ id: 'saved-frontier', settings: { expertId: 'frontier' }, messages: [{ id: 'answer', role: 'assistant', content: 'Saved answer' }], pending: null })
	assert.equal(page.selectedExpertId, 'frontier')
	assert.equal(page.conversationId, 'saved-frontier')
	assert.equal(page.messages[0].content, 'Saved answer')
	assert.equal(page.historyOpen, false)
	assert.equal(page.isReplying, false)
})

test('TCM learning retains Nihaixia attribution without exposing library terminology', async () => {
	const { page, setLocale } = await consultationPage()
	assert.match(page.selectedExpert.welcomeText, /倪海厦/)
	assert.doesNotMatch(page.selectedExpert.welcomeText + page.selectedExpert.welcomeMessage, /知识库/)
	assert.equal(page.selectedExpert.mark, '医')
	setLocale('en-US')
	assert.match(page.selectedExpert.welcomeText, /Nihaixia/)
	assert.doesNotMatch(page.selectedExpert.welcomeText + page.selectedExpert.welcomeMessage, /librar/i)
	assert.equal(page.selectedExpert.mark, 'TCM')
})

test('Language switching displays translated saved questions and answers without rewriting originals', async () => {
	const { page, setLocale } = await consultationPage()
	const question = { id: 'question', role: 'user', content: '脑子停不下来，怎样才能睡着？' }
	const answer = { id: 'answer', role: 'expert', content: '先记录睡眠情况。[1]', sources: [{ title: '原始资料' }] }
	page.messages = [question, answer]
	page.translation = { locale: 'en-US', state: 'complete', messages: [
		{ id: question.id, content: 'How can I sleep when my mind keeps racing?' },
		{ id: answer.id, content: 'Start by recording your sleep patterns.[1]' }
	] }
	setLocale('en-US')
	assert.equal(page.messageContent(question), page.translation.messages[0].content)
	assert.equal(page.messageContent(answer), 'Start by recording your sleep patterns.')
	assert.equal(question.content, '脑子停不下来，怎样才能睡着？')
	assert.equal(answer.sources[0].title, '原始资料')
	setLocale('zh-CN')
	assert.equal(page.messageContent(answer), '先记录睡眠情况。')
	assert.equal(answer.content, '先记录睡眠情况。[1]')
})

test('Every expert hides document markers in live, restored and translated answers without editing records', async () => {
	const { page, setLocale } = await consultationPage()
	const sources = Array.from({ length: 9 }, (_, index) => ({ id: `source-${index}`, title: 'Internal title', source: 'private/reference.pdf', excerpt: 'Long internal excerpt' }))
	for (const expertId of ['integrative', 'healing', 'frontier']) {
		for (const locale of ['zh-CN', 'en-US']) {
			setLocale(locale)
			const body = locale === 'zh-CN' ? '先了解持续时间。[1][2][9]\n\n这些信息不足以判断原因。[4][7]' : 'First clarify the duration.[1][2][9]\n\nThis is insufficient to determine the cause.[4][7]'
			const expected = locale === 'zh-CN' ? '先了解持续时间。\n\n这些信息不足以判断原因。' : 'First clarify the duration.\n\nThis is insufficient to determine the cause.'
			const message = { id: 'answer', role: 'assistant', content: body, sources, processing: { evidenceStatus: 'retrieved' } }
			const record = { id: `saved-${expertId}`, settings: { expertId }, messages: [message], pending: null }
			const saved = JSON.stringify(record)
			page.applyConversation(record)
			assert.equal(page.messageContent(page.messages[0]), expected)
			page.translation = { locale, state: 'complete', messages: [{ id: message.id, content: body }] }
			const translation = JSON.stringify(page.translation)
			assert.equal(page.messageContent(page.messages[0]), expected)
			assert.equal(JSON.stringify(page.translation), translation)
			assert.equal(JSON.stringify(record), saved)
			page.resetTranslation()
		}
	}
	setLocale('zh-CN')
	const content = '学习示例：[1, 2]、[10]、[0]；`[1]`；[1](https://example.com/note)；https://example.com/[2]；持续 1–2 天，36.5°C。[1]'
	const expert = { role: 'expert', content, sources }
	assert.equal(page.messageContent(expert), content.slice(0, -3))
	for (const excluded of [{ ...expert, role: 'user' }, { ...expert, sources: [] }]) {
		assert.equal(page.messageContent(excluded), content)
	}
})

test('Every active stage uses one thinking label; queued work preserves real position', async () => {
	const { page, setLocale } = await consultationPage()
	page.elapsedSeconds = 12
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		for (const stage of ['skill', 'plan', 'retrieve', 'answer', 'citations']) {
			page.pendingStage = stage
			assert.doesNotMatch(page.progressText, /策略|查证|检索|引用|policy|retriev|citation|evidence/i)
			assert.equal(page.progressText, locale === 'zh-CN' ? '行业专家AI正在思考分析中... 12s' : 'Expert AI is thinking and analyzing... 12s')
		}
		page.pendingStage = 'queued'; page.queuePosition = 3
		assert.match(page.progressText, /3/)
		assert.match(page.progressText, /12s$/)
	}
})

test('Untrained expert status is visible before and after replies without relying on evidence metadata', async () => {
	const { page, setLocale } = await consultationPage()
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		for (const expertId of ['healing', 'frontier']) {
			page.selectedExpertId = expertId
			page.pollingVisible = false
			assert.match(page.expertTrainingNotice, locale === 'zh-CN' ? /本专家大模型还未训练/ : /has not been trained yet/)
			const body = locale === 'zh-CN' ? '一般科普回答。' : 'General educational answer.'
			const messages = [{ id: 'reply', role: 'assistant', content: body }]
			const original = JSON.stringify(messages)
			for (const pending of [{ turnId: 'turn', stage: 'answer', startedAt: Date.now() }, null]) {
				page.applyConversation({ ...savedConversation(messages, pending), settings: { expertId } })
				assert.ok(page.expertTrainingNotice)
				assert.equal(page.messageContent(page.messages[0]), body)
				assert.equal(JSON.stringify(messages), original)
			}
			assert.match(page.progressHint, locale === 'zh-CN' ? /一般科普解答/ : /general educational guidance/)
			page.backendConnected = true; page.messageText = 'Synthetic question'
			assert.equal(page.canSend, true, 'The existing general-education submission remains available')
		}
		page.selectedExpertId = 'integrative'
		assert.equal(page.expertTrainingNotice, '')
	}
})

test('Waiting explanations distinguish normal, long, queued and stopping states in both locales', async () => {
	const { page, setLocale } = await consultationPage()
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale); page.pendingStage = 'answer'; page.stopRequested = false
		page.elapsedSeconds = 0
		const normal = page.progressHint
		assert.equal(normal, locale === 'zh-CN' ? '需要经过专家思考、分析和整理，请耐心等待30秒左右。' : 'The expert needs time to think, analyze, and organize a response. Please allow about 30 seconds.')
		page.elapsedSeconds = 59
		assert.equal(page.progressHint, normal)
		page.elapsedSeconds = 60
		assert.match(page.progressHint, locale === 'zh-CN' ? /等待较久.*请勿重复提交.*停止回答/ : /longer than usual.*resubmit.*stop the answer/)
		page.pendingStage = 'queued'
		assert.match(page.progressHint, locale === 'zh-CN' ? /队列.*轮到你/ : /queued.*slot is available/)
		assert.doesNotMatch(page.progressHint, /30秒|30 seconds|几十秒|tens of seconds|训练|trained|fine.tun/i)
		page.stopRequested = true
		assert.equal(page.progressHint, '')
	}
})

test('A failed saved reply uses the selected language without internal profile errors', async () => {
	const { page, setLocale } = await consultationPage()
	const message = { role: 'expert', failed: true, content: '回答未完成 / Answer incomplete: 回答格式不完整，未保存健康记忆；请重新提问。' }
	const original = JSON.stringify(message)
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		assert.equal(page.messageContent(message), locale === 'zh-CN' ? '暂时没能答复，请稍后重试。' : "I couldn't answer just now. Please try again shortly.")
		assert.equal(JSON.stringify(message), original)
	}
})

test('A failed reply retains the immediate safety notice in the selected language', async () => {
	const { page, setLocale } = await consultationPage()
	for (const safetyNotice of ['反复胸闷、气短需要尽快线下检查。', 'Recurrent chest discomfort or breathlessness needs prompt medical assessment.']) {
		const message = { role: 'expert', failed: true, content: 'Internal provider error', safetyNotice }
		for (const locale of ['zh-CN', 'en-US']) {
			setLocale(locale)
			const content = page.messageContent(message)
			assert.match(content, locale === 'zh-CN' ? /反复胸闷.*120/s : /Recurrent chest discomfort.*emergency services/s)
			assert.doesNotMatch(content, /Internal provider error/)
			assert.ok(content.endsWith(locale === 'zh-CN' ? '暂时没能答复，请稍后重试。' : "I couldn't answer just now. Please try again shortly."))
		}
	}
})

test('Expert introductions hide library diagnostics while preserving full answers and stored text', async () => {
	const { page, setLocale } = await consultationPage()
	const notices = {
		'zh-CN': '本专家大模型还未训练，请耐心等待中... ...',
		'en-US': "This expert's specialized model has not been trained yet. Please be patient... ..."
	}
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		const introduction = locale === 'zh-CN' ? '本专家的知识库暂无可检索内容：以下为一般知识解释，没有文档依据。' : "This expert's libraries have no searchable evidence: this is general education."
		const body = locale === 'zh-CN' ? '你好！有什么想了解或聊聊的吗？\n\n我会尽力帮你。' : 'Hello! What would you like to discuss?\n\nI will do my best to help.'
		const message = { id: 'answer', role: 'expert', content: `${introduction}\n\n${body}`, processing: { evidenceStatus: 'empty' }, sources: [] }
		const saved = JSON.stringify(message)
		assert.equal(page.messageContent(message), `${notices[locale]}\n\n${body}`)
		assert.equal(JSON.stringify(message), saved)
		for (const status of ['not_selected', 'no_hits']) {
			const reply = page.messageContent({ ...message, processing: { evidenceStatus: status } })
			assert.equal(reply, (locale === 'zh-CN' ? '以下为一般科普解答，仅供参考。' : 'The following is general educational guidance.') + '\n\n' + body)
		}
		for (const excluded of [
			{ ...message, role: 'user' }, 
			{ ...message, processing: { evidenceStatus: 'retrieved' } },
			{ ...message, processing: { evidenceStatus: 'emergency' } },
			{ ...message, processing: undefined }, { ...message, content: body.split('\n\n')[0] }
		]) assert.equal(page.messageContent(excluded), excluded.content)
		const translated = { ...message, content: 'Original source text is retained.' }
		page.translation = { locale, state: 'complete', messages: [{ id: message.id, content: `${introduction}\n\n${body}` }] }
		assert.equal(page.messageContent(translated), `${notices[locale]}\n\n${body}`)
		assert.equal(translated.content, 'Original source text is retained.')
		page.resetTranslation()
	}
})

test('Selecting the current expert also closes the expert picker', async () => {
	const { page } = await consultationPage()
	page.expertPickerOpen = true
	await page.selectExpert('integrative')
	assert.equal(page.expertPickerOpen, false)
})

test('Completed translation, polling, failure and explicit retry preserve source messages', async t => {
	const { page, setLocale, configureTranslation } = await consultationPage()
	setLocale('en-US')
	page.pollingVisible = true; page.conversationId = 'saved'
	page.messages = [{ id: 'question', role: 'user', content: '原始问题' }]
	let timer, calls = 0
	t.mock.method(globalThis, 'setTimeout', (callback, delay) => { assert.equal(delay, 1500); timer = callback; return 1 })
	t.mock.method(globalThis, 'clearTimeout', () => {})
	configureTranslation(async () => { calls++; return { id: 'job', locale: 'en-US', state: calls === 1 ? 'running' : 'complete', pollAfterMs: 1500, messages: calls === 1 ? [] : [{ id: 'question', content: 'Original question' }], error: null } })
	await page.refreshTranslation()
	assert.equal(page.translationBusy, true)
	assert.equal(page.messageContent(page.messages[0]), 'Loading…')
	await timer()
	assert.equal(page.messageContent(page.messages[0]), 'Original question')
	await page.refreshTranslation()
	assert.equal(calls, 2)
	configureTranslation(async () => { throw new Error('Private upstream detail') })
	await page.refreshTranslation(true)
	assert.equal(page.translationError, true)
	assert.equal(page.messageContent(page.messages[0]), 'Content unavailable')
	assert.equal(page.messages[0].content, '原始问题')
	configureTranslation(async () => ({ id: 'retry', locale: 'en-US', state: 'complete', messages: [{ id: 'question', content: 'Original question' }] }))
	await page.refreshTranslation(true)
	assert.equal(page.translationError, false)
	page.resetTranslation()
})

test('Late translations cannot cross language, conversation, account, consent or visibility boundaries', async () => {
	for (const boundary of ['locale', 'conversation', 'account', 'consent', 'hidden']) {
		const { page, setLocale, setUser, configureTranslation } = await consultationPage()
		setLocale('en-US'); page.pollingVisible = true; page.conversationId = 'saved'
		page.messages = [{ id: 'question', role: 'user', content: '原始问题' }]
		let resolve
		configureTranslation(() => new Promise(done => { resolve = done }))
		const pending = page.refreshTranslation()
		if (boundary === 'locale') setLocale('zh-CN')
		if (boundary === 'conversation') page.conversationId = 'new'
		if (boundary === 'account') setUser({ id: 'other', saveConsultations: true })
		if (boundary === 'consent') setUser({ id: 'account', saveConsultations: false })
		if (boundary === 'hidden') page.pollingVisible = false
		resolve({ id: 'old-job', locale: 'en-US', state: 'complete', messages: [{ id: 'question', content: 'Private old translation' }] })
		await pending
		assert.notEqual(page.translation && page.translation.state, 'complete', boundary)
		assert.equal(page.messageContent(page.messages[0]), boundary === 'locale' ? '原始问题' : 'Loading…', boundary)
		page.resetTranslation()
	}
})

test('Consultation hides foreign messages until the current language is ready in both directions', async () => {
	const { page, setLocale } = await consultationPage()
	const chinese = { id: 'zh', content: '怎样改善睡眠？' }
	const english = { id: 'en', content: 'How can I sleep better?' }
	page.messages = [chinese, english]
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		page.resetTranslation()
		const matching = locale === 'zh-CN' ? chinese : english
		const foreign = locale === 'zh-CN' ? english : chinese
		assert.equal(page.messageContent(matching), matching.content)
		assert.equal(page.messageContent(foreign), locale === 'zh-CN' ? '加载中…' : 'Loading…')
		page.translationError = true
		assert.equal(page.messageContent(matching), matching.content)
		assert.equal(page.messageContent(foreign), locale === 'zh-CN' ? '内容暂不可用' : 'Content unavailable')
		page.translation = { locale, state: 'complete', messages: [
			{ id: chinese.id, content: locale === 'zh-CN' ? chinese.content : english.content },
			{ id: english.id, content: locale === 'zh-CN' ? chinese.content : english.content }
		] }
		assert.equal(page.messageContent(foreign), matching.content)
	}
})
