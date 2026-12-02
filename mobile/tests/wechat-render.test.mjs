import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { genderSymbol } from '../common/birth-context.js'
import { needsDisplayTranslation } from '../common/display-language.js'
import { supportViewState, createSupportConversation } from '../common/support-conversation.js'
import { emptyVideoProgress, videoWatchHistory } from '../common/learning-videos.js'

const buildFile = new URL('../unpackage/dist/build/mp-weixin/pages/index/index.js', import.meta.url)
const historyBuildFile = new URL('../unpackage/dist/build/mp-weixin/components/ConversationHistory.js', import.meta.url)
const storeBuildFile = new URL('../unpackage/dist/build/mp-weixin/pages/store/store.js', import.meta.url)
const profileBuildFile = new URL('../unpackage/dist/build/mp-weixin/pages/profile/profile.js', import.meta.url)
const supportBuildFile = new URL('../unpackage/dist/build/mp-weixin/pages/support/support.js', import.meta.url)
const editorBuildFile = new URL('../unpackage/dist/build/mp-weixin/pages/profile/edit.js', import.meta.url)
const healthBuildFile = new URL('../unpackage/dist/build/mp-weixin/pages/health/health.js', import.meta.url)
const assetsBuildFile = new URL('../unpackage/dist/build/mp-weixin/common/assets.js', import.meta.url)
const hasBuild = existsSync(buildFile)
const required = process.env.WELLNESS_MP_BUILD_QA === '1'

function compiledPage(user = null, locale = 'zh-CN', history = false, store = false, profile = false, health = false, editor = false, support = false) {
	const accountState = { user }
	const localeState = { current: locale }
	const assets = {}
	if (existsSync(assetsBuildFile)) {
		runInNewContext(readFileSync(assetsBuildFile, 'utf8'), { exports: assets }, { filename: 'compiled-wechat-assets.js' })
	}
	let definition
	let acceptChat
	const modals = []
	const vendor = {
		s: value => value, sr: value => value, _export_sfc: (page, properties) => Object.assign(page, Object.fromEntries(properties)),
		e: (...branches) => Object.assign({}, ...branches),
		t: value => String(value ?? ''),
		f: (items, render) => Array.from(items, render),
		o: handler => handler,
		p: props => props,
		n: value => value,
		sr: value => value,
		index: { removeStorageSync() {}, getStorageSync() {}, setStorageSync() {}, showModal(options) { modals.push(options) } }
	}
	const modules = {
		'../../common/vendor.js': vendor,
		'../../common/assets.js': assets,
        '../../common/garden-access.js': { gardenAccessNotice: { visible: false }, openOwnGarden: () => { if (!accountState.user?.id) return false; vendor.index.navigateTo?.({ url: '/pages/herb-garden/garden' }); return true } },
		'../../common/api.js': { accountState, birthState: { owner: '', gender: 'unspecified', revision: 0 }, activeConversationKey: expert => `test:${expert}`, createTurnId: () => 'created-turn', startChat: () => new Promise(resolve => { acceptChat = resolve }) },
		'../../common/i18n.js': { localeState, tr: (zh, en) => localeState.current === 'en-US' ? en : zh },
		'../../common/display-language.js': { needsDisplayTranslation },
		'../../common/chat-images.js': { CHAT_IMAGE_LIMIT: 3, discardChatImageTemps() {}, chooseChatImages: async () => [] },
		'../../common/support.js': { supportInfo: async () => ({ enabled: true, phoneNumber: '', name: '客服' }), supportUnread: async () => 0, callSupport: async () => {} },
		'../../common/support-conversation.js': { supportViewState, createSupportConversation },
		'../../common/birth-context.js': { genderSymbol },
		'../../learning-catalog.js': { bundledCatalog: JSON.parse(readFileSync(new URL('../common/learning-catalog.json', import.meta.url), 'utf8')) },
		'../../common/learning-videos.js': { readVideoProgress: emptyVideoProgress, videoWatchHistory },
		'../../common/experts.js': { EXPERT_IDS: ['integrative', 'healing', 'frontier'], libraryName: library => library.name, expertName: () => localeState.current === 'en-US' ? 'TCM Expert' : '中医专家' }
	}
	// Exercise HBuilderX's emitted renderer; source-state tests cannot catch its eager branch evaluation.
	runInNewContext(readFileSync(support ? supportBuildFile : editor ? editorBuildFile : health ? healthBuildFile : profile ? profileBuildFile : store ? storeBuildFile : history ? historyBuildFile : buildFile, 'utf8'), {
		require(name) { const key = history ? `../${name}` : name; assert.ok(key in modules, `Unexpected build dependency: ${name}`); return modules[key] },
		wx: { createPage(page) { definition = page }, createComponent(page) { definition = page } },
		setTimeout, clearTimeout, setInterval, clearInterval
	}, { filename: 'compiled-wechat-consultation.js' })
	const page = definition.data()
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) {
		Object.defineProperty(page, name, { get: () => getter.call(page) })
	}
	page.$nextTick = action => action()
	if (definition.created) definition.created.call(page)
	return {
		page,
		modals,
		configureNative(value) { Object.assign(vendor.index, value) },
		acceptChat(value) { acceptChat(value) },
		setLocale(value) { localeState.current = value },
		render() { return definition.render.call(page, page, [], {}, {}, page, page) }
	}
}

function textValues(value) {
	if (typeof value === 'string') return [value]
	if (value && typeof value === 'object') return Object.values(value).flatMap(textValues)
	return []
}

test('Compiled consultation renders image-only drafts and the add control in both languages', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const own = compiledPage({ id: 'account', saveConsultations: true }, locale)
		own.page.backendConnected = true
		own.page.pendingImages = [{ key: 'local', owner: 'account', path: 'synthetic-local.png' }]
		assert.equal(own.page.canSend, true)
		const rendered = textValues(own.render())
		assert.ok(rendered.includes('synthetic-local.png'))
		assert.ok(rendered.includes(locale === 'zh-CN' ? '继续添加图片' : 'Add another image'))
		assert.ok(!rendered.includes(locale === 'zh-CN' ? '拍照添加图片' : 'Take a photo'))
		assert.ok(!rendered.some(text => text.includes(locale === 'zh-CN' ? '交给AI分析' : 'AI analysis')))
	}
})

test('Compiled attachment panel has only camera/photos, opens before capability and caps additional images', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const own = compiledPage(null, locale)
  own.configureNative({ hideKeyboard() {} })
  assert.equal(own.page.imageUploadsAvailable, false)
  let rendered = textValues(own.render())
  assert.ok(!rendered.includes(locale === 'zh-CN' ? '相机' : 'Camera'))
  own.page.toggleAttachmentPanel()
  rendered = textValues(own.render())
  for (const label of locale === 'zh-CN' ? ['相机', '相册', '0'] : ['Camera', 'Photos', '0']) assert.ok(rendered.includes(label), label)
  for (const label of ['文件', '打电话', 'Files', 'Call']) assert.ok(!rendered.includes(label))
  own.page.pendingImages = [1,2,3].map(key => ({ key, path: `local-${key}.jpg` }))
  rendered = textValues(own.render())
  assert.ok(!rendered.includes(locale === 'zh-CN' ? '继续添加图片' : 'Add another image'))
  assert.ok(rendered.includes(locale === 'zh-CN' ? '发送图片' : 'Send images'))
  own.page.attachmentError = 'local-only error'
  assert.ok(textValues(own.render()).includes('local-only error'))
  assert.equal(own.page.error, '')
 }
})

test('Compiled consultation renders private image previews and retry states without leaking remote URLs', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const own = compiledPage({ id: 'account', saveConsultations: true }, locale)
		own.page.messages = [{ id: 'user', role: 'user', content: 'synthetic image question', images: [{ id: 'image' }] }]
		own.page.imageCache.image = 'private-local-download.jpg'
		assert.ok(textValues(own.render()).includes('private-local-download.jpg'))
		own.page.imageCache = {}; own.page.imageErrors.image = true
		assert.ok(textValues(own.render()).includes(locale === 'zh-CN' ? '加载失败·点击重试' : 'Retry image'))
	}
})

test('Fresh support renderer covers identity, guests, availability, pending messages and phone in both languages', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const guest = compiledPage(null, locale, false, false, false, false, false, true)
		guest.page.info = { enabled: true, name: '顺和客服', phoneNumber: '12345' }
		assert.ok(textValues(guest.render()).includes(locale === 'zh-CN' ? '去登录' : 'Sign in'))
		assert.ok(textValues(guest.render()).includes('12345'))
		const own = compiledPage({ id: 'account' }, locale, false, false, false, false, false, true)
		const unavailable = locale === 'zh-CN' ? '人工客服暂未开通，可稍后再试或拨打客服电话。' : 'Chat is not available yet. Please return later or call support.'
		assert.ok(!textValues(own.render()).includes(unavailable), 'Unknown/loading is not unavailable')
		own.page.info = { enabled: true, name: '顺和客服', phoneNumber: '12345' }
		own.page.infoState = 'ready'; assert.ok(!textValues(own.render()).includes(unavailable))
		own.page.chat.messages = [{ id: 'm', sequence: 1, sender: 'support', text: '<script>plain text</script>', createdAt: 1 }]
		const expectedName = locale === 'zh-CN' ? '人工客服-小顺' : 'Customer support - Xiaoshun'
		for (const stockName of ['', '人工客服', 'Customer support']) {
			own.page.info.name = stockName
			const named = textValues(own.render())
			assert.ok(named.includes(expectedName), 'Heading uses the named support identity')
			assert.equal(named.filter(value => value === expectedName).length, 2, 'Heading and reply author use the same identity')
		}
		own.page.info.name = '顺和客服'
		assert.equal(textValues(own.render()).filter(value => value === '顺和客服').length, 2, 'Explicit custom names remain configurable')
		own.page.chat.draft = 'hello'; own.page.chat.sending = true
		assert.ok(textValues(own.render()).includes('<script>plain text</script>'))
		assert.ok(textValues(own.render()).includes(locale === 'zh-CN' ? '发送' : 'Send'))
		own.page.chat.error = 'network'; own.page.info.enabled = false; own.page.infoState = 'ready'
		assert.ok(textValues(own.render()).includes(locale === 'zh-CN' ? '人工客服暂未开通，可稍后再试或拨打客服电话。' : 'Chat is not available yet. Please return later or call support.'))
		const profile = compiledPage({ id: 'account', username: 'alice', saveConsultations: true }, locale, false, false, true)
		profile.page.customerSupport = { phoneNumber: '12345' }; profile.page.supportCount = 100
		const copy = textValues(profile.render())
		assert.ok(copy.includes('99+')); assert.ok(copy.some(value => value.includes('12345')))
	}
})

test('Fresh WeChat renderer bounds multiline quotes and shows the question before task acceptance', { skip: !hasBuild }, async () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, render, acceptChat } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
		const original = (locale === 'zh-CN' ? '饮食有节，三餐有规律。\n\n早餐温和启动，午餐适量，晚餐清简。\n' : 'Eat regular meals.\n\nAdjust portions to your activity and comfort.\n').repeat(50)
		page.messages = [{ id: 'source-assistant', role: 'expert', content: original }]
		page.conversationId = 'chat'; page.quotedMessage = { id: 'source-assistant', role: 'assistant' }
		const preview = page.quoteText(page.quotedMessage)
		assert.ok(Array.from(preview).length <= 33)
		assert.doesNotMatch(preview, /\n/)
		assert.ok(textValues(render()).includes(preview))
		const question = locale === 'zh-CN' ? '这段建议怎么执行？' : 'How can I follow this advice?'
		page.messageText = question
		const sending = page.sendMessage()
		const text = textValues(render())
		assert.ok(text.includes(question), 'The question must render before HTTP 202')
		assert.ok(text.includes(locale === 'zh-CN' ? '行业专家AI正在思考分析中... 0s' : 'Expert AI is thinking and analyzing... 0s'))
		assert.equal(page.messageText, '')
		acceptChat({ turnId: 'created-turn' }); await sending
		page.applyConversation({ messages: [{ id: 'source-assistant', role: 'assistant', content: original }, { id: 'created-turn-user', role: 'user', content: question }], pending: { turnId: 'created-turn', stage: 'answer', startedAt: Date.now() } })
		assert.equal(page.messages.filter(item => item.role === 'user').length, 1)
		assert.equal(textValues(render()).filter(item => item === question).length, 1)
	}
})

test('Compiled WeChat binds long-press actions and replaces Send with accessible stop during all stages', { skip: !hasBuild }, () => {
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/index/index.wxml', import.meta.url), 'utf8')
	assert.match(markup, /(?:bind|catch)longpress=/)
	assert.match(markup, /stop-button/)
	assert.match(markup, /stop-square/)
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, render } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
		page.messages = [{ id: 'user', role: 'user', content: locale === 'zh-CN' ? '测试问题' : 'Test question' }]
		for (const stage of ['plan', 'retrieve', 'answer', 'citations']) {
			page.pendingStage = stage; page.isReplying = true; page.elapsedSeconds = 12
			const text = textValues(render())
			assert.ok(text.includes(locale === 'zh-CN' ? '行业专家AI正在思考分析中... 12s' : 'Expert AI is thinking and analyzing... 12s'))
			assert.ok(text.some(value => (locale === 'zh-CN' ? /专家思考、分析和整理.*30秒左右/ : /expert needs time.*about 30 seconds/).test(value)))
			assert.ok(text.includes(locale === 'zh-CN' ? '停止回答' : 'Stop answer'))
			assert.ok(!text.includes(locale === 'zh-CN' ? '发送' : 'Send'))
		}
		page.elapsedSeconds = 60
		assert.ok(textValues(render()).some(value => (locale === 'zh-CN' ? /等待较久.*请勿重复提交/ : /longer than usual.*resubmit/).test(value)))
		page.pendingStage = 'queued'
		assert.ok(textValues(render()).some(value => (locale === 'zh-CN' ? /问题已进入队列/ : /Your question is queued/).test(value)))
		page.stopRequested = true
		assert.equal(page.progressHint, '')
		page.stopRequested = false; page.isReplying = false; page.quotedMessage = { id: 'user', role: 'user' }
		const text = textValues(render())
		assert.ok(text.includes(locale === 'zh-CN' ? '引用你的提问' : 'Your question'))
		assert.ok(text.includes(locale === 'zh-CN' ? '取消引用' : 'Remove quote'))
		assert.ok(text.includes(locale === 'zh-CN' ? '发送' : 'Send'))
	}
})

test('Fresh WeChat action handler orders Quote, Copy, Delete and copies the full message', { skip: !hasBuild }, async () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, configureNative } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
		page.conversationId = 'chat'
		const content = (locale === 'zh-CN' ? '完整消息，保留换行。\n\n长内容也要全部复制😀。\n' : 'Copy the complete message.\n\nPreserve all line breaks and emoji 😀.\n').repeat(30)
		const message = { id: 'answer', role: 'expert', content }
		page.messages = [message]
		let menu, copied, notice
		configureNative({ showActionSheet: options => { menu = Array.from(options.itemList); options.success({ tapIndex: 1 }) }, setClipboardData: options => { copied = options.data; options.success({}) }, showToast: options => { notice = options.title } })
		await page.openMessageActions(message)
		assert.deepEqual(menu, locale === 'zh-CN' ? ['引用', '复制', '删除'] : ['Quote', 'Copy', 'Delete'])
		assert.equal(copied, content)
		assert.equal(notice, locale === 'zh-CN' ? '已复制' : 'Copied')
	}
})

test('WeChat renders concise expert text without citation numbers or the source appendix in either language', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		for (const expertId of ['integrative', 'healing', 'frontier']) {
			const { page, render } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
			page.selectedExpertId = expertId
			const message = { id: 'answer', role: 'expert', content: locale === 'zh-CN' ? '仅凭腹胀不能判断原因。[1][2]\n\n请说明持续多久。' : 'Bloating alone does not establish a cause.[1][2]\n\nHow long has it lasted?', sources: [
				{ id: 'a', title: 'Internal reference title', source: 'skill-materials/modules/04_jingui.md', excerpt: 'Long reference excerpt that must remain internal.' },
				{ id: 'b', title: 'Another internal title', source: 'private/source.pdf', excerpt: 'Another internal excerpt.' }
			], processing: { evidenceStatus: 'retrieved' } }
			page.messages = [{ id: 'q', role: 'user', content: locale === 'zh-CN' ? '我想了解[1]是什么意思' : 'What does [1] mean?' }, message]
			const saved = JSON.stringify(message)
			const values = textValues(render())
			assert.ok(values.includes(locale === 'zh-CN' ? '仅凭腹胀不能判断原因。\n\n请说明持续多久。' : 'Bloating alone does not establish a cause.\n\nHow long has it lasted?'))
			assert.ok(values.includes(page.messages[0].content))
			assert.ok(!values.some(value => /Internal reference|internal title|private\/source|skill-materials|internal excerpt|\[2\]/.test(value)))
			assert.equal(JSON.stringify(message), saved)
		}
	}
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/index/index.wxml', import.meta.url), 'utf8')
	assert.doesNotMatch(markup, /source-list|source-note/)
})

test('WeChat production renderer is available when build QA is requested', { skip: !required }, () => {
	assert.ok(hasBuild, 'Run the HBuilderX WeChat production build before renderer QA.')
	assert.ok(existsSync(historyBuildFile), 'The shared history component must be compiled.')
	assert.ok(existsSync(storeBuildFile), 'The Store page must be compiled.')
	assert.ok(existsSync(profileBuildFile), 'The Profile page must be compiled.')
	assert.ok(existsSync(healthBuildFile), 'The Health notes page must be compiled.')
})

test('WeChat AI profiles render read-only summaries, nickname empty states and independent update states', { skip: !existsSync(healthBuildFile) }, () => {
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/health/health.wxml', import.meta.url), 'utf8')
	const inputDisabled = markup.match(/<textarea[^>]*disabled="\{\{(\w+)\}\}"/)[1]
	for (const locale of ['zh-CN', 'en-US']) {
		for (const user of [null, { id: 'owner', saveConsultations: true }, { id: 'withdrawn', saveConsultations: false }]) {
			const { page, render } = compiledPage(user, locale, false, false, false, true)
			page.ready = true; page.saved = 'Synthetic AI summary'; page.draft = 'A separate update instruction'; page.updatedAt = 1792576860000; page.error = 'Test network failure'
			const values = textValues(render())
			assert.ok(values.includes(locale === 'zh-CN' ? '我的健康画像' : 'My health profile'))
			assert.ok(values.some(value => value.includes(locale === 'zh-CN' ? 'AI 根据问答和您的补充' : 'AI keeps your profile updated')))
			if (user) assert.ok(values.includes('Synthetic AI summary'))
			else assert.ok(values.includes(locale === 'zh-CN' ? '请先登录，再查看自己的健康画像。' : 'Sign in to view your health profile.'))
			assert.ok(values.includes('Test network failure'))
			if (user) assert.ok(values.some(value => value.includes(locale === 'zh-CN' ? '最近更新：' : 'Updated: ')))
		}
		const { page, render } = compiledPage({ id: 'owner', nickname: '清风小鹿', saveConsultations: true }, locale, false, false, false, true)
		page.ready = true
		assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '暂无清风小鹿用户画像' : 'No health profile for 清风小鹿 yet'))
		for (const state of ['queued', 'running', 'failed']) {
			page.update = { id: 'job', state, updatedAt: 1 }
			const rendered = render()
			const values = textValues(rendered).join(' ')
			assert.match(values, state === 'failed' ? /这次画像更新未成功|This profile update failed/ : /等待 AI|AI 正在|Waiting for AI|AI is updating/)
			assert.doesNotMatch(values, /Answer incomplete|回答格式不完整|healthMemoryUpdates/)
			assert.equal(Boolean(rendered[inputDisabled]), state !== 'failed', 'Do not let an in-progress completion discard newly typed instructions')
		}
	}
	assert.match(markup, /health-summary/)
})

test('Compiled Mini Program opens the native startup login prompt and cancellation stays signed out', { skip: !hasBuild }, async () => {
	const { page, modals } = compiledPage()
	assert.equal(page.miniProgram, true)
	const pending = page.promptWeChatEntry(page.showGeneration)
	assert.equal(modals[0].title, '登录顺和知养')
	assert.equal(modals[0].confirmText, '授权登录')
	assert.equal(modals[0].content, '使用微信账号登录，无需注册。')
	modals[0].success({ confirm: false })
	await pending
	assert.equal(page.user, null)
	await page.promptWeChatEntry(page.showGeneration)
	assert.equal(modals.length, 1)
})

test('WeChat separates bracelet and fragrance filters with bilingual product details', { skip: !hasBuild }, () => {
	const { page, render, setLocale, modals } = compiledPage(null, 'zh-CN', false, true)
	for (const [category, kind, ids] of [
		['bracelets', 'bracelet', [2, 3, 5, 6]],
		['fragrance', 'diffuser', [7, 8]]
	]) {
		page.activeCategory = category
		for (const locale of ['zh-CN', 'en-US']) {
			setLocale(locale)
			const copy = textValues(render())
			for (const label of locale === 'zh-CN' ? ['草本手串', '草本护肤', '香囊香薰'] : ['Herbal Bracelets', 'Herbal Skincare', 'Sachets & Diffusers']) {
				assert.ok(copy.includes(label))
			}
			assert.ok(!copy.includes('养生香饰'))
			assert.ok(copy.includes(page.copy.aromaticNote))
			assert.equal(page.activeCategory, category)
			assert.deepEqual(Array.from(page.filteredProducts, product => product.id), ids)
			assert.ok(page.filteredProducts.every(product => product.kind === kind))
			for (const excluded of page.products.filter(product => product.category !== category)) {
				assert.ok(!copy.includes(page.productName(excluded)))
			}
			for (const product of page.filteredProducts) {
				assert.ok(copy.includes(page.productName(product)))
				assert.ok(copy.includes(page.productTag(product)))
				page.showDetails(product)
				const modal = modals.at(-1)
				assert.equal(modal.title, page.productName(product))
				assert.ok(modal.content.includes(locale === 'zh-CN' ? product.detailZh : product.detailEn))
				assert.ok(modal.content.includes(page.productTag(product)))
				assert.ok(modal.content.includes(page.copy.examplePrice))
				assert.ok(modal.content.includes(kind === 'bracelet' ? page.copy.braceletSafety : page.copy.diffuserSafety))
				assert.equal(modal.confirmText, locale === 'zh-CN' ? '关闭' : 'Close')
				assert.equal(modal.showCancel, false)
			}
		}
	}
	for (const category of ['tea', 'books', 'skincare']) {
		page.activeCategory = category
		assert.equal(page.filteredProducts.length, 1)
	}
	for (const locale of ['zh-CN', 'en-US']) {
		setLocale(locale)
		const skincare = textValues(render())
		assert.ok(skincare.includes(locale === 'zh-CN' ? '草本保湿护肤套装' : 'Botanical Skincare Set'))
		for (const excluded of page.products.filter(product => product.category !== 'skincare')) assert.ok(!skincare.includes(page.productName(excluded)))
	}
	page.activeCategory = 'all'
	assert.equal(page.filteredProducts.length, 9)
})

test('WeChat initial signed-out screen renders compact controls without network', { skip: !hasBuild }, () => {
	const { page, render } = compiledPage()
	const copy = textValues(render())
	for (const label of ['查看历史→', '新对话', '微信快捷进入', '已选中', '中医专家', '医']) {
		assert.ok(copy.includes(label), `Missing initial screen text: ${label}`)
	}
	assert.ok(!copy.includes('知识库 ›'))
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/index/index.wxml', import.meta.url), 'utf8')
	assert.match(markup, /selected-choice[^]*>「<[^]*selected-mark[^]*>」</)
	assert.equal(page.expertPickerOpen, false)
	page.expertPickerOpen = true
	const expanded = textValues(render())
	for (const expert of ['中医专家', '心灵疗愈专家', '先进与前沿医学专家']) assert.ok(expanded.includes(expert))
})

test('WeChat signed-out renderer supports English and history open/close', { skip: !hasBuild }, () => {
	const { page, render, setLocale } = compiledPage()
	setLocale('en-US')
	assert.ok(textValues(render()).includes('Continue with WeChat'))
	page.historyOpen = true
	assert.ok(textValues(render()).includes('history←'))
	page.historyOpen = false
	assert.ok(textValues(render()).includes('history→'))
	assert.ok(textValues(render()).includes('New+'))
})

test('WeChat consent panel only renders for a signed-in account without consent', { skip: !hasBuild }, () => {
	const { render } = compiledPage({ id: 'synthetic', saveConsultations: false })
	const copy = textValues(render())
	assert.ok(copy.includes('同意保存并开始'))
	assert.ok(!copy.includes('微信快捷进入'))
	const consented = textValues(compiledPage({ id: 'synthetic', saveConsultations: true }).render())
	assert.ok(!consented.includes('同意保存并开始'))
	assert.ok(consented.includes('已选中') && consented.includes('中医专家') && consented.includes('医'))
})

test('WeChat profile entry replaces registration and optional details preserve consent', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const guest = compiledPage(null, locale, false, false, true)
		const copy = textValues(guest.render())
		assert.ok(copy.includes(locale === 'zh-CN' ? '微信授权登录' : 'Sign in with WeChat'))
		assert.ok(!copy.includes(locale === 'zh-CN' ? '用户名' : 'Username'))
		assert.ok(!copy.includes(locale === 'zh-CN' ? '创建新账号' : 'Create an account'))
		guest.page.linkingExisting = true
		assert.ok(textValues(guest.render()).includes(locale === 'zh-CN' ? '关联已有账号' : 'Link an existing account'))
		guest.page.cancelLink()
		assert.equal(guest.page.linkingExisting, false)
		const user = { id: 'wx', username: '微信用户', saveConsultations: false, nickname: '', hasAvatar: false, wechatLinked: true }
		const signedIn = compiledPage(user, locale, false, false, true)
		const routes = []
		signedIn.configureNative({ navigateTo(options) { routes.push(options.url); options.success?.() } })
		signedIn.page.editProfile()
		assert.deepEqual(routes, ['/pages/profile/edit'])
		assert.ok(textValues(signedIn.render()).includes(locale === 'zh-CN' ? '头像与昵称' : 'Avatar & nickname'))
		assert.equal(signedIn.page.user.saveConsultations, false)
		assert.ok(!textValues(signedIn.render()).includes(locale === 'zh-CN' ? '保存资料' : 'Save profile'))
	}
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/profile/edit.wxml', import.meta.url), 'utf8')
	assert.match(markup, /open-type="chooseAvatar"/)
	assert.match(markup, /bindchooseavatar=/)
})

test('Fresh separate profile editor handles signed-out/loading/owned states without eager-null crashes', { skip: !hasBuild }, () => {
	assert.ok(existsSync(editorBuildFile), 'The separate Profile editor must be compiled.')
	for (const locale of ['zh-CN', 'en-US']) {
		const guest = compiledPage(null, locale, false, false, false, false, true)
		assert.ok(textValues(guest.render()).includes(locale === 'zh-CN' ? '正在读取资料…' : 'Loading your profile…'))
		guest.page.loading = false
		assert.ok(textValues(guest.render()).includes(locale === 'zh-CN' ? '请先登录，再编辑头像与昵称。' : 'Sign in to edit your avatar and nickname.'))
		const owned = compiledPage({ id: 'wx', nickname: '清风小鹿', username: 'fixture', saveConsultations: false }, locale, false, false, false, false, true)
		Object.assign(owned.page, { ready: true, loading: false, ownerId: 'wx', nickname: '清风小鹿' })
		const copy = textValues(owned.render())
		assert.ok(copy.includes(locale === 'zh-CN' ? '选择头像' : 'Choose avatar'))
		assert.ok(copy.includes(locale === 'zh-CN' ? '保存资料' : 'Save profile'))
		assert.equal(owned.page.canEdit, true)
	}
})

test('Compiled Profile offers video history while keeping removed consultation settings hidden', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const user = { id: 'wx', username: '微信用户', saveConsultations: true, nickname: '清风小鹿', wechatLinked: true }
		const profile = compiledPage(user, locale, false, false, true)
		const copy = textValues(profile.render())
		for (const label of ['常用服务', 'Your services', '咨询记录', 'Conversations', '隐私设置', 'Privacy settings', '保存咨询记录', 'Save conversations']) assert.ok(!copy.includes(label))
		assert.ok(copy.includes(locale === 'zh-CN' ? '退出登录' : 'Sign out'))
		assert.ok(copy.includes(locale === 'zh-CN' ? '我的学习记录' : 'My learning history'))
		const healthIndex = copy.indexOf(locale === 'zh-CN' ? '我的健康画像' : 'My health profile')
		const learningIndex = copy.indexOf(locale === 'zh-CN' ? '我的学习记录' : 'My learning history')
		const supportIndex = copy.indexOf(locale === 'zh-CN' ? '联系客服' : 'Customer support')
		assert.ok(healthIndex < learningIndex && learningIndex < supportIndex, 'Learning history follows health profile and precedes support')
		assert.ok(copy.includes(locale === 'zh-CN' ? '暂无记录 ›' : 'No history ›'))
		profile.page.learningHistoryCount = 2
		const withLearning = textValues(profile.render())
		assert.ok(withLearning.includes(locale === 'zh-CN' ? '2 个视频 · 接着上次学习' : '2 videos · Pick up where you left off'))
		assert.ok(!withLearning.includes(locale === 'zh-CN' ? '暂无记录 ›' : 'No history ›'))
		const consultation = compiledPage(user, locale)
		consultation.page.backendConnected = true
		consultation.page.messageText = 'Synthetic question'
		assert.equal(consultation.page.canSend, true)
		const chatCopy = textValues(consultation.render())
		assert.ok(!chatCopy.includes(locale === 'zh-CN' ? '同意保存并开始' : 'Consent and start'))
		assert.ok(chatCopy.includes(locale === 'zh-CN' ? '查看历史→' : 'history→'))
	}
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/profile/profile.wxml', import.meta.url), 'utf8')
	assert.doesNotMatch(markup, /<switch|privacy-card|navigation-card/)
})

test('WeChat conversation renderer follows the locale without original controls or foreign fallback', { skip: !hasBuild }, () => {
	const { page, render, setLocale } = compiledPage({ id: 'synthetic', saveConsultations: true }, 'en-US')
	page.messages = [{ id: 'question', role: 'user', content: '原始问题' }, { id: 'answer', role: 'expert', content: '原始回复' }]
	page.translation = { locale: 'en-US', state: 'complete', messages: [{ id: 'question', content: 'Original question' }, { id: 'answer', content: 'Original answer' }] }
	const translated = textValues(render())
	assert.ok(translated.includes('Original question'))
	assert.ok(translated.includes('Original answer'))
	assert.ok(!translated.includes('Original'))
	assert.ok(!translated.includes('Translation'))
	assert.ok(!translated.includes('原始问题'))
	setLocale('zh-CN')
	assert.ok(textValues(render()).includes('原始问题'))
	assert.ok(!textValues(render()).includes('Original question'))
	setLocale('en-US')
	page.translation = { locale: 'en-US', state: 'running', messages: [] }
	assert.ok(textValues(render()).includes('Loading…'))
	assert.ok(!textValues(render()).includes('原始问题'))
	page.translation = null
	page.translationError = true
	const unavailable = textValues(render())
	assert.ok(unavailable.includes('Could not load content. Please retry.'))
	assert.ok(unavailable.includes('Retry'))
	assert.ok(unavailable.includes('Content unavailable'))
	assert.ok(!unavailable.includes('原始问题'))
	assert.equal(page.messages[0].content, '原始问题')
})

test('WeChat expert replies show the product introduction followed by the intact answer in either locale', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, render } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
		page.selectedExpertId = 'healing'
		const english = locale === 'en-US'
		const body = english ? 'Hello! What would you like to discuss?\n\nI will do my best to help.' : '你好！有什么想了解或聊聊的吗？\n\n我会尽力帮你。'
		const original = (english ? "This expert's libraries have no searchable evidence: this is general education." : '本专家的知识库暂无可检索内容：以下为一般知识解释，没有文档依据。') + '\n\n' + body
		page.messages = [{ id: 'q', role: 'user', content: english ? 'Hello' : '你好' }, { id: 'a', role: 'expert', content: original, processing: { evidenceStatus: 'empty' } }]
		const notice = english ? "This expert's specialized model has not been trained yet. Please be patient... ..." : '本专家大模型还未训练，请耐心等待中... ...'
		assert.ok(textValues(render()).includes(notice + '\n\n' + body))
		assert.ok(!textValues(render()).some(value => /知识库|searchable evidence/.test(value)))
		assert.equal(page.messages[1].content, original)
	}
})

test('Compiled WeChat shows pending training status on selection and alongside metadata-free replies', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, render } = compiledPage({ id: 'synthetic', saveConsultations: true }, locale)
		const notice = locale === 'zh-CN' ? '本专家大模型还未训练，请耐心等待中... ...' : "This expert's specialized model has not been trained yet. Please be patient... ..."
		const body = locale === 'zh-CN' ? '合成科普解答。' : 'Synthetic general guidance.'
		for (const expertId of ['healing', 'frontier']) {
			page.selectedExpertId = expertId
			page.messages = []; page.isReplying = false
			assert.ok(textValues(render()).includes(notice))
			page.messages = [{ id: 'reply', role: 'expert', content: body }]
			for (const pending of [false, true]) {
				page.isReplying = pending; page.pendingStage = 'answer'
				assert.ok(textValues(render()).includes(notice))
				assert.ok(textValues(render()).includes(body))
			}
		}
		page.selectedExpertId = 'integrative'
		assert.ok(!textValues(render()).includes(notice))
	}
})

test('Compiled Profile offers optional native phone authorization and masked removal', { skip: !hasBuild }, () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const user = { id: 'wx', username: '微信用户', nickname: '清风小鹿', saveConsultations: false, wechatLinked: true, phoneMasked: '' }
		const initial = compiledPage(user, locale, false, false, true)
		initial.page.promptProfile()
		assert.equal(initial.page.openingEditor, false)
		const copy = textValues(initial.render())
		assert.ok(copy.includes('清风小鹿'))
		assert.ok(copy.includes(locale === 'zh-CN' ? '授权绑定手机号' : 'Authorize phone number'))
		const bound = textValues(compiledPage({ ...user, phoneMasked: '****0000' }, locale, false, false, true).render())
		assert.ok(bound.includes('****0000'))
		assert.ok(bound.includes(locale === 'zh-CN' ? '解绑手机号' : 'Unlink phone number'))
		const guest = textValues(compiledPage(null, locale, false, false, true).render())
		assert.ok(!guest.includes(locale === 'zh-CN' ? '授权绑定手机号' : 'Authorize phone number'))
		const unlinked = textValues(compiledPage({ ...user, wechatLinked: false }, locale, false, false, true).render())
		assert.ok(!unlinked.includes(locale === 'zh-CN' ? '授权绑定手机号' : 'Authorize phone number'))
	}
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/profile/profile.wxml', import.meta.url), 'utf8')
	assert.match(markup, /open-type="getPhoneNumber"/)
	assert.match(markup, /bindgetphonenumber=/)
})

test('Compiled native phone denial renders a short alert inside the phone card', { skip: !hasBuild }, async () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { page, render } = compiledPage({ id: 'wx', username: '微信用户', nickname: '清风小鹿', wechatLinked: true, phoneMasked: '', saveConsultations: false }, locale, false, false, true)
		page.preparePhone()
		await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail no permission' } })
		assert.ok(textValues(render()).includes(locale === 'zh-CN' ? '当前小程序暂无手机号授权权限。' : 'Phone authorization is unavailable for this Mini Program.'))
		assert.equal(page.error, '')
		page.preparePhone()
		await page.authorizePhone({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
		assert.equal(page.phoneNotice, '')
	}
	const markup = readFileSync(new URL('../unpackage/dist/build/mp-weixin/pages/profile/profile.wxml', import.meta.url), 'utf8')
	const start = markup.search(/<view\b[^>]*class="[^\"]*\bphone-card\b[^\"]*"/)
	assert.ok(start >= 0, 'The phone controls must share a container with their feedback.')
	const fragment = markup.slice(start)
	let depth = 0, phone = ''
	for (const tag of fragment.matchAll(/<\/?view\b[^>]*>/g)) {
		depth += tag[0].startsWith('</') ? -1 : 1
		if (depth === 0) { phone = fragment.slice(0, tag.index + tag[0].length); break }
	}
	assert.ok(phone, 'The phone container must be balanced, including nested row content.')
	assert.match(phone, /open-type="getPhoneNumber"/)
	assert.match(phone, /phone-notice[^>]*role="alert"/)
})

test('WeChat history renderer follows both locales and preserves IDs without original controls', { skip: !hasBuild }, () => {
	const { page, render, setLocale } = compiledPage({ id: 'synthetic', saveConsultations: true }, 'en-US', true)
	page.items = [{ id: 'saved', title: '原始问题', expertId: 'integrative', updatedAt: 1791800000000 }]
	page.translation = { locale: 'en-US', state: 'complete', messages: [{ id: 'saved', content: 'Original question' }] }
	assert.ok(textValues(render()).includes('Original question'))
	assert.ok(!textValues(render()).includes('原始问题'))
	assert.ok(!textValues(render()).includes('Original'))
	assert.ok(!textValues(render()).includes('Translation'))
	setLocale('zh-CN')
	assert.ok(textValues(render()).includes('原始问题'))
	setLocale('en-US')
	page.translation = null; page.translationError = true
	assert.ok(textValues(render()).includes('Could not load content. Please retry.'))
	assert.ok(textValues(render()).includes('Retry'))
	assert.ok(textValues(render()).includes('Content unavailable'))
	assert.ok(!textValues(render()).includes('原始问题'))
	assert.equal(page.items[0].id, 'saved')
	page.items = [{ id: 'saved', title: 'Original question', expertId: 'integrative', updatedAt: 1791800000000 }]
	setLocale('zh-CN')
	page.translationError = false
	assert.ok(textValues(render()).includes('加载中…'))
	assert.ok(!textValues(render()).includes('Original question'))
	page.translation = { locale: 'zh-CN', state: 'complete', messages: [{ id: 'saved', content: '原始问题' }] }
	assert.ok(textValues(render()).includes('原始问题'))
	assert.ok(!textValues(render()).some(value => /看原文|看译文|标题为机器翻译/.test(value)))
})


test('Compiled support keeps outgoing receipts and a greeting-only empty state in both languages', {skip:!hasBuild},()=>{
 for (const locale of ['zh-CN','en-US']) {
  const {page,render}=compiledPage({id:'owner'},locale,false,false,false,false,false,true)
  page.info={name:'客服',enabled:true,phoneNumber:''};page.infoState='ready'
  page.chat.messages=[{id:'a',sequence:1,sender:'user',text:'sent',createdAt:1,readAt:null},{id:'b',sequence:2,sender:'user',text:'read',createdAt:1,readAt:1000},{id:'c',sequence:3,sender:'support',text:'reply',createdAt:1,readAt:null}]
  const values=textValues(render()).join(' ')
  assert.ok(values.includes(locale==='zh-CN'?'客服未读':'Not read by support'))
  assert.ok(values.includes(locale==='zh-CN'?'客服已读':'Read by support'))
  assert.ok(!textValues(render()).includes(locale==='zh-CN'?'未读':'Unread'), 'Incoming bubbles omit receipt labels')
  page.chat.messages[2].readAt=1000
  assert.ok(!textValues(render()).includes(locale==='zh-CN'?'已读':'Read'), 'Read incoming bubbles still omit receipt labels')
  page.chat.messages=[];page.chat.loading=false
  const emptyValues=textValues(render())
  assert.ok(emptyValues.includes(locale==='zh-CN'?'你好，有什么可以帮你？':'Hello, how can we help?'))
  assert.ok(!emptyValues.some(value=>/未读消息会保留|已读满一小时后自动隐藏|Unread messages remain|read messages hide after one hour/.test(value)))
 }
})
