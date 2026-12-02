<template>
	<view class="history-panel">
		<view class="history-heading"><text>{{ tr('咨询记录', 'Conversations') }}</text><view class="history-tools"><button class="history-refresh" :disabled="busy" @click="load">{{ busy ? tr('加载中…', 'Loading…') : tr('刷新', 'Refresh') }}</button><button class="history-close" @click="$emit('close')">{{ tr('收起', 'Close') }}</button></view></view>
		<text class="history-note">{{ tr('最近 20 个对话 · 仅本人账号可见', 'Latest 20 chats · Private to your account') }}</text>
		<text v-if="error" class="history-error">{{ error }}</text>
		<view v-if="translationBusy || translationError" class="history-translation">
			<text>{{ translationError ? tr('内容加载失败，请重试', 'Could not load content. Please retry.') : tr('加载中…', 'Loading…') }}</text>
			<button v-if="translationError" @click="refreshTranslation(true)">{{ tr('重试', 'Retry') }}</button>
		</view>
		<scroll-view scroll-y class="history-scroll">
			<text v-if="!busy && !items.length && !error" class="history-empty">{{ tr('还没有咨询记录。与专家开始对话后会显示在这里。', 'Start a conversation with an expert to see it here.') }}</text>
			<view v-for="item in items" :key="item.id" class="history-item" :class="{ 'history-item-active': item.id === activeId }">
				<button class="history-open" :aria-label="expertName(item.expertId) + ': ' + titleText(item)" :disabled="busy || disabled" @click="open(item)">
					<text class="history-title">{{ titleText(item) }}</text>
					<view class="history-meta"><text class="history-expert">{{ expertName(item.expertId) }}</text><text class="history-date">{{ dateText(item.updatedAt) }}</text></view>
				</button>
				<button class="history-delete" :disabled="busy || disabled" @click="remove(item)">{{ tr('删除', 'Delete') }}</button>
			</view>
		</scroll-view>
	</view>
</template>

<script>
	import { tr, localeState } from '../common/i18n.js'
	import { needsDisplayTranslation } from '../common/display-language.js'
	import { expertName, EXPERT_IDS } from '../common/experts.js'
	import { request, getConversation, restoreSession, accountState, activeConversationKey, clearActiveConversation, startTranslation, getTranslation } from '../common/api.js'

	export default {
		props: { visible: Boolean, disabled: Boolean, activeId: { type: String, default: '' } },
		emits: ['close', 'select', 'deleted'],
		data() { return { items: [], busy: false, error: '', loadGeneration: 0, translation: null, translationError: false, translationGeneration: 0, translationTimer: null, translationSource: '' } },
		computed: {
			userId() { return accountState.user && accountState.user.id },
			hasConsent() { return !!accountState.user && accountState.user.saveConsultations },
			locale() { return localeState.current },
			translationBusy() { return !!this.translation && ['queued', 'running'].includes(this.translation.state) },
			needsTranslation() { return this.items.some(item => needsDisplayTranslation(item.title, this.locale)) }
		},
		watch: {
			visible: { immediate: true, handler(value) { if (value) this.load(); else { this.loadGeneration++; this.busy = false; this.resetTranslation() } } },
			userId() { this.items = []; this.error = ''; this.loadGeneration++; this.busy = false; this.resetTranslation(); if (this.visible) this.load() },
			hasConsent(value) { if (!value) { this.items = []; this.loadGeneration++; this.busy = false; this.resetTranslation() } else if (this.visible) this.load() },
			locale() { this.resetTranslation(); this.refreshTranslation() }
		},
		beforeUnmount() { this.resetTranslation() },
		methods: {
			tr, expertName,
			dateText(value) {
				const date = new Date(value)
				if (Number.isNaN(date.getTime())) return '—'
				return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
			},
			titleText(item) {
				if (this.translation && this.translation.locale === this.locale && this.translation.state === 'complete') {
					const translated = this.translation.messages.find(value => value.id === item.id)
					if (translated) return translated.content
				}
				if (!needsDisplayTranslation(item.title, this.locale)) return item.title
				return this.translationError ? tr('内容暂不可用', 'Content unavailable') : tr('加载中…', 'Loading…')
			},
			resetTranslation() {
				this.translationGeneration++
				if (this.translationTimer) clearTimeout(this.translationTimer)
				this.translationTimer = null
				this.translation = null
				this.translationSource = ''
				this.translationError = false
			},
			async refreshTranslation(force = false) {
				if (!this.needsTranslation) { this.resetTranslation(); return }
				if (!this.visible || !this.userId || !this.hasConsent) return
				const snapshot = () => JSON.stringify([this.locale, this.items.map(item => [item.id, item.title])])
				const source = snapshot()
				if (!force && source === this.translationSource) return
				this.resetTranslation()
				this.translationSource = source
				const operation = this.translationGeneration, accountId = this.userId, locale = this.locale
				const current = () => operation === this.translationGeneration && this.visible && this.userId === accountId && this.hasConsent && snapshot() === source
				const deadline = Date.now() + 190000
				this.translation = { locale, state: 'queued', messages: [] }
				const accept = value => {
					if (!current()) return
					if (value.state === 'failed' || Date.now() > deadline) { this.translation = null; this.translationError = true; return }
					if (value.state === 'complete' && (value.messages.length !== this.items.length || value.messages.some(value => !this.items.some(item => item.id === value.id)))) throw new Error('History translation mismatch.')
					this.translation = value
					if (['queued', 'running'].includes(value.state)) this.translationTimer = setTimeout(async () => {
						try { if (current()) accept(await getTranslation('history', value.id, locale)) }
						catch { if (current()) { this.translation = null; this.translationError = true } }
					}, value.pollAfterMs)
				}
				try { accept(await startTranslation('history', locale)) }
				catch { if (current()) { this.translation = null; this.translationError = true } }
			},
			async load() {
				const operation = ++this.loadGeneration
				this.resetTranslation()
				this.busy = true
				this.error = ''
				try {
					await restoreSession()
					if (operation !== this.loadGeneration) return
					if (!accountState.user) { this.items = []; this.error = tr('请先登录后查看记录', 'Sign in to view history'); return }
					const result = await request('/conversations')
					if (operation !== this.loadGeneration) return
					if (!Array.isArray(result.conversations)) throw new Error('Invalid history response.')
					this.items = result.conversations
					this.refreshTranslation()
				} catch (error) { if (operation === this.loadGeneration) this.error = error.message }
				finally { if (operation === this.loadGeneration) this.busy = false }
			},
			async open(item) {
				if (this.busy || this.disabled) return
				const operation = ++this.loadGeneration
				this.busy = true
				this.error = ''
				try {
					const conversation = await getConversation(item.id)
					if (operation !== this.loadGeneration) return
					const expert = conversation.settings && conversation.settings.expertId
					if (!EXPERT_IDS.includes(expert)) throw new Error('Invalid expert in history.')
					uni.setStorageSync('wellness_selected_expert', expert)
					uni.setStorageSync(activeConversationKey(expert), item.id)
					this.$emit('select', conversation)
				} catch (error) { if (operation === this.loadGeneration) this.error = error.message }
				finally { if (operation === this.loadGeneration) this.busy = false }
			},
			async remove(item) {
				if (this.busy || this.disabled) return
				const operation = ++this.loadGeneration
				this.busy = true
				this.error = ''
				try {
					const confirmation = await new Promise(resolve => uni.showModal({ title: tr('删除咨询记录', 'Delete consultation'), content: tr('此对话的问题和回答将永久删除。', 'This conversation and its messages will be permanently deleted.'), confirmText: tr('确认', 'Confirm'), cancelText: tr('取消', 'Cancel'), success: resolve }))
					if (!confirmation.confirm || operation !== this.loadGeneration) return
					await request(`/conversations/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
					if (operation !== this.loadGeneration) return
					clearActiveConversation(item.id)
					this.items = this.items.filter(value => value.id !== item.id)
					this.resetTranslation()
					this.refreshTranslation()
					this.$emit('deleted', item.id)
				} catch (error) { if (operation === this.loadGeneration) this.error = error.message }
				finally { if (operation === this.loadGeneration) this.busy = false }
			}
		}
	}
</script>

<style scoped>
	.history-panel { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; padding: 10px 12px; background: #f5f9fc; color: #203b31; }
	.history-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 15px; font-weight: 600; flex-shrink: 0; }
	.history-tools { display: flex; align-items: center; gap: 4px; }
	.history-close, .history-refresh { margin: 0; padding: 0 7px; line-height: 28px; font-size: 11px; background: #fff; color: #204f3e; border-radius: 7px; }
	.history-note { font-size: 10px; color: #68786d; line-height: 1.4; margin: 4px 0 8px; flex-shrink: 0; }
	.history-translation { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; gap: 5px; margin-bottom: 6px; color: #68786d; font-size: 10px; line-height: 1.4; }
	.history-translation button { flex-shrink: 0; margin: 0; padding: 0 8px; line-height: 30px; font-size: 12px; color: #204f3e; background: #fff; border-radius: 8px; }
	.history-scroll { flex: 1; min-height: 0; height: 0; }
	.history-empty { display: block; padding: 16px 4px; font-size: 14px; color: #68786d; line-height: 1.7; }
	.history-item { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; padding: 5px 8px; border: 1px solid #e1e7de; border-radius: 8px; background: #fff; }
	.history-item-active { border-color: #204f3e; background: #edf2e7; }
	.history-open { flex: 1; min-width: 0; min-height: 38px; margin: 0; padding: 0; text-align: left; background: transparent; color: #203b31; line-height: 1.4; display: flex; flex-direction: column; justify-content: center; gap: 2px; }
	.history-meta { display: flex; align-items: center; gap: 5px; width: 100%; min-width: 0; line-height: 14px; }
	.history-expert { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; font-weight: 600; color: #204f3e; }
	.history-title { display: block; width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; line-height: 18px; font-size: 12px; }
	.history-date { flex-shrink: 0; font-size: 10px; color: #738076; }
	.history-delete { flex-shrink: 0; margin: 0; padding: 0 5px; line-height: 32px; font-size: 10px; color: #a83b35; background: #fff2f0; border-radius: 6px; }
	.history-error { display: block; margin-bottom: 12px; font-size: 13px; color: #a83b35; word-break: break-word; }
	button::after { border: 0; }
</style>
