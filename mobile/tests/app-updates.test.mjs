import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../common/app-updates.js', import.meta.url), 'utf8')
const checksum = 'a'.repeat(64)
const latest = (code = 131) => ({ schemaVersion: 1, applicationId: 'site.linkwise.health', platform: 'android', latest: {
	versionCode: code, versionName: '1.15.0', size: 28000000, sha256: checksum,
	downloadUrl: `https://health.linkwise.site/app-updates/apk/shunhezhiyang-${code}-${checksum}.apk`
} })

const handoffKey = 'wellness_app_update_handoff_v1'
function updates({ locale = 'zh-CN', platform = 'Android', native = true, throwOnOpen = false,
	storage = new Map(), storageFailure = false, writeFailure = false, dropWrite = false, browserFailure = false, versionCode = '130' } = {}) {
	const requests = [], modals = [], toasts = [], opened = [], launches = [], browserIntents = [], storageCalls = []
	const activity = {}, intent = { browserOnly: true }
	const api = runInNewContext(source.replace(/^import[^\n]+\n/gm, '').replace(/\bexport /g, '') +
		'\n;({ installedAndroidVersion, validateUpdateManifest, checkForUpdates, retryUpdateDownload, openUpdateDownloadBrowser, resumeUpdateChecks, pauseUpdateChecks, updateState })', {
		reactive: value => value, tr: (zh, en) => locale === 'en-US' ? en : zh,
		plus: native ? { os: { name: platform }, runtime: { versionCode, version: '1.14.0', openURL(url, onError) {
			assert.equal(storage.get(handoffKey)?.release.downloadUrl, url, 'Durable guard must precede the browser handoff')
			if (throwOnOpen) throw new Error('Browser unavailable')
			opened.push(url)
			launches.push({ url, onError })
		} }, android: { runtimeMainActivity: () => activity, invoke(target, method, ...args) {
			if (browserFailure) throw new Error('Browser unavailable')
			browserIntents.push({ target, method, args })
			if (method === 'makeMainSelectorActivity') {
				assert.equal(target, 'android.content.Intent')
				assert.deepEqual(args, ['android.intent.action.MAIN', 'android.intent.category.APP_BROWSER'])
				return intent
			}
			if (method === 'addFlags') { assert.equal(target, intent); assert.deepEqual(args, [0x10000000]); return intent }
			assert.equal(method, 'startActivity'); assert.equal(target, activity); assert.deepEqual(args, [intent])
		} } } : undefined,
		uni: { request: options => requests.push(options), showModal: options => modals.push(options), showToast: value => toasts.push(value),
			getStorageSync(key) { assert.equal(key, handoffKey); storageCalls.push(['get', key]); if (storageFailure) throw new Error('Storage unavailable'); return storage.get(key) ?? '' },
			setStorageSync(key, value) { assert.equal(key, handoffKey); storageCalls.push(['set', key]); if (storageFailure || writeFailure) throw new Error('Storage unavailable'); if (!dropWrite) storage.set(key, JSON.parse(JSON.stringify(value))) },
			removeStorageSync(key) { assert.equal(key, handoffKey); storageCalls.push(['remove', key]); if (storageFailure) throw new Error('Storage unavailable'); storage.delete(key) } },
		setTimeout() { throw new Error('No update polling timers allowed') }, setInterval() { throw new Error('No update polling timers allowed') }
	})
	return { api, requests, modals, toasts, opened, launches, storage, browserIntents, storageCalls }
}

async function respond(request, data, statusCode = 200) {
	request.success({ statusCode, data })
	await Promise.resolve()
	await Promise.resolve()
}

test('A process restart remembers the handoff and never sends the same APK URL again', async () => {
	const storage = new Map()
	const first = updates({ storage })
	const initial = first.api.resumeUpdateChecks()
	await respond(first.requests[0], latest())
	first.modals[0].success({ confirm: true }); await initial
	assert.equal(first.opened.length, 1)
	const restarted = updates({ storage })
	const nextLaunch = restarted.api.resumeUpdateChecks()
	await respond(restarted.requests[0], latest())
	assert.equal(restarted.modals.length, 0, 'Restart must not offer the same APK as a new download')
	assert.equal(await nextLaunch, 'download-opened')
	assert.equal(restarted.opened.length, 0)
	assert.ok(storage.has(handoffKey), 'The browser handoff must survive App process death')
})

test('Launch checks once, shares in-flight requests, and never polls on browser return', async () => {
	const { api, requests, modals, opened } = updates()
	const initial = api.resumeUpdateChecks()
	assert.equal(api.updateState.checking, true)
	assert.equal(api.checkForUpdates(true), initial)
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, 'https://health.linkwise.site/app-updates/latest.json')
	assert.equal(requests[0].header.Authorization, undefined)
	await respond(requests[0], latest())
	assert.equal(modals.length, 1)
	assert.match(modals[0].title, /1.15.0/)
	modals[0].success({ confirm: false })
	assert.equal(await initial, 'available')
	assert.equal(api.updateState.checking, false)
	api.pauseUpdateChecks()
	assert.equal(await api.resumeUpdateChecks(), 'checked')
	assert.equal(requests.length, 1)
	assert.deepEqual(opened, [])
	const manual = api.checkForUpdates(true)
	await respond(requests[1], latest())
	modals[1].success({ confirm: true })
	await manual
	assert.deepEqual(opened, [latest().latest.downloadUrl])
})

test('Equal/older/empty releases are quiet automatically and give manual feedback', async () => {
	for (const value of [latest(130), latest(129), { ...latest(), latest: null }]) {
		const { api, requests, modals, toasts } = updates()
		const initial = api.resumeUpdateChecks()
		await respond(requests[0], value)
		assert.equal(await initial, 'current')
		assert.equal(modals.length, 0)
		assert.equal(toasts.length, 0)
		const manual = api.checkForUpdates(true)
		await respond(requests[1], value)
		await manual
		assert.equal(toasts[0].title, '当前已是最新版本')
	}
})

test('Offline and malformed responses never block startup or leak server details', async () => {
	for (const mode of ['network', 'status', 'invalid']) {
		const { api, requests, modals, toasts } = updates({ locale: 'en-US' })
		const fail = async request => mode === 'network' ? request.fail(new Error('private server detail')) :
			respond(request, mode === 'invalid' ? { private: 'detail' } : latest(), mode === 'status' ? 503 : 200)
		const initial = api.resumeUpdateChecks()
		await fail(requests[0]); await initial
		assert.equal(modals.length, 0)
		assert.equal(toasts.length, 0)
		const manual = api.checkForUpdates(true)
		await fail(requests[1]); await manual
		assert.equal(toasts[0].title, 'Could not check for updates. Please retry.')
		assert.equal(api.updateState.checking, false)
	}
})

test('Late automatic responses while hidden defer the prompt until the next foreground', async () => {
	const { api, requests, modals } = updates()
	const initial = api.resumeUpdateChecks()
	api.pauseUpdateChecks()
	await respond(requests[0], latest())
	assert.equal(await initial, 'deferred')
	assert.equal(modals.length, 0)
	const resumed = api.resumeUpdateChecks()
	await respond(requests[1], latest())
	modals[0].success({ confirm: false })
	await resumed
})

test('Manifest boundaries reject cross-origin URLs, HTML, wrong identities and invalid sizes/codes', () => {
	const { api } = updates()
	assert.equal(api.validateUpdateManifest(latest()).versionCode, 131)
	const invalid = [null, '<html>error</html>', { ...latest(), schemaVersion: 2 }, { ...latest(), applicationId: 'other.app' }, { ...latest(), platform: 'ios' }]
	for (const fields of [{ versionCode: '131' }, { versionCode: -1 }, { versionCode: 2100000001 }, { size: 0 }, { size: 1024 ** 3 },
		{ versionName: '<script>' }, { sha256: '../secret' }, { downloadUrl: latest().latest.downloadUrl.replace('health.linkwise.site', 'evil.example') },
		{ downloadUrl: latest().latest.downloadUrl + '?redirect=evil' }]) invalid.push({ ...latest(), latest: { ...latest().latest, ...fields } })
	for (const value of invalid) assert.throws(() => api.validateUpdateManifest(value))
})

test('Web, WeChat and iOS never request Android updates; English reminder remains actionable', async () => {
	for (const options of [{ native: false }, { platform: 'iOS' }]) {
		const { api, requests, storageCalls } = updates(options)
		assert.equal(await api.resumeUpdateChecks(), 'unsupported')
		assert.equal(await api.checkForUpdates(true), 'unsupported')
		assert.equal(await api.retryUpdateDownload(), 'unsupported')
		assert.equal(api.openUpdateDownloadBrowser(), false)
		assert.equal(requests.length, 0)
		assert.deepEqual(storageCalls, [])
	}
	const { api, requests, modals } = updates({ locale: 'en-US' })
	const initial = api.resumeUpdateChecks()
	await respond(requests[0], latest())
	assert.equal(modals[0].confirmText, 'Download')
	assert.equal(modals[0].cancelText, 'Later')
	assert.match(modals[0].content, /1.14.0/)
	modals[0].fail()
	await initial
})

test('Repeated checks cannot silently hand the same release to the browser again', async () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { api, requests, modals, opened, browserIntents } = updates({ locale })
		const initial = api.resumeUpdateChecks()
		await respond(requests[0], latest())
		modals[0].success({ confirm: true })
		await initial
		assert.equal(opened.length, 1)

		for (let i = 1; i <= 20; i++) {
			const repeated = api.checkForUpdates(true)
			assert.equal(api.checkForUpdates(true), repeated)
			await respond(requests[i], latest())
			assert.equal(modals[i].confirmText, locale === 'zh-CN' ? '查看下载' : 'View download')
			assert.match(modals[i].content, locale === 'zh-CN' ? /浏览器.*下载列表/ : /browser.*download list/i)
			modals[i].success({ confirm: true }); await repeated
			assert.equal(opened.length, 1, 'Normal confirmation must only view the existing download')
		}
		assert.equal(browserIntents.filter(item => item.method === 'startActivity').length, 20)

		const automatic = api.checkForUpdates()
		await respond(requests[21], latest())
		assert.equal(modals.length, 21)
		assert.equal(await automatic, 'download-opened')
		assert.equal(opened.length, 1)
	}
})

test('Browser launch failures release the handoff guard without automatic retries', async () => {
	for (const throwOnOpen of [false, true]) {
		const { api, requests, modals, opened, launches, toasts } = updates({ throwOnOpen })
		const initial = api.resumeUpdateChecks()
		await respond(requests[0], latest())
		modals[0].success({ confirm: true })
		await initial
		if (!throwOnOpen) launches[0].onError({ message: 'private browser detail' })
		assert.equal(opened.length, throwOnOpen ? 0 : 1)
		assert.equal(toasts.at(-1).title, '无法打开下载地址，请稍后重试。')
		assert.equal(requests.length, 1)

		const retry = api.checkForUpdates(true)
		await respond(requests[1], latest())
		assert.equal(modals[1].confirmText, '立即下载')
		modals[1].success({ confirm: false })
		await retry
	}
})

test('A newer release opens independently and a stale failure cannot clear its handoff', async () => {
	const { api, requests, modals, opened, launches, toasts } = updates()
	const initial = api.resumeUpdateChecks()
	await respond(requests[0], latest())
	modals[0].success({ confirm: true })
	await initial
	const newer = api.checkForUpdates(true)
	await respond(requests[1], latest(132))
	assert.equal(modals[1].confirmText, '立即下载')
	modals[1].success({ confirm: true })
	await newer
	assert.deepEqual(opened, [latest().latest.downloadUrl, latest(132).latest.downloadUrl])
	launches[0].onError({ message: 'late error from old browser handoff' })
	assert.equal(toasts.length, 0)

	const repeated = api.checkForUpdates(true)
	await respond(requests[2], latest(132))
	assert.equal(modals[2].confirmText, '查看下载')
	modals[2].success({ confirm: false })
	await repeated
	assert.equal(opened.length, 2)
})

test('Only a separate confirmed retry creates another handoff; stale same-URL failures cannot erase it', async () => {
	for (const locale of ['zh-CN', 'en-US']) {
		const { api, requests, modals, opened, launches, storage, toasts } = updates({ locale })
		const initial = api.resumeUpdateChecks()
		await respond(requests[0], latest())
		modals[0].success({ confirm: true }); await initial
		const firstToken = storage.get(handoffKey).token
		const cancelled = api.retryUpdateDownload()
		await respond(requests[1], latest())
		assert.equal(modals[1].confirmText, locale === 'zh-CN' ? '重新下载' : 'Download again')
		assert.match(modals[1].content, locale === 'zh-CN' ? /取消之前的下载/ : /cancelled the previous browser download/)
		modals[1].success({ confirm: false }); await cancelled
		assert.equal(opened.length, 1)
		const retry = api.retryUpdateDownload()
		assert.equal(api.retryUpdateDownload(), retry)
		assert.equal(api.checkForUpdates(true), retry)
		await respond(requests[2], latest())
		modals[2].success({ confirm: true }); modals[2].success({ confirm: true }); await retry
		assert.equal(opened.length, 2)
		assert.notEqual(storage.get(handoffKey).token, firstToken)
		launches[0].onError({ message: 'stale same-URL error' })
		assert.equal(toasts.length, 0)
		assert.ok(storage.has(handoffKey))
	}
})

test('Two entry contexts confirming the same release issue only one APK handoff', async () => {
	const storage = new Map(), a = updates({ storage }), b = updates({ storage })
	const first = a.api.checkForUpdates(true), second = b.api.checkForUpdates(true)
	await respond(a.requests[0], latest()); await respond(b.requests[0], latest())
	a.modals[0].success({ confirm: true }); await first
	b.modals[0].success({ confirm: true }); await second
	assert.equal(a.opened.length + b.opened.length, 1)
	assert.equal(b.browserIntents.filter(item => item.method === 'startActivity').length, 1)
})

test('Viewing stays URI-free even if the guard disappears during the modal or browser launch fails', async () => {
	for (const browserFailure of [false, true]) {
		const storage = new Map()
		storage.set(handoffKey, { schemaVersion: 1, token: 'existing-handoff', release: latest().latest })
		const { api, requests, modals, opened, toasts } = updates({ storage, browserFailure })
		assert.equal(api.openUpdateDownloadBrowser(), !browserFailure)
		assert.equal(requests.length, 0, 'Viewing an existing download also works offline')
		const check = api.checkForUpdates(true)
		await respond(requests[0], latest())
		assert.equal(modals[0].confirmText, '查看下载')
		storage.delete(handoffKey)
		modals[0].success({ confirm: true }); await check
		assert.equal(opened.length, 0, 'Never fall back to the APK URL')
		if (browserFailure) assert.equal(toasts.at(-1).title, '请手动打开浏览器，查看下载列表。')
	}
})

test('Read, write or persistence-verification failures cannot create an unguarded download', async () => {
	for (const options of [{ storageFailure: true }, { writeFailure: true }, { dropWrite: true }]) {
		const { api, requests, modals, opened, toasts } = updates(options)
		const check = api.checkForUpdates(true)
		if (requests[0]) { await respond(requests[0], latest()); modals[0].success({ confirm: true }) }
		assert.equal(await check, 'unavailable')
		assert.equal(opened.length, 0)
		assert.equal(api.updateState.checking, false)
		assert.equal(toasts.at(-1).title, '暂时无法检查更新，请稍后重试。')
	}
})

test('Installing the handed-off build retires the guard; invalid storage never supplies a download URL', async () => {
	const storage = new Map([[handoffKey, { schemaVersion: 1, token: 'installed', release: latest().latest }]])
	const current = updates({ storage, versionCode: '131' })
	const check = current.api.resumeUpdateChecks()
	await respond(current.requests[0], latest()); assert.equal(await check, 'current')
	assert.equal(storage.has(handoffKey), false)
	assert.equal(current.api.updateState.handoff, null)
	for (const record of ['broken-json', { schemaVersion: 1, token: 'bad', release: { ...latest().latest, downloadUrl: 'https://evil.example/app.apk' } }]) {
		storage.set(handoffKey, record)
		const fresh = updates({ storage })
		assert.equal(fresh.api.openUpdateDownloadBrowser(), false)
		assert.equal(fresh.opened.length, 0)
		const next = fresh.api.checkForUpdates(true)
		await respond(fresh.requests[0], latest()); fresh.modals[0].success({ confirm: true }); await next
		assert.deepEqual(fresh.opened, [latest().latest.downloadUrl])
	}
})
