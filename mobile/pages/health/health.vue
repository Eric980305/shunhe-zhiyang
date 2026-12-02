<template>
	<view class="health-page wellness-page">
		<text class="health-title">{{ tr('我的健康画像', 'My health profile') }}</text>
		<text class="health-intro">{{ tr('AI 根据问答和您的补充持续整理。', 'AI keeps your profile updated from conversations and your additions.') }}</text>
		<view v-if="!user" class="health-card"><text>{{ tr('请先登录，再查看自己的健康画像。', 'Sign in to view your health profile.') }}</text></view>
		<view v-else-if="loading" class="health-card"><text>{{ tr('正在读取…', 'Loading…') }}</text></view>
		<template v-else-if="ready">
			<view class="health-card">
				<text class="field-label">{{ tr('当前画像', 'Current profile') }}</text>
				<text v-if="saved" class="health-summary">{{ saved }}</text>
				<text v-else class="health-empty">{{ emptyProfile }}</text>
				<text v-if="saved && updatedAt" class="health-update">{{ tr('最近更新：', 'Updated: ') }}{{ formatUpdatedAt(updatedAt) }}</text>
				<text v-if="updating" class="health-status" role="status">{{ update.state === 'queued' ? tr('已提交，等待 AI 整理…', 'Submitted. Waiting for AI…') : tr('AI 正在更新画像…', 'AI is updating your profile…') }}</text>
				<text v-else-if="update && update.state === 'failed'" class="health-error" role="alert">{{ tr('这次画像更新未成功，原画像已保留。可补充信息后重新提交。', 'This profile update failed. Your previous profile is kept. You can submit the details again.') }}</text>
			</view>
			<view class="health-card health-supplement">
				<text class="field-label">{{ tr('补充或调整', 'Add or change details') }}</text>
				<text class="field-help">{{ tr('告诉 AI 要补充、更正或删除什么，它会重新整理画像。', 'Tell AI what to add, correct or remove. It will update the profile for you.') }}</text>
				<textarea v-model="draft" class="health-input" :maxlength="2000" :disabled="busy || updating" :show-confirm-bar="false" :placeholder="tr('例如：最近睡眠改善了，删除以前失眠的记录；补充对花生过敏。', 'For example: My sleep has improved. Remove the old sleep concern and add my peanut allergy.')" />
				<text class="health-count">{{ draft.length }}/2000</text>
				<button class="health-primary" :disabled="busy || updating || !user.saveConsultations || !draft.trim() || draft.length > 2000" :loading="busy" @click="save">{{ tr('交给 AI 整理', 'Update with AI') }}</button>
				<button v-if="saved || updating" class="health-delete" :disabled="busy" @click="remove">{{ tr('清空用户画像', 'Clear profile') }}</button>
				<text class="field-help health-privacy">{{ tr('基于您的自述整理，客服管理员可在提供服务时查看已保存的画像。可随时更正或清空，请勿填写证件号或联系方式。', 'Based on your reports. Support administrators can view your saved profile when providing service. You can correct or clear it anytime. Do not include ID numbers or contact details.') }}</text>
				<text v-if="!user.saveConsultations" class="health-error">{{ tr('当前账号已停用信息保存，无法更新画像。', 'Saving is disabled for this account.') }}</text>
			</view>
		</template>
		<text v-if="error" class="health-error" role="alert">{{ error }}</text>
		<button v-if="error && user" class="health-delete" @click="load()">{{ tr('重新读取', 'Reload') }}</button>
		<text v-if="notice" class="health-notice" role="status">{{ notice }}</text>
	</view>
</template>

<script>
	import { accountState, healthMemory, restoreSession } from '../../common/api.js'
	import { tr, localeState, syncPlatformLanguage } from '../../common/i18n.js'

	export default {
		data() { return { draft: '', saved: '', revision: 0, updatedAt: null, update: null, submittedId: '', loading: false, reading: false, busy: false, ready: false, visible: false, generation: 0, pollTimer: null, error: '', notice: '' } },
		computed: {

			user() { return accountState.user },
			updating() { return !!this.update && ['queued', 'running'].includes(this.update.state) },
			emptyProfile() {
				const name = this.user && (this.user.nickname || this.user.username) || tr('当前', 'this user')
				return tr(`暂无${name}用户画像`, `No health profile for ${name} yet`)
			}
		},
		watch: { 'user.id'() { this.clear(); if (this.visible && this.user) this.load() } },
		async onShow() {
			syncPlatformLanguage(); this.visible = true
			try { await restoreSession(); if (this.visible && this.user && !this.reading) await this.load() }
			catch { if (this.visible) this.error = tr('无法恢复登录，请返回“我的”重新登录。', 'Return to Profile and sign in again.') }
		},
		onHide() { this.visible = false; this.clear() },
		onUnload() { this.visible = false; this.clear() },
		methods: {
			tr,
			formatUpdatedAt(value) {
				const date = new Date(value), pad = part => String(part).padStart(2, '0')
				return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
			},
			clear() {
				clearTimeout(this.pollTimer); this.pollTimer = null; this.generation++
				this.draft = ''; this.saved = ''; this.revision = 0; this.updatedAt = null; this.update = null; this.submittedId = ''
				this.ready = false; this.loading = false; this.reading = false; this.busy = false; this.error = ''; this.notice = ''
			},
			current(id, generation) { return this.visible && this.user && this.user.id === id && this.generation === generation },
			apply(memory) {
				this.saved = memory.notes; this.revision = memory.revision; this.updatedAt = memory.updatedAt; this.update = memory.update || null; this.ready = true
				if (this.submittedId && this.update && this.update.id === this.submittedId && this.update.state === 'completed') {
					this.draft = ''; this.submittedId = ''; this.notice = tr('AI 已更新画像，后续咨询会参考相关信息。', 'AI has updated your profile. Future consultations can use the relevant details.')
				}
			},
			schedule() {
				clearTimeout(this.pollTimer); this.pollTimer = null
				if (this.visible && this.updating) this.pollTimer = setTimeout(() => this.load(), 2000)
			},
			async load() {
				if (!this.user || !this.visible || this.reading || this.busy) return
				const id = this.user.id, generation = this.generation
				this.reading = true; this.loading = !this.ready; this.error = ''
				try {
					const memory = await healthMemory()
					if (!this.current(id, generation)) return
					this.apply(memory); this.schedule()
				} catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
				finally { if (this.current(id, generation)) { this.loading = false; this.reading = false } }
			},
			explain(error) {
				if (error.status === 403) return tr('当前账号已停用信息保存。', 'Saving is disabled for this account.')
				if (error.status === 404) return tr('健康画像服务尚未启用，请稍后重试。', 'Health profiles are not enabled yet. Please retry later.')
				if (error.status === 409) return tr('健康画像已更新，请重新读取后提交补充。', 'Your profile has changed. Reload before submitting your update.')
				if (error.status === 429) return tr('AI 正忙，请稍后重新提交。', 'AI is busy. Please submit again shortly.')
				return tr('暂时无法更新或读取画像，请检查网络后重试。', 'Unable to update or load your profile. Check your connection and retry.')
			},
			async save() {
				if (!this.user || !this.ready || this.busy || this.reading || this.updating || !this.user.saveConsultations || !this.draft.trim() || this.draft.length > 2000) return
				const id = this.user.id, generation = this.generation
				this.busy = true; this.error = ''; this.notice = ''
				try {
					const memory = await healthMemory('PUT', this.draft.trim(), this.revision, localeState.current)
					if (!this.current(id, generation)) return
					this.submittedId = memory.update && memory.update.id || ''; this.apply(memory); this.schedule()
				} catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
				finally { if (this.current(id, generation)) this.busy = false }
			},
			async remove() {
				if (!this.user || !this.ready || this.busy || (!this.saved && !this.updating)) return
				const id = this.user.id, generation = ++this.generation
				clearTimeout(this.pollTimer); this.pollTimer = null; this.reading = false
				this.busy = true; this.error = ''; this.notice = ''
				try {
					const result = await new Promise(resolve => uni.showModal({
						title: tr('清空用户画像', 'Clear profile'), content: tr('清空画像并取消本次整理。已有咨询记录保留。', 'Clear your profile and cancel pending updates. Existing conversations are kept.'),
						confirmText: tr('清空', 'Clear'), cancelText: tr('取消', 'Cancel'), success: resolve, fail: () => resolve({ confirm: false })
					}))
					if (!result.confirm || !this.current(id, generation)) return
					const memory = await healthMemory('DELETE')
					if (!this.current(id, generation)) return
					this.apply(memory); this.draft = ''; this.submittedId = ''; this.schedule()
					this.notice = tr('用户画像已清空。', 'Your profile has been cleared.')
				} catch (error) { if (this.current(id, generation)) this.error = this.explain(error) }
				finally { if (this.current(id, generation)) { this.busy = false; this.schedule() } }
			}
		}
	}
</script>

<style scoped>
	.health-page { max-width: 880px; min-height: calc(100vh - var(--window-top)); margin: 0 auto; padding: 24px 16px 36px; box-sizing: border-box; background: #f7f8f3; color: #203b31; }
	.health-title { display: block; font-size: 23px; font-weight: 600; }
	.health-intro, .field-help { display: block; color: #68786d; font-size: 13px; line-height: 1.7; margin: 10px 0 16px; }
	.health-card { padding: 18px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }
	.health-supplement { margin-top: 16px; }
	.field-label { display: block; font-size: 16px; font-weight: 600; }
	.health-summary { display: block; margin-top: 14px; font-size: 15px; line-height: 1.8; white-space: pre-wrap; overflow-wrap: anywhere; }
	.health-empty, .health-update { display: block; margin-top: 12px; color: #68786d; font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
	.health-input { display: block; width: 100%; height: 140px; padding: 12px; box-sizing: border-box; border-radius: 14px; background: #f1f4ec; font-size: 15px; line-height: 1.7; }
	.health-count { display: block; margin: 8px 0; color: #68786d; text-align: right; font-size: 12px; }
	.health-primary { margin: 14px 0 0; padding: 0 12px; line-height: 46px; font-size: 15px; border-radius: 16px; color: #fff; background: #204f3e; }
	.health-delete { margin: 14px 0 0; padding: 0 12px; line-height: 42px; color: #68786d; background: transparent; font-size: 14px; }
	.health-privacy { margin-bottom: 0; }
	.health-error, .health-notice, .health-status { display: block; margin: 14px 0; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
	.health-error { color: #a83b35; }
	.health-notice, .health-status { color: #236a53; }
</style>
