import { reactive } from 'vue'
import { validBirthEnvelope } from './birth-context.js'
import { discardChatImageTemps } from './chat-images.js'

const SESSION_KEY = 'wellness_session'
const DEVELOPMENT_BASE_KEY = 'wellness_development_api'
const PRODUCTION_BASE = 'https://health.linkwise.site/api/v1'
let generation = 0
let accessToken = uni.getStorageSync(SESSION_KEY) || ''

export const accountState = reactive({ user: null, restoring: false })
export function accountSessionKey() { return accountState.user ? `${generation}:${accountState.user.id}` : '' }
export const birthState = reactive({ owner: '', gender: 'unspecified', revision: 0 })
let birthEpoch = 0
let birthWrite = null

function clearBirthState() {
	birthEpoch++
	birthWrite = null
	birthState.owner = ''; birthState.gender = 'unspecified'; birthState.revision++
}

export class ApiError extends Error {
	constructor(message, status = 0) {
		super(message)
		this.status = status
	}
}

export function apiBase() {
	const local = uni.getStorageSync(DEVELOPMENT_BASE_KEY)
	if (process.env.NODE_ENV === 'development' && typeof local === 'string' &&
		/^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d{2,5})?\/api\/v1$/.test(local)) {
		return local
	}
	if (process.env.NODE_ENV === 'development' && typeof location !== 'undefined' &&
		location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname)) {
		return `http://${location.hostname}:18085/api/v1`
	}
	return PRODUCTION_BASE
}

function clearSession() {
	generation++
	clearBirthState()
	accessToken = ''
	accountState.user = null
	uni.removeStorageSync(SESSION_KEY)
}

export function setDevelopmentApiBase(base) {
	if (process.env.NODE_ENV !== 'development' || !/^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d{2,5})?\/api\/v1$/.test(base)) {
		throw new ApiError('Only explicit local development addresses are allowed.')
	}
	clearSession()
	uni.setStorageSync(DEVELOPMENT_BASE_KEY, base)
}

function parseResponse(response) {
	let body = response.data
	if (typeof body === 'string' && body) {
		try { body = JSON.parse(body) } catch { throw new ApiError('Invalid server response.') }
	}
	if (response.statusCode < 200 || response.statusCode >= 300) {
		const detail = body && typeof body.detail === 'string' ? body.detail : 'Request rejected.'
		throw new ApiError(detail, response.statusCode)
	}
	return response.statusCode === 204 ? null : body
}

/** Use native uni-app transport on every target; never retry paid requests. */
export function request(path, { method = 'GET', data, authenticated = true, contentType = 'application/json', timeout = 15000, onTask } = {}) {
	const token = accessToken
	const startedGeneration = generation
	return new Promise((resolve, reject) => {
		const task = uni.request({
			url: `${apiBase()}${path}`,
			method, data, timeout,
			header: { 'Content-Type': contentType, ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}) },
			success(response) {
				if (startedGeneration !== generation) { reject(new ApiError('Account changed.', 409)); return }
				try { resolve(parseResponse(response)) } catch (error) {
					if (authenticated && error.status === 401 && token === accessToken) clearSession()
					reject(error)
				}
			},
			fail() { reject(new ApiError('Connection failed. Check the network and server address.')) }
		})
		if (onTask) onTask(task)
	})
}

function validateUser(user) {
	if (!user || typeof user.id !== 'string' || typeof user.username !== 'string' || typeof user.saveConsultations !== 'boolean') {
		throw new ApiError('Invalid account response.')
	}
	if ((user.nickname !== undefined && typeof user.nickname !== 'string') ||
		(user.hasAvatar !== undefined && typeof user.hasAvatar !== 'boolean') ||
		(user.wechatLinked !== undefined && typeof user.wechatLinked !== 'boolean') ||
		(user.phoneMasked !== undefined && (typeof user.phoneMasked !== 'string' || (user.phoneMasked !== '' && !/^\*{4}\d{4}$/.test(user.phoneMasked))))) throw new ApiError('Invalid profile response.')
	return user
}

function acceptSession(result) {
	const user = validateUser(result && result.user)
	if (!result || typeof result.accessToken !== 'string' || result.tokenType !== 'Bearer') throw new ApiError('Invalid login response.')
	generation++
	clearBirthState()
	accessToken = result.accessToken
	uni.setStorageSync(SESSION_KEY, accessToken)
	accountState.user = user
	return user
}

export async function signIn(username, password, register = false) {
	if (register) await request('/auth/register', { method: 'POST', data: { username, password }, authenticated: false })
	return acceptSession(await request('/auth/login', { method: 'POST', data: { username, password }, authenticated: false }))
}

/** Mini Program identity and optional profile entry are independent capabilities. */
function weChatCode() {
	const startedGeneration = generation
	return new Promise((resolve, reject) => uni.login({
		provider: 'weixin', timeout: 10000,
		success(result) {
			if (generation !== startedGeneration) { reject(new ApiError('Account changed.', 409)); return }
			if (!result || typeof result.code !== 'string' || !result.code) { reject(new ApiError('No WeChat login code was returned.')); return }
			resolve(result.code)
		},
		fail() { reject(new ApiError('WeChat sign-in was cancelled or failed.')) }
	}))
}

export async function signInWithWeChat() {
	const code = await weChatCode()
	return acceptSession(await request('/auth/wechat/mini', { method: 'POST', data: { code }, authenticated: false }))
}

export async function linkWeChat() {
	const code = await weChatCode()
	const result = await request('/auth/wechat/mini/link', { method: 'POST', data: { code } })
	accountState.user = validateUser(result && result.user)
}

export async function saveProfile(nickname) {
	const result = await request('/auth/profile', { method: 'PATCH', data: { nickname } })
	accountState.user = validateUser(result && result.user)
}

/** Only the owner-scoped gender/revision is shared in memory; never cache dates. */
export async function birthInformation(method = 'GET', data) {
	const preview = method === 'POST'
	const owner = accountState.user?.id, startedGeneration = generation
	// A view may close during autosave; new readers must observe its committed result.
	if (method === 'GET' && birthWrite) { try { await birthWrite } catch { /* The following GET can still recover the saved state. */ } }
	if (startedGeneration !== generation) throw new ApiError('Account changed.', 409)
	const mutation = method !== 'GET' && !preview
	if (mutation && birthWrite) throw new ApiError('Information sync is in progress.', 409)
	const epoch = method === 'GET' || preview ? birthEpoch : ++birthEpoch
	const pending = request('/auth/birth-profile' + (preview ? '/preview' : ''), { method, ...(data ? { data } : {}) })
	if (mutation) birthWrite = pending
	let result
	try { result = await pending } finally { if (mutation && birthWrite === pending) birthWrite = null }
	if (!validBirthEnvelope(result, preview)) throw new ApiError('Invalid birth context response.')
	if (startedGeneration !== generation || (!preview && epoch !== birthEpoch)) throw new ApiError('Birth information changed.', 409)
	if (!preview && owner && accountState.user?.id === owner && accountState.user.saveConsultations) {
		birthState.owner = owner
		birthState.gender = result.gender || result.birthProfile?.input.gender || 'unspecified'
		if (method !== 'GET') birthState.revision++
	}
	return result
}

/** Health notes stay server-side; do not persist drafts or responses on the device. */
export async function healthMemory(method = 'GET', instruction = '', revision, locale = 'zh-CN') {
	const result = await request('/auth/health-memory', { method, ...(method === 'PUT' ? { data: { instruction, revision, locale } } : {}) })
	const memory = result && result.healthMemory
	if (!memory || typeof memory.notes !== 'string' || Array.from(memory.notes).length > 2000 ||
		!Number.isSafeInteger(memory.revision) || memory.revision < 0 ||
		(memory.updatedAt !== null && (!Number.isSafeInteger(memory.updatedAt) || memory.updatedAt < 0))) throw new ApiError('Invalid health memory response.')
	const update = result.profileUpdate || null
	if (update && (typeof update.id !== 'string' || !['queued', 'running', 'completed', 'failed', 'cancelled'].includes(update.state) || !Number.isSafeInteger(update.updatedAt))) throw new ApiError('Invalid profile update response.')
	return { ...memory, update }
}

/** The native phone authorization code is separate from the login code. */
export async function bindWeChatPhone(code) {
	const result = await request('/auth/wechat/mini/phone', { method: 'POST', data: { code } })
	accountState.user = validateUser(result && result.user)
}

export async function removePhone() {
	const result = await request('/auth/phone', { method: 'DELETE' })
	accountState.user = validateUser(result && result.user)
}

export function uploadAvatar(filePath) {
	const token = accessToken
	const startedGeneration = generation
	return new Promise((resolve, reject) => uni.uploadFile({
		url: `${apiBase()}/auth/avatar`, filePath, name: 'file', timeout: 15000,
		header: { Authorization: `Bearer ${token}` },
		success(response) {
			if (generation !== startedGeneration) { reject(new ApiError('Account changed.', 409)); return }
			try {
				const result = parseResponse(response)
				accountState.user = validateUser(result && result.user)
				resolve(accountState.user)
			} catch (error) {
				if (error.status === 401 && token === accessToken) clearSession()
				reject(error)
			}
		},
		fail() { reject(new ApiError('Avatar upload failed.')) }
	}))
}

/** Avatars remain owner-private; image elements receive only local temporary paths. */
export function downloadAvatar() {
	const token = accessToken
	const startedGeneration = generation
	return new Promise((resolve, reject) => uni.downloadFile({
		url: `${apiBase()}/auth/avatar`, timeout: 15000,
		header: { Authorization: `Bearer ${token}` },
		success(result) {
			if (generation !== startedGeneration) { reject(new ApiError('Account changed.', 409)); return }
			if (result.statusCode !== 200 || !result.tempFilePath) {
				if (result.statusCode === 401 && token === accessToken) clearSession()
				reject(new ApiError('Avatar download failed.', result.statusCode)); return
			}
			resolve(result.tempFilePath)
		},
		fail() { reject(new ApiError('Avatar download failed.')) }
	}))
}

let restorePromise = null
export function restoreSession() {
	if (!accessToken) return Promise.resolve(null)
	if (restorePromise) return restorePromise
	accountState.restoring = true
	restorePromise = request('/auth/me').then(result => {
		const user = validateUser(result && result.user)
		if (birthState.owner !== user.id || !user.saveConsultations) clearBirthState()
		accountState.user = user
		return accountState.user
	}).finally(() => { accountState.restoring = false; restorePromise = null })
	return restorePromise
}

export async function signOut() {
	await request('/auth/logout', { method: 'POST' })
	clearSession()
}

export async function saveConsent(value) {
	const result = await request('/auth/privacy', { method: 'PATCH', data: { saveConsultations: value } })
	accountState.user = validateUser(result && result.user)
	if (!accountState.user.saveConsultations) clearBirthState()
}

export function validateConversation(value) {
	if (!value || typeof value.id !== 'string' || !Array.isArray(value.messages) || value.messages.some(message =>
		!message || typeof message.id !== 'string' || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string')) {
		throw new ApiError('Invalid conversation response.')
	}
	if (value.pending && (typeof value.pending.stage !== 'string' || typeof value.pending.startedAt !== 'number')) throw new ApiError('Invalid progress response.')
	for (const message of value.messages) {
		if (message.images !== undefined && (message.role !== 'user' || !Array.isArray(message.images) || message.images.length > 3 || new Set(message.images.map(image => image?.id)).size !== message.images.length)) throw new ApiError('Invalid image attachments.')
		for (const image of message.images || []) validateChatImage(image)
	}
	if (value.pending && value.pending.queuePosition !== undefined && (!Number.isSafeInteger(value.pending.queuePosition) || value.pending.queuePosition < 0)) throw new ApiError('Invalid queue response.')
	if (value.pending && value.pending.pollAfterMs !== undefined && (!Number.isSafeInteger(value.pending.pollAfterMs) || value.pending.pollAfterMs < 1000 || value.pending.pollAfterMs > 15000)) throw new ApiError('Invalid polling response.')
	if (value.pending && value.pending.safetyNotice != null && typeof value.pending.safetyNotice !== 'string') throw new ApiError('Invalid safety notice.')
	if (value.messages.some(message => (message.stopped !== undefined && typeof message.stopped !== 'boolean') || (message.quote &&
		(typeof message.quote.id !== 'string' || !['user', 'assistant'].includes(message.quote.role) || typeof message.quote.content !== 'string' || message.quote.content.length > 2000)))) throw new ApiError('Invalid quoted message.')
	return value
}

const CHAT_IMAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
function validateChatImage(image) {
	if (!image || typeof image.id !== 'string' || !CHAT_IMAGE_ID.test(image.id) || image.mimeType !== 'image/jpeg' ||
		!Number.isSafeInteger(image.bytes) || image.bytes <= 0 || image.bytes > 8 * 1024 * 1024 ||
		![image.width, image.height].every(value => Number.isSafeInteger(value) && value > 0 && value <= 3072)) throw new ApiError('Invalid image attachment.')
	return { id: image.id, mimeType: image.mimeType, bytes: image.bytes, width: image.width, height: image.height }
}

export function uploadChatImage(conversationId, filePath, onTask) {
	const token = accessToken, startedGeneration = generation
	return new Promise((resolve, reject) => {
		const task = uni.uploadFile({
			url: `${apiBase()}/conversations/${encodeURIComponent(conversationId)}/images`, filePath, name: 'file', timeout: 60000,
			header: { Authorization: `Bearer ${token}` },
			success(response) {
				if (generation !== startedGeneration) { reject(new ApiError('Account changed.', 409)); return }
				try { const result = parseResponse(response); resolve(validateChatImage(result && result.image)) }
				catch (error) { if (error.status === 401 && token === accessToken) clearSession(); reject(error) }
			},
			fail() { reject(new ApiError('图片上传未完成，请重试。 / Image upload did not complete.')) }
		})
		if (onTask) onTask(task)
	})
}

export function downloadChatImage(conversationId, imageId) {
	if (!CHAT_IMAGE_ID.test(imageId)) return Promise.reject(new ApiError('Invalid image ID.'))
	const token = accessToken, startedGeneration = generation
	return new Promise((resolve, reject) => uni.downloadFile({
		url: `${apiBase()}/conversations/${encodeURIComponent(conversationId)}/images/${imageId}`, timeout: 30000,
		header: { Authorization: `Bearer ${token}` },
		success(result) {
			if (generation !== startedGeneration) { discardChatImageTemps([result.tempFilePath]); reject(new ApiError('Account changed.', 409)); return }
			if (result.statusCode !== 200 || typeof result.tempFilePath !== 'string' || !result.tempFilePath) { reject(new ApiError('图片加载失败 / Image download failed.', result.statusCode)); return }
			resolve(result.tempFilePath)
		}, fail() { reject(new ApiError('图片加载失败 / Image download failed.')) }
	}))
}

export function removeChatImage(conversationId, imageId) {
	if (!CHAT_IMAGE_ID.test(imageId)) return Promise.reject(new ApiError('Invalid image ID.'))
	return request(`/conversations/${encodeURIComponent(conversationId)}/images/${imageId}`, { method: 'DELETE' })
}

export async function getConversation(id, { waitMs = 0 } = {}) {
	if (!Number.isSafeInteger(waitMs) || waitMs < 0 || waitMs > 10000) throw new ApiError('Invalid completion wait.')
	const result = await request(`/conversations/${encodeURIComponent(id)}${waitMs ? `?waitMs=${waitMs}` : ''}`)
	return validateConversation(result && result.conversation)
}

export async function createConversation() {
	const result = await request('/conversations', { method: 'POST' })
	return validateConversation(result && result.conversation)
}

export async function startChat(data) {
	let result
	try { result = await request('/chat/tasks', { method: 'POST', data }) }
	catch (error) {
		if (error.status === 422) throw new ApiError(data.locale === 'en-US' ? 'The question was not submitted. Please try again later.' : '问题未提交，请稍后重试。', 422)
		throw error
	}
	if (!result || result.state !== 'running' || result.conversationId !== data.conversationId || typeof result.turnId !== 'string' || (data.turnId && result.turnId !== data.turnId)) throw new ApiError('Invalid task response.')
	if (result.safetyNotice != null && typeof result.safetyNotice !== 'string') throw new ApiError('Invalid safety notice.')
	return result
}

/** A correlation key, never an account credential; permits stopping before 202. */
export function createTurnId() {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, marker => {
		const digit = Math.floor(Math.random() * 16)
		return (marker === 'x' ? digit : (digit & 3) | 8).toString(16)
	})
}

export async function cancelChat(id, turnId) {
	const result = await request(`/conversations/${encodeURIComponent(id)}/turns/${encodeURIComponent(turnId)}/cancel`, { method: 'POST' })
	const conversation = validateConversation(result && result.conversation)
	if (conversation.id !== id || conversation.pending?.turnId === turnId || conversation.messages.some(message => message.id === `${turnId}-assistant`)) throw new ApiError('Stop was not confirmed.')
	return conversation
}

export async function deleteMessage(id, messageId) {
	const result = await request(`/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' })
	const conversation = validateConversation(result && result.conversation)
	if (conversation.id !== id || conversation.messages.some(message => message.id === messageId)) throw new ApiError('Deletion was not confirmed.')
	return conversation
}

/** Translations are display-only, scoped to server-saved text and the active account. */
function validateTranslation(result, locale) {
	const value = result && result.translation
	if (!value || typeof value.id !== 'string' || !['zh-CN', 'en-US'].includes(value.locale) || (locale && value.locale !== locale) ||
		!['queued', 'running', 'complete', 'failed'].includes(value.state) || !Array.isArray(value.messages) ||
		value.messages.some(item => !item || typeof item.id !== 'string' || typeof item.content !== 'string') ||
		new Set(value.messages.map(item => item.id)).size !== value.messages.length ||
		!Number.isSafeInteger(value.pollAfterMs) || value.pollAfterMs < 1000 || value.pollAfterMs > 15000 ||
		(value.error !== null && typeof value.error !== 'string')) throw new ApiError('Invalid translation response.')
	return value
}

export async function startTranslation(id, locale) {
	return validateTranslation(await request(`/conversations/${encodeURIComponent(id)}/translation`, { method: 'POST', data: { locale } }), locale)
}

export async function getTranslation(id, jobId, locale) {
	const value = validateTranslation(await request(`/conversations/${encodeURIComponent(id)}/translation/${encodeURIComponent(jobId)}`), locale)
	if (value.id !== jobId) throw new ApiError('Translation task mismatch.')
	return value
}

/** Multipart transport is shared by Web, App and Mini Program clients. */
export function uploadDocument(libraryId, filePath, filename) {
	const token = accessToken
	const startedGeneration = generation
	return new Promise((resolve, reject) => {
		uni.uploadFile({
			url: `${apiBase()}/knowledge-bases/${encodeURIComponent(libraryId)}/upload`,
			filePath, name: 'file', formData: { filename }, timeout: 60000,
			header: { Authorization: `Bearer ${token}` },
			success(response) {
				if (startedGeneration !== generation) { reject(new ApiError('Account changed.', 409)); return }
				try { resolve(parseResponse(response)) } catch (error) {
					if (error.status === 401 && token === accessToken) clearSession()
					reject(error)
				}
			},
			fail() { reject(new ApiError('Upload connection failed. Check library status before retrying.')) }
		})
	})
}

export function downloadDocument(libraryId, filename) {
	const token = accessToken
	return new Promise((resolve, reject) => {
		uni.downloadFile({
			url: `${apiBase()}/knowledge-bases/${encodeURIComponent(libraryId)}/download?filename=${encodeURIComponent(filename)}`,
			header: { Authorization: `Bearer ${token}` }, timeout: 15000,
			success(result) {
				if (token !== accessToken) { reject(new ApiError('Account changed.', 409)); return }
				if (result.statusCode !== 200) { reject(new ApiError('Download failed.', result.statusCode)); return }
				resolve(result.tempFilePath)
			},
			fail() { reject(new ApiError('Download connection failed.')) }
		})
	})
}

export function activeConversationKey(expertId) {
	return accountState.user ? `wellness_active_${accountState.user.id}_${expertId}` : ''
}

/** Deletion must not clear another expert's current conversation. */
export function clearActiveConversation(id) {
	for (const expert of ['integrative', 'healing', 'frontier']) {
		const key = activeConversationKey(expert)
		if (key && uni.getStorageSync(key) === id) uni.removeStorageSync(key)
	}
}
