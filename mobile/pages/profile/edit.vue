<template>
	<view class="profile-edit-page wellness-page">
		<view class="edit-meta"><text class="edit-caption">{{ tr('个人资料', 'Personal details') }}</text><AppMeta compact hide-author /></view>
		<view v-if="loading" class="edit-card"><text class="edit-help">{{ tr('正在读取资料…', 'Loading your profile…') }}</text></view>
		<view v-else-if="user && ready && user.id === ownerId" class="edit-card">
			<text class="edit-help">{{ tr('头像和昵称仅用于展示。', 'Your avatar and nickname are for display only.') }}</text>
			<button v-if="miniProgram" class="avatar-picker" open-type="chooseAvatar" :disabled="busy" @chooseavatar="chooseAvatar"><image v-if="avatarDraft || avatarPath" class="avatar-preview" :src="avatarDraft || avatarPath" mode="aspectFill" /><text v-else class="avatar-placeholder">{{ avatarInitial }}</text><text>{{ tr('选择头像', 'Choose avatar') }}</text><text class="avatar-arrow">›</text></button>
			<button v-else class="avatar-picker" :disabled="busy" @click="chooseImage"><image v-if="avatarDraft || avatarPath" class="avatar-preview" :src="avatarDraft || avatarPath" mode="aspectFill" /><text v-else class="avatar-placeholder">{{ avatarInitial }}</text><text>{{ tr('选择头像', 'Choose avatar') }}</text><text class="avatar-arrow">›</text></button>
			<text class="field-label">{{ tr('昵称', 'Nickname') }}</text>
			<input v-model="nickname" :type="miniProgram ? 'nickname' : 'text'" class="nickname-input" :maxlength="32" :disabled="busy" :placeholder="tr('填写昵称，也可留空', 'Nickname (optional)')" @blur="nicknameBlur" />
			<button class="edit-primary" :disabled="busy || !canEdit" :loading="busy" @click="save">{{ busy ? tr('保存中…', 'Saving…') : tr('保存资料', 'Save profile') }}</button>
			<button class="edit-secondary" :disabled="busy" @click="cancel">{{ tr('取消', 'Cancel') }}</button>
		</view>
		<view v-else class="edit-card"><text class="edit-help">{{ tr('请先登录，再编辑头像与昵称。', 'Sign in to edit your avatar and nickname.') }}</text><button class="edit-secondary" @click="leave">{{ tr('返回个人中心', 'Back to Profile') }}</button></view>
		<text v-if="error" class="edit-error" role="alert">{{ error }}</text>
	</view>
</template>

<script>
	import AppMeta from '../../components/AppMeta.vue'
	import { tr, syncPlatformLanguage } from '../../common/i18n.js'
	import { accountState, restoreSession, saveProfile, uploadAvatar, downloadAvatar } from '../../common/api.js'

	let miniProgram = false
	// #ifdef MP-WEIXIN
	miniProgram = true
	// #endif

	export default {
		components: { AppMeta },
		data() { return { miniProgram, nickname: '', avatarPath: '', avatarDraft: '', ownerId: '', ready: false, loading: true, busy: false, error: '', active: false, visible: false, readGeneration: 0, saveGeneration: 0, saved: false, leaving: false } },
		computed: {
			user() { return accountState.user },
			avatarInitial() { return (this.nickname || this.user?.nickname || this.user?.username || tr('我', 'ME')).slice(0, 1).toUpperCase() },
			canEdit() { return !!(this.ready && !this.loading && this.user && this.user.id === this.ownerId) }
		},
		watch: {
			'user.id'(id) { if (this.ownerId && this.ownerId !== id) { this.resetEditor(); if (this.active && this.visible) void this.load() } }
		},
		onShow() { syncPlatformLanguage(); this.active = true; this.visible = true; return this.load() },
		onHide() { this.visible = false; this.readGeneration++ },
		onUnload() { this.active = false; this.visible = false; this.resetEditor() },
		methods: {
			tr,
			resetEditor() { this.readGeneration++; this.saveGeneration++; this.ownerId = ''; this.nickname = ''; this.avatarPath = ''; this.avatarDraft = ''; this.ready = false; this.loading = false; this.busy = false; this.error = ''; this.saved = false; this.leaving = false },
			async load() {
				const run = ++this.readGeneration
				const current = () => this.active && this.visible && this.readGeneration === run
				this.loading = !this.ready
				try {
					await restoreSession()
					if (!current()) return
					if (!this.user) { this.resetEditor(); return }
					if (this.ownerId !== this.user.id) {
						this.ownerId = this.user.id; this.nickname = this.user.nickname || ''; this.avatarDraft = ''; this.avatarPath = ''; this.ready = true; this.error = ''
					}
					this.loading = false
					if (this.saved) { this.leave(); return }
					const id = this.ownerId
					if (this.user.hasAvatar && !this.avatarDraft && !this.avatarPath) {
						try { const path = await downloadAvatar(); if (current() && this.user?.id === id && this.ownerId === id) this.avatarPath = path } catch { /* An unavailable private avatar never blocks editing the nickname. */ }
					}
				} catch { if (current()) this.error = tr('暂时无法读取资料，请返回后重试。', 'Unable to load your profile. Go back and retry.') }
				finally { if (current()) this.loading = false }
			},
			chooseAvatar(event) { if (this.canEdit && !this.busy && typeof event?.detail?.avatarUrl === 'string' && event.detail.avatarUrl) { this.avatarDraft = event.detail.avatarUrl; this.error = '' } },
			chooseImage() {
				if (!this.canEdit || this.busy) return
				const id = this.ownerId, run = this.saveGeneration
				const current = () => this.active && this.canEdit && !this.busy && this.ownerId === id && this.saveGeneration === run
				const options = { count: 1, sizeType: ['compressed'], sourceType: ['album'],
					success: result => { if (current() && typeof result.tempFilePaths?.[0] === 'string' && result.tempFilePaths[0]) { this.avatarDraft = result.tempFilePaths[0]; this.error = '' } },
					fail: error => { if (current() && error?.code !== -2 && !/cancel|取消/i.test(error?.errMsg || error?.message || '')) this.error = tr('未能选择图片，请重试。', 'Unable to choose the image. Please retry.') }
				}
				// #ifdef APP-PLUS
				// The verified Android host includes File, not the optional Gallery module.
				// Its system file picker grants access only to the selected item.
				if (plus.os.name === 'Android') {
					if (typeof plus.io.chooseFile !== 'function') { options.fail({}); return }
					try {
						plus.io.chooseFile({ multiple: false }, result => {
							if (!current()) return
							const path = result.files?.[0]
							if (typeof path !== 'string' || !path) { options.fail({}); return }
							uni.getImageInfo({ src: path,
								success: image => {
									if (!current()) return
									uni.compressImage({ src: image.path || path, quality: 80, compressedWidth: 512, compressedHeight: 512,
										success: value => options.success({ tempFilePaths: [value.tempFilePath] }), fail: options.fail })
								}, fail: options.fail })
						}, options.fail)
					} catch { options.fail({}) }
					return
				}
				// #endif
				uni.chooseImage(options)
			},
			nicknameBlur(event) { if (this.canEdit && !this.busy && typeof event?.detail?.value === 'string') this.nickname = event.detail.value },
			async save() {
				if (!this.active || !this.canEdit || this.busy || this.saved) return
				const id = this.ownerId, run = ++this.saveGeneration, nickname = this.nickname.trim(), avatar = this.avatarDraft
				const current = () => this.active && this.user?.id === id && this.ownerId === id && this.saveGeneration === run
				this.busy = true; this.error = ''
				try {
					await saveProfile(nickname)
					if (!current()) return
					if (avatar) { await uploadAvatar(avatar); if (!current()) return; this.avatarPath = avatar }
					this.avatarDraft = ''; this.saved = true
					if (this.visible) this.leave()
				} catch (error) {
					if (current()) this.error = error.status === 413 ? tr('头像不能超过 1 MB，请选择较小的图片。', 'Choose an avatar under 1 MB.') : tr('资料未全部保存，请检查昵称或头像后重试。', 'Your profile was not fully saved. Check your nickname or avatar and retry.')
				} finally { if (current()) this.busy = false }
			},
			cancel() { if (!this.busy) this.leave() },
			leave() { if (this.leaving) return; this.leaving = true; uni.navigateBack({ delta: 1, fail: () => uni.switchTab({ url: '/pages/profile/profile', fail: () => { this.leaving = false } }) }) }
		}
	}
</script>

<style scoped>
	.profile-edit-page { max-width: 640px; min-height: calc(100vh - var(--window-top)); margin: 0 auto; padding: 12px 16px 24px; box-sizing: border-box; background: #f7f8f3; color: #203b31; }
	.edit-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
	.edit-caption { font-size: 14px; font-weight: 600; color: #68786d; }
	.edit-card { padding: 20px 16px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }
	.edit-help { display: block; font-size: 13px; line-height: 1.65; color: #68786d; }
	.avatar-picker { display: flex; align-items: center; gap: 14px; width: 100%; box-sizing: border-box; margin: 16px 0 20px; padding: 12px 0; background: transparent; color: #204f3e; font-size: 15px; line-height: 1.5; text-align: left; }
	.avatar-preview, .avatar-placeholder { width: 72px; height: 72px; border-radius: 50%; flex-shrink: 0; }
	.avatar-placeholder { display: flex; align-items: center; justify-content: center; background: #edf2e7; color: #204f3e; font-size: 28px; }
	.avatar-arrow { margin-left: auto; font-size: 22px; }
	.field-label { display: block; margin-bottom: 8px; font-size: 15px; font-weight: 600; }
	.nickname-input { height: 46px; padding: 0 14px; border-radius: 16px; background: #f1f4ec; font-size: 15px; }
	.edit-primary, .edit-secondary { width: 100%; box-sizing: border-box; min-height: 44px; margin: 20px 0 0; padding: 0 12px; border-radius: 16px; font-size: 15px; line-height: 46px; }
	.edit-primary { background: #204f3e; color: #fff; }
	.edit-secondary { margin-top: 8px; background: transparent; color: #68786d; }
	.edit-error { display: block; margin-top: 12px; font-size: 13px; line-height: 1.6; color: #a83b35; overflow-wrap: anywhere; }
	button::after { border: 0; }
</style>
