import { reactive } from 'vue'
import { tr } from './i18n.js'

export const UPDATE_BASE = 'https://health.linkwise.site/app-updates'
export const updateState = reactive({ checking: false, handoff: null })
const HANDOFF_KEY = 'wellness_app_update_handoff_v1'
let foreground = false
let checkedOnLaunch = false
let pending = null

/** Read the installed native build, independently of bundled resource versions. */
export function installedAndroidVersion() {
	if (typeof plus === 'undefined' || plus.os?.name !== 'Android') return null
	const code = Number(plus.runtime?.versionCode)
	const name = plus.runtime?.version
	return Number.isSafeInteger(code) && code > 0 && typeof name === 'string' ? { code, name } : null
}

/** Only this app's immutable, fixed-origin APK URLs may open from a response. */
export function validateUpdateManifest(value) {
	if (!value || value.schemaVersion !== 1 || value.applicationId !== 'site.linkwise.health' ||
		value.platform !== 'android') throw new Error('Invalid update manifest')
	if (value.latest === null) return null
	const release = value.latest
	if (!release || !Number.isSafeInteger(release.versionCode) || release.versionCode <= 0 || release.versionCode > 2100000000 ||
		typeof release.versionName !== 'string' || release.versionName.length > 40 || !/^\d+\.\d+\.\d+$/.test(release.versionName) ||
		!Number.isSafeInteger(release.size) || release.size < 1024 || release.size > 512 * 1024 * 1024 ||
		typeof release.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(release.sha256) ||
		release.downloadUrl !== `${UPDATE_BASE}/apk/shunhezhiyang-${release.versionCode}-${release.sha256}.apk`) {
		throw new Error('Invalid Android release')
	}
	return release
}

function toast(zh, en) { uni.showToast({ title: tr(zh, en), icon: 'none' }) }

// This records only a browser handoff, not download progress or account state.
function readHandoff(version) {
	const value = uni.getStorageSync(HANDOFF_KEY)
	let record = null
	try {
		if (value?.schemaVersion === 1 && typeof value.token === 'string' && value.token.length > 0 && value.token.length < 100) {
			const release = validateUpdateManifest({ schemaVersion: 1, applicationId: 'site.linkwise.health', platform: 'android', latest: value.release })
			if (release) record = { schemaVersion: 1, token: value.token, release }
		}
	} catch { /* Ignore malformed local data; never open a stored URL directly. */ }
	if (record && record.release.versionCode <= version.code) {
		uni.removeStorageSync(HANDOFF_KEY)
		record = null
	}
	updateState.handoff = record?.release || null
	return record
}

function launchBrowser() {
	try {
		// Launch the browser's existing main activity without ANY download URI.
		const intent = plus.android.invoke('android.content.Intent', 'makeMainSelectorActivity',
			'android.intent.action.MAIN', 'android.intent.category.APP_BROWSER')
		plus.android.invoke(intent, 'addFlags', 0x10000000)
		plus.android.invoke(plus.android.runtimeMainActivity(), 'startActivity', intent)
		return true
	} catch {
		toast('请手动打开浏览器，查看下载列表。', 'Open your browser manually and check its downloads.')
		return false
	}
}

/** Viewing a previous handoff must never send the APK URL a second time. */
export function openUpdateDownloadBrowser() {
	const version = installedAndroidVersion()
	if (!version) return false
	try { if (readHandoff(version)) return launchBrowser() } catch { /* Fail closed. */ }
	return false
}

function openDownloadPage(release, retryToken = null) {
	const version = installedAndroidVersion()
	if (!version || release.versionCode <= version.code) return
	const previous = readHandoff(version)
	// Recheck after the modal: another entry may already have handed this over.
	if ((previous?.release.downloadUrl === release.downloadUrl && !retryToken) ||
		(retryToken && previous?.token !== retryToken)) {
		launchBrowser()
		return
	}
	const handoff = { schemaVersion: 1, token: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
		release: { versionCode: release.versionCode, versionName: release.versionName, size: release.size,
			sha256: release.sha256, downloadUrl: release.downloadUrl } }
	// Persist and verify BEFORE the external side effect, including process death.
	uni.setStorageSync(HANDOFF_KEY, handoff)
	if (readHandoff(version)?.token !== handoff.token) throw new Error('Download handoff was not saved')
	let failedOnce = false
	const failed = () => {
		if (failedOnce) return
		failedOnce = true
		try {
			// Stale callbacks cannot clear a newer version or an explicit retry.
			if (readHandoff(version)?.token !== handoff.token) return
			uni.removeStorageSync(HANDOFF_KEY)
			updateState.handoff = null
		} catch { /* Keep the guard if durable storage is unavailable. */ }
		toast('无法打开下载地址，请稍后重试。', 'Could not open the download. Please retry.')
	}
	try { plus.runtime.openURL(release.downloadUrl, failed) } catch { failed() }
}

function fetchManifest() {
	return new Promise((resolve, reject) => uni.request({
		url: `${UPDATE_BASE}/latest.json`, method: 'GET', timeout: 10000,
		header: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
		success(response) {
			if (response.statusCode === 200) resolve(response.data)
			else reject(new Error('Update service unavailable'))
		},
		fail: reject
	}))
}

async function performCheck(version, manual, retry) {
	try {
		readHandoff(version)
		const latest = validateUpdateManifest(await fetchManifest())
		if (!foreground && !manual) {
			checkedOnLaunch = false
			return 'deferred'
		}
		if (!latest || latest.versionCode <= version.code) {
			if (manual) toast('当前已是最新版本', 'You are up to date')
			return 'current'
		}
		const handoff = readHandoff(version)
		const alreadyOpened = handoff?.release.downloadUrl === latest.downloadUrl
		if (alreadyOpened && !manual) return 'download-opened'
		const retryToken = alreadyOpened && retry ? handoff.token : null
		const answer = await new Promise(resolve => uni.showModal({
			title: retryToken ? tr('重新下载此版本？', 'Download this version again?') : alreadyOpened ? tr('已交给浏览器下载', 'Download opened in browser') :
				tr('发现新版本 ', 'Update available: ') + latest.versionName,
			content: tr('当前版本：', 'Installed version: ') + version.name + '\n' +
				tr('安装包大小：', 'Download size: ') + (latest.size / 1024 / 1024).toFixed(1) + ' MB\n\n' +
				(retryToken ? tr('请确认已在浏览器取消之前的下载，且没有可安装的文件。继续会重新发起一次下载。',
					'Confirm that you cancelled the previous browser download and have no APK to install. Continuing starts a new download.') :
				alreadyOpened ? tr('请查看浏览器下载列表，继续下载或打开已下载的安装包。这里不会再次发起下载。如确需重下，请先取消旧任务，再使用“重新下载”。',
					'Check your browser download list to resume or install the APK. This will not start another download. To retry, cancel the old task first, then use Download again.') :
					tr('将在浏览器中下载，完成后点击安装包更新。', 'Download in your browser, then open the APK to update.')),
			confirmText: retryToken ? tr('重新下载', 'Download again') : alreadyOpened ? tr('查看下载', 'View download') : tr('立即下载', 'Download'),
			cancelText: alreadyOpened ? tr('关闭', 'Close') : tr('稍后', 'Later'),
			success: resolve, fail: () => resolve({ confirm: false })
		}))
		if (answer.confirm) {
			if (alreadyOpened && !retryToken) launchBrowser()
			else openDownloadPage(latest, retryToken)
		}
		return 'available'
	} catch {
		if (manual) toast('暂时无法检查更新，请稍后重试。', 'Could not check for updates. Please retry.')
		return 'unavailable'
	}
}

/** Concurrent taps share one request and one optional reminder. */
function startCheck(manual, retry = false) {
	const version = installedAndroidVersion()
	if (!version) return Promise.resolve('unsupported')
	if (pending) return pending
	updateState.checking = true
	pending = performCheck(version, manual, retry).finally(() => { pending = null; updateState.checking = false })
	return pending
}

export function checkForUpdates(manual = false) { return startCheck(manual) }

/** Only this separate action, followed by confirmation, may repeat a handoff. */
export function retryUpdateDownload() { return startCheck(true, true) }

/** Check once per process launch; returning from a browser must not nag again. */
export function resumeUpdateChecks() {
	foreground = true
	if (checkedOnLaunch) return Promise.resolve('checked')
	checkedOnLaunch = true
	return checkForUpdates()
}

export function pauseUpdateChecks() {
	foreground = false
}
