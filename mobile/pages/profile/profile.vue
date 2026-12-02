<template>
	<view class="profile-page wellness-page">
		<view v-if="gardenNotice.visible && !user" class="garden-entry-notice" :class="{ 'garden-entry-notice-fading': gardenNotice.fading }" role="status" aria-live="polite">{{ gardenNotice.message }}</view>
		<view class="profile-meta"><view><text class="wellness-kicker">{{ tr('顺和知养', 'SHUNHE WELLNESS') }}</text><text class="wellness-heading">{{ tr('我的生活', 'My space') }}</text></view><AppMeta compact /></view>
		<view v-if="restoring && !user" class="profile-card"><text class="detail-copy">{{ tr('正在恢复登录状态…', 'Restoring your session…') }}</text></view>
		<template v-else>
			<view class="profile-card account-card">
				<image v-if="user && avatarPath" class="account-avatar heritage-body" :src="avatarPath" mode="aspectFill" />
				<view v-else class="account-avatar heritage-body"><text v-if="user">{{ displayName.slice(0, 1).toUpperCase() }}</text><AppIcon v-else type="person" :size="27" /></view>
				<view class="account-copy heritage-body"><view class="account-name-row"><text class="account-name heritage-title">{{ user ? displayName : tr('欢迎来到顺和知养', 'Welcome to Wellness') }}</text><text v-if="symbol" class="account-gender" :class="gender" :aria-label="gender === 'male' ? tr('男', 'Male') : tr('女', 'Female')">{{ symbol }}</text></view><text class="detail-copy">{{ user ? tr('已登录 · 记录仅本人账号可见', 'Signed in · Your history stays private') : tr('登录后咨询专家，查看自己的记录', 'Sign in for expert guidance and your history') }}</text></view>
			</view>
			<button class="garden-feature" :aria-label="tr('进入我的本草药园', 'Enter my herb garden')" @click="openGarden"><view class="garden-feature-copy"><text class="garden-feature-title">{{ tr('进入我的本草药园', 'My herb garden') }}</text><text class="garden-feature-description">{{ tr('种一味本草，收一份自在。', 'Plant, craft and make it your own.') }}</text></view><view class="garden-feature-link" aria-hidden="true"><AppIcon type="forward" :size="18" /></view><image class="garden-feature-art" src="/static/heritage-sprig.png" mode="aspectFit" aria-hidden="true" /></button>
			<view class="wellness-section-heading"><text class="wellness-section-title">{{ tr('账号与服务', 'Account & services') }}</text></view>
			<view v-if="!user" class="profile-card account-form">
				<template v-if="miniProgram && !linkingExisting">
					<text class="section-title">{{ tr('微信登录', 'WeChat sign-in') }}</text>
					<text class="detail-copy entry-copy">{{ tr('一键登录，无需注册。', 'One tap. No registration needed.') }}</text>
					<button class="account-primary" :disabled="busy" :loading="busy" @click="wechatEntry">{{ tr('微信授权登录', 'Sign in with WeChat') }}</button>
					<button class="text-button" :disabled="busy" @click="linkingExisting = true; error = ''">{{ tr('已有账号？关联保留记录', 'Keep records from an existing account') }}</button>
				</template>
				<template v-else>
				<text class="section-title">{{ miniProgram ? tr('关联已有账号', 'Link an existing account') : registering ? tr('创建账号', 'Create an account') : tr('账号登录', 'Sign in') }}</text>
				<text v-if="miniProgram" class="detail-copy entry-copy">{{ tr('验证原账号后关联微信，保留原有记录。之后可直接通过微信进入。', 'Verify your existing account and link WeChat to keep its history. Future visits can use WeChat directly.') }}</text>
				<text class="field-label">{{ tr('用户名', 'Username') }}</text>
				<input v-model="username" class="account-input" :placeholder="tr('2–64 位字母、数字、下划线或短横线', '2–64 letters, numbers, underscore or hyphen')" :maxlength="64" :disabled="busy" />
				<text class="field-label">{{ tr('密码', 'Password') }}</text>
				<input v-model="password" class="account-input" :placeholder="tr('输入密码', 'Enter your password')" password :maxlength="1024" :disabled="busy" />
				<template v-if="!miniProgram && registering"><text class="field-label">{{ tr('确认密码', 'Confirm password') }}</text><input v-model="confirmPassword" class="account-input" :placeholder="tr('再次输入密码', 'Repeat your password')" password :maxlength="1024" :disabled="busy" /></template>
				<button class="account-primary" :disabled="busy || !username.trim() || !password || (registering && !confirmPassword)" @click="submit">{{ busy ? tr('处理中…', 'Please wait…') : miniProgram ? tr('验证并关联微信', 'Verify and link WeChat') : registering ? tr('注册并登录', 'Register and sign in') : tr('登录', 'Sign in') }}</button>
				<button v-if="!miniProgram" class="text-button" :disabled="busy" @click="switchMode">{{ registering ? tr('已有账号？去登录', 'Already have an account? Sign in') : tr('创建新账号', 'Create an account') }}</button>
				<button v-else class="text-button" :disabled="busy" @click="cancelLink">{{ tr('返回微信快捷进入', 'Back to WeChat entry') }}</button>
				<text class="detail-copy">{{ miniProgram ? tr('关联后保留原账号和记录。', 'Linking keeps your account and records.') : tr('默认保存最近 20 个对话，仅本人账号可见。', 'The latest 20 chats are saved privately to your account.') }}</text>
				</template>
				<text v-if="error" class="account-error" role="alert">{{ error }}</text>
			</view>
			<template v-else>
				<view class="profile-menu">

					<view class="profile-menu-item">
						<button class="menu-row" :disabled="busy || openingEditor" @click="editProfile()"><text class="menu-label">{{ tr('头像与昵称', 'Avatar & nickname') }}</text><text class="menu-action">{{ tr('编辑 ›', 'Edit ›') }}</text></button>
						<button v-if="miniProgram && user && !user.wechatLinked" class="text-button profile-secondary-action" :disabled="busy" @click="enableWeChat">{{ tr('启用微信快捷进入', 'Enable WeChat entry') }}</button>
					</view>
					<view v-if="miniProgram && user && user.wechatLinked" class="profile-menu-item phone-card">
						<view class="phone-row">
							<view class="menu-copy"><text class="menu-label">{{ tr('手机号', 'Phone number') }}</text><text class="menu-detail">{{ user && user.phoneMasked ? user.phoneMasked : tr('用于账号联系，可选。', 'Optional contact information for your account.') }}</text></view>
							<button v-if="user && user.phoneMasked" class="phone-action" :disabled="busy" @click="unbindPhone">{{ tr('解绑手机号', 'Unlink phone number') }}</button>
							<button v-else class="phone-action" open-type="getPhoneNumber" :disabled="busy" :loading="busy" @tap="preparePhone" @getphonenumber="authorizePhone">{{ tr('授权绑定手机号', 'Authorize phone number') }}</button>
						</view>
						<text v-if="phoneNotice" class="account-error phone-notice" role="alert">{{ phoneNotice }}</text>
					</view>
					<view class="profile-menu-item">
						<button class="menu-row menu-row-detail" @click="openBirth"><view class="menu-heading"><text class="menu-label">{{ tr('性别与出生信息', 'Gender & birth information') }}</text><text class="menu-action">{{ tr('设置 ›', 'Set up ›') }}</text></view><text class="menu-detail">{{ tr('选择后自动保存，公历、农历均可填写。', 'Selections save automatically. Gregorian or lunar dates.') }}</text></button>
					</view>
					<view class="profile-menu-item">
						<button class="menu-row menu-row-detail" @click="openYunqi"><view class="menu-heading"><text class="menu-label">{{ tr('五运六气', 'Five Movements & Six Qi') }}</text><text class="menu-action">{{ tr('查看 ›', 'View ›') }}</text></view><text class="menu-detail">{{ tr('根据已保存的生日自动展示传统运气背景。', 'Traditional Yunqi context from your saved birth date.') }}</text></button>
					</view>
					<view class="profile-menu-item">
						<button class="menu-row menu-row-detail" @click="openHealthMemory"><view class="menu-heading"><text class="menu-label">{{ tr('我的健康画像', 'My health profile') }}</text><text class="menu-action">{{ tr('查看与补充 ›', 'View & update ›') }}</text></view><text class="menu-detail">{{ tr('聊天中自动更新，随时可更正或删除。', 'Updated automatically from chat. Edit or delete anytime.') }}</text></button>
					</view>
					<view class="profile-menu-item">
						<button class="menu-row menu-row-detail learning-history-entry" @click="openLearningHistory"><view class="menu-heading"><text class="menu-label">{{ tr('我的学习记录', 'My learning history') }}</text><text class="menu-action">{{ learningHistoryCount ? tr('查看 ›', 'View ›') : tr('暂无记录 ›', 'No history ›') }}</text></view><text class="menu-detail">{{ learningHistoryCount ? learningHistoryCount + tr(' 个视频 · 接着上次学习', ' videos · Pick up where you left off') : tr('还没有学习记录，去学习一集吧。', 'No lessons watched yet. Choose a video to begin.') }}</text></button>
					</view>
					<view class="profile-menu-item"><button class="menu-row menu-row-detail" @click="openSupport"><view class="menu-heading"><text class="menu-label">{{ tr('联系客服', 'Customer support') }}<text v-if="supportCount" class="support-badge">{{ supportCount > 99 ? '99+' : supportCount }}</text></text><text class="menu-action">{{ tr('留言 ›', 'Chat ›') }}</text></view><text class="menu-detail">{{ customerSupport.phoneNumber ? tr('客服电话：', 'Phone: ') + customerSupport.phoneNumber : tr('有问题，可以在这里联系我们。', 'Send us a message here.') }}</text></button></view>
				</view>
				<text v-if="error" class="account-error" role="alert">{{ error }}</text>
			</template>
		</template>
		<view v-if="!user && !restoring" class="profile-menu"><button class="menu-row menu-row-detail" @click="openSupport"><view class="menu-heading"><text class="menu-label">{{ tr('联系客服', 'Customer support') }}</text><text class="menu-action">{{ tr('查看 ›', 'View ›') }}</text></view><text class="menu-detail">{{ customerSupport.phoneNumber ? tr('客服电话：', 'Phone: ') + customerSupport.phoneNumber : tr('查看客服电话，登录后可留言。', 'View support information. Sign in to chat.') }}</text></button></view>
		<button v-if="user" class="signout-button" :disabled="busy" @click="logout">{{ tr('退出登录', 'Sign out') }}</button>
		<!-- #ifdef APP-PLUS -->
		<view class="profile-app-update"><AppUpdate /></view>
		<!-- #endif -->
	</view>
</template>

<script>
	import AppMeta from '../../components/AppMeta.vue'
	import AppIcon from '../../components/AppIcon.vue'
	// #ifdef APP-PLUS
	import AppUpdate from '../../components/AppUpdate.vue'
	// #endif
	import { tr, localeState, syncPlatformLanguage } from '../../common/i18n.js'
	import { accountState, birthState, birthInformation, restoreSession, signIn, signInWithWeChat, linkWeChat, signOut, downloadAvatar, bindWeChatPhone, removePhone } from '../../common/api.js'
	import { openOwnGarden, gardenAccessNotice } from '../../common/garden-access.js'
	import { genderSymbol } from '../../common/birth-context.js'
	import { supportInfo, supportUnread as fetchSupportUnread } from '../../common/support.js'
	import { accountSessionKey } from '../../common/api.js'
	import bundledCatalog from '../../common/learning-catalog.json'
	import { readVideoProgress, videoWatchHistory } from '../../common/learning-videos.js'

	let miniProgram = false
	// #ifdef MP-WEIXIN
	miniProgram = true
	// #endif

	export default {
		components: {
			AppMeta,
			AppIcon,
			// #ifdef APP-PLUS
			AppUpdate,
			// #endif
		},
		data() { return { miniProgram, linkingExisting: false, openingEditor: false, avatarPath: '', phoneAuthorizationAccountId: '', phoneNotice: '', username: '', password: '', confirmPassword: '', registering: false, busy: false, error: '', customerSupport: { phoneNumber: '' }, supportCount: 0, supportVisible: false, supportEpoch: 0, learningHistoryCount: 0 } },
		computed: {
			gardenNotice() { return gardenAccessNotice },

			user() { return accountState.user },
			gender() { return this.user?.saveConsultations && birthState.owner === this.user.id ? birthState.gender : 'unspecified' },
			symbol() { return genderSymbol(this.gender) },
			displayName() { return this.user ? this.user.nickname || (this.user.wechatLinked && this.user.username === '微信用户' ? tr('微信用户', 'WeChat user') : this.user.username) : '' },
			restoring() { return accountState.restoring },
			locale() { return localeState.current }
		},
		watch: { 'user.id'() { this.password = ''; this.confirmPassword = ''; this.error = ''; this.avatarPath = ''; this.openingEditor = false; this.phoneAuthorizationAccountId = ''; this.phoneNotice = ''; this.supportCount = 0; if (this.supportVisible) this.loadSupport() } },
		async onShow() {
			syncPlatformLanguage()
			this.refreshLearningHistory()
			this.openingEditor = false
			this.error = ''
			this.supportVisible = true
			try { await restoreSession(); this.promptProfile(); await Promise.all([this.loadAvatar(), this.loadBirthGender(), this.loadSupport()]) } catch (error) { if (error.status !== 401) this.error = error.message }
		},
		onHide() { this.supportVisible = false; this.supportEpoch++ },
		onUnload() { this.supportVisible = false; this.supportEpoch++ },
		methods: {
			tr,
			refreshLearningHistory() { this.learningHistoryCount = videoWatchHistory(bundledCatalog, readVideoProgress(bundledCatalog)).length },
			openLearningHistory() { if (this.user) uni.navigateTo({ url: '/pages/learning/history' }) },
			openGarden() { return openOwnGarden() },
			openSupport() { uni.navigateTo({ url: '/pages/support/support' }) },
			async loadSupport() {
				const stamp = ++this.supportEpoch, owner = accountSessionKey()
				await Promise.all([
					supportInfo().then(info => { if (stamp === this.supportEpoch && this.supportVisible) this.customerSupport = info }).catch(() => {}),
					owner ? fetchSupportUnread().then(count => { if (stamp === this.supportEpoch && this.supportVisible && owner === accountSessionKey()) this.supportCount = count }).catch(() => {}) : Promise.resolve()
				])
			},
			openBirth() { if (this.user) uni.navigateTo({ url: '/pages/birth/birth' }) },
			openYunqi() { if (this.user) uni.navigateTo({ url: '/pages/yunqi/yunqi' }) },
			async loadBirthGender() { if (this.user?.saveConsultations) { try { await birthInformation() } catch { /* Optional information never blocks account actions. */ } } },
			openHealthMemory() { if (this.user) uni.navigateTo({ url: '/pages/health/health' }) },
			preparePhone() { this.phoneNotice = ''; this.phoneAuthorizationAccountId = !this.busy && this.user && this.user.wechatLinked ? this.user.id : '' },
			phoneError(error) {
				if (error.status === 401) return tr('登录已过期，请重新登录。', 'Your session expired. Please sign in again.')
				if (error.status === 403) return tr('当前小程序暂未开通手机号授权。', 'Phone authorization is not enabled for this Mini Program.')
				if (error.status === 400) return tr('授权已过期，请重试。', 'Authorization expired. Please try again.')
				if (error.status === 429) return tr('操作过于频繁，请稍后重试。', 'Too many attempts. Please try again later.')
				return tr('手机号暂未绑定，请稍后重试。', 'Phone number was not linked. Please try again later.')
			},
			async authorizePhone(event) {
				const id = this.phoneAuthorizationAccountId
				this.phoneAuthorizationAccountId = ''
				if (this.busy || !id || !this.user || this.user.id !== id || !this.user.wechatLinked) return
				this.error = ''
				this.phoneNotice = ''
				const detail = event && event.detail
				if (!detail || detail.errMsg !== 'getPhoneNumber:ok' || typeof detail.code !== 'string' || !detail.code) {
					const message = detail && typeof detail.errMsg === 'string' ? detail.errMsg : ''
					if (/cancel|deny/i.test(message)) return
					this.phoneNotice = /no permission/i.test(message) ? tr('当前小程序暂无手机号授权权限。', 'Phone authorization is unavailable for this Mini Program.')
						: /privacy|隐私/i.test(message) ? tr('手机号隐私授权未完成，请重试。', 'Phone privacy authorization did not complete. Please retry.')
						: tr('微信未完成手机号授权，请重试。', 'WeChat phone authorization did not complete. Please retry.')
					return
				}
				this.busy = true
				try { await bindWeChatPhone(detail.code) }
				catch (error) { if (error.status === 401) this.error = this.phoneError(error); else if (this.user && this.user.id === id) this.phoneNotice = this.phoneError(error) }
				finally { this.busy = false }
			},
			async unbindPhone() {
				if (this.busy || !this.user || !this.user.phoneMasked) return
				const id = this.user.id
				this.busy = true; this.error = ''; this.phoneNotice = ''
				try {
					const result = await new Promise(resolve => uni.showModal({
						title: tr('解绑手机号', 'Unlink phone number'), content: tr('解绑后仍可通过微信登录。', 'You can still sign in with WeChat.'),
						confirmText: tr('解绑', 'Unlink'), cancelText: tr('取消', 'Cancel'), success: resolve, fail: () => resolve({ confirm: false })
					}))
					if (result.confirm && this.user && this.user.id === id) await removePhone()
				} catch (error) { if (error.status === 401) this.error = this.phoneError(error); else if (this.user && this.user.id === id) this.phoneNotice = this.phoneError(error) }
				finally { this.busy = false }
			},
			cancelLink() { this.linkingExisting = false; this.username = ''; this.password = ''; this.error = '' },
			wechatError(error) {
				if (error.status === 401) return tr('原账号的用户名或密码有误，请重新输入。', 'The existing username or password is incorrect. Please try again.')
				if (error.status === 503) return tr('微信登录暂不可用，请稍后重试。', 'WeChat sign-in is temporarily unavailable. Please try again later.')
				if (error.status === 409) return tr('微信或账号关联发生冲突，未合并账号。请使用原账号进入。', 'Account linking conflicted; no accounts were merged. Please use your existing account.')
				if (error.status === 429) return tr('操作过于频繁，请稍后重试。', 'Too many attempts. Please try again later.')
				return tr('未完成微信登录或关联，请重试。', 'WeChat sign-in or linking did not complete. Please try again.')
			},
			async wechatEntry() {
				if (this.busy) return
				this.busy = true; this.error = ''
				try {
					await signInWithWeChat()
					this.promptProfile()
					await Promise.all([this.loadAvatar(), this.loadBirthGender()])
				} catch (error) { this.error = this.wechatError(error) }
				finally { this.busy = false }
			},
			promptProfile() {
				if (!this.miniProgram || !this.user) return
				const key = `wellness_profile_prompted_${this.user.id}`
				if (!uni.getStorageSync(key) && !this.user.nickname && !this.user.hasAvatar) this.editProfile(key)
			},
			async enableWeChat() {
				if (this.busy) return
				this.busy = true; this.error = ''
				try { await linkWeChat() } catch (error) { this.error = this.wechatError(error) }
				finally { this.busy = false }
			},
			async loadAvatar() {
				const id = this.user && this.user.id
				if (!id || !this.user.hasAvatar) { this.avatarPath = ''; return }
				try { const path = await downloadAvatar(); if (this.user && this.user.id === id) this.avatarPath = path } catch { /* Keep the default avatar when a private download is unavailable. */ }
			},
			editProfile(promptKey = '') {
				if (this.busy || this.openingEditor || !this.user) return
				const id = this.user.id
				this.openingEditor = true; this.error = ''
				uni.navigateTo({
					url: '/pages/profile/edit',
					success: () => { if (typeof promptKey === 'string' && promptKey && this.user?.id === id) uni.setStorageSync(promptKey, true) },
					fail: () => { if (this.user?.id === id) { this.openingEditor = false; this.error = tr('暂时无法打开资料编辑，请重试。', 'Unable to open the profile editor. Please retry.') } }
				})
			},
			switchMode() { this.registering = !this.registering; this.error = ''; this.password = ''; this.confirmPassword = '' },
			async submit() {
				if (this.busy) return
				this.error = ''
				if (!/^[A-Za-z0-9_-]{2,64}$/.test(this.username.trim())) { this.error = tr('用户名须为 2–64 位字母、数字、下划线或短横线。', 'Use 2–64 letters, numbers, underscores or hyphens.'); return }
				if (this.registering && this.password !== this.confirmPassword) { this.error = tr('两次输入的密码不一致。', 'The passwords do not match.'); return }
				this.busy = true
				try { await signIn(this.username.trim(), this.password, !this.miniProgram && this.registering); this.password = ''; this.confirmPassword = ''; this.registering = false; if (this.miniProgram) await linkWeChat(); await Promise.all([this.loadAvatar(), this.loadBirthGender()]) }
				catch (error) { this.error = this.miniProgram ? this.wechatError(error) : error.message }
				finally { this.busy = false }
			},
			async logout() {
				if (this.busy) return
				this.busy = true
				this.error = ''
				try { await signOut(); this.username = ''; this.password = ''; this.confirmPassword = ''; this.registering = false }
				catch (error) { this.error = error.message }
				finally { this.busy = false }
			},
		}
	}
</script>

<style scoped>
	.profile-page { max-width: 880px; min-height: calc(100vh - var(--window-top) - var(--window-bottom)); margin: 0 auto; padding: 12px 16px 24px; box-sizing: border-box; color: #203b31; background: #f7f8f3; }
	.profile-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
	.profile-meta .section-caption { margin: 0; }
	.profile-card { padding: 16px; margin-bottom: 12px; background: #fff; border: 1px solid #e1e7de; border-radius: 14px; }
	.account-card { display: flex; align-items: center; gap: 12px; background: #edf2e7; }
	.account-avatar { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; border-radius: 50%; background: #204f3e; color: #fff; font-size: 21px; }
	.account-copy { flex: 1; min-width: 0; }
	.account-name-row { display: flex; align-items: baseline; gap: 8px; }
	.account-name-row .account-name { min-width: 0; }
	.account-gender { flex-shrink: 0; font-family: sans-serif; font-size: 24px; font-weight: 700; line-height: 1.4; }
	.account-gender.male { color: #1674bc; }.account-gender.female { color: #c7354e; }
	.account-name { display: block; font-size: 21px; font-weight: 600; margin-bottom: 5px; overflow-wrap: anywhere; }
	.detail-copy { display: block; font-size: 13px; line-height: 1.65; color: #68786d; }
	.section-caption { display: block; margin: 12px 2px 8px; font-size: 13px; font-weight: 600; color: #68786d; }
	.profile-menu { margin-bottom: 12px; overflow: hidden; background: #fff; border: 1px solid #e1e7de; border-radius: 14px; }
	.profile-menu-item + .profile-menu-item { border-top: 1px solid #e1e7de; }
	.menu-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; min-height: 48px; box-sizing: border-box; margin: 0; padding: 12px 16px; text-align: left; background: transparent; line-height: 1.5; border-radius: 0; }
	.menu-row-detail { display: block; padding: 10px 16px; }
	.menu-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.menu-heading .menu-label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	.menu-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	.menu-label { display: block; font-size: 16px; font-weight: 550; color: #203b31; }
	.menu-detail { display: block; font-size: 13px; font-weight: 400; color: #738076; margin-top: 3px; line-height: 1.5; }
	.menu-action { max-width: 42%; font-size: 14px; font-weight: 400; color: #204f3e; flex-shrink: 0; }
	.support-badge { display: inline-block; background: #204f3e; color: #fff; font-size: 11px; line-height: 18px; min-width: 18px; padding: 0 4px; margin-left: 7px; border-radius: 10px; text-align: center; vertical-align: middle; box-sizing: border-box; }
	.phone-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 16px; }
	.phone-action { flex-shrink: 0; max-width: 45%; min-height: 44px; display: flex; align-items: center; justify-content: flex-end; box-sizing: border-box; margin: 0; padding: 0; background: transparent; color: #204f3e; font-size: 14px; line-height: 1.5; text-align: right; border-radius: 0; }
	.profile-menu .profile-secondary-action { box-sizing: border-box; margin: 0; padding: 0 16px 12px; line-height: 1.5; text-align: left; }
	.signout-button { width: 100%; margin: 0; padding: 0 16px; line-height: 44px; background: #fff; color: #68786d; font-size: 14px; border: 1px solid #e1e7de; border-radius: 12px; }
	.profile-app-update { padding-top: 20px; }
	.section-title { display: block; font-size: 18px; font-weight: 600; }
	.field-label { display: block; font-size: 14px; margin: 20px 0 8px; }
	.account-input { height: 46px; padding: 0 14px; border-radius: 12px; background: #f1f4ec; font-size: 14px; }
	.account-primary { width: 100%; margin: 20px 0 0; padding: 0 12px; line-height: 46px; border-radius: 12px; font-size: 15px; background: #204f3e; color: #fff; }
	.text-button { width: 100%; margin: 10px 0; padding: 0 10px; font-size: 14px; color: #204f3e; background: transparent; }
	.account-error { display: block; margin: 16px 0; color: #a83b35; font-size: 13px; word-break: break-word; }
	.phone-notice { margin: 0; padding: 0 16px 12px; line-height: 1.5; }
	.entry-copy { margin-top: 12px; }
	@media screen and (min-width: 768px) {
		.profile-page { padding-top: 16px; }
		.signout-button { max-width: 400px; margin: 4px auto 0; }
	}
	button::after { border: 0; }
</style>

<style scoped>

/* 3.0: a calm personal space with a botanical garden feature. */
.profile-page { max-width:760px; min-height:calc(100vh - var(--window-top,0px) - var(--window-bottom,0px)); padding:22px 20px 30px; background:#f7f8f3; color:#203b31; box-sizing:border-box; }
.profile-meta { align-items:center; margin-bottom:24px; gap:14px; }
.profile-meta .wellness-kicker { margin-bottom:6px; color:#738076; }
.profile-card { padding:20px; border:1px solid #e1e7de; border-radius:24px; margin-bottom:18px; }
.account-card { background:transparent; padding:0 2px 20px; border:0; gap:14px; }
.account-avatar { width:58px; height:58px; background:#e6eddd; color:#204f3e; font-size:24px; }
.account-name { font-family:inherit; font-size:20px; line-height:1.35; letter-spacing:0; margin-bottom:5px; }
.account-copy .detail-copy { font-size:12px; line-height:1.6; }
.garden-feature { position:relative; display:flex; align-items:center; gap:12px; width:100%; margin:0; padding:18px 20px; box-sizing:border-box; border-radius:20px; background:#dce8df; text-align:left; line-height:1.5; overflow:hidden; color:#203b31; }
.garden-feature-copy { position:relative; z-index:1; min-width:0; flex:1; }
.garden-feature-title { display:block; margin:0; font-size:18px; font-weight:700; line-height:1.4; letter-spacing:0; }
.garden-feature-description { display:block; margin-top:5px; font-size:11px; color:#4e653e; line-height:1.6; }
.garden-feature-link { position:relative; z-index:1; display:flex; align-items:center; justify-content:center; flex-shrink:0; width:44px; height:44px; color:#fff; background:#204f3e; border-radius:50%; }
.garden-feature-art { position:absolute; width:76px; height:96px; right:60px; top:0; opacity:.14; transform:rotate(-13deg); }
.profile-menu { border-radius:22px; border-color:#e1e7de; margin-bottom:18px; }
.menu-row { min-height:60px; padding:17px 18px; }
.menu-row-detail { padding:16px 18px; }
.menu-label { font-size:15px; font-weight:600; }
.menu-detail { margin-top:5px; color:#788177; font-size:12px; line-height:1.65; }
.menu-action { color:#55734d; font-size:12px; }
.section-title { font-size:20px; font-weight:700; }
.field-label { font-size:13px; color:#536a5b; margin-top:20px; }
.account-input { height:48px; background:#f1f4ec; border-radius:14px; border:1px solid #e7ece2; font-size:14px; }
.account-primary { min-height:48px; line-height:48px; font-size:15px; font-weight:650; border-radius:16px; background:#204f3e; }
.account-primary[disabled] { background:#e7ebdf; color:#8c9684; opacity:1; }
.account-form > .detail-copy { margin-top:14px; font-size:11px; }
.signout-button { color:#a64d40; border-color:#ecdcd5; background:#fff8f4; border-radius:16px; min-height:46px; }
@media(max-width:350px) { .profile-page { padding:18px 16px 26px; }.wellness-heading{font-size:26px;}.account-name{font-size:18px;}.garden-feature{padding:16px;gap:10px;}.garden-feature-title{font-size:17px;} }

.account-card { padding-bottom:8px; margin-bottom:12px; }
.garden-feature { padding:14px 20px; }
.garden-feature-description { margin-top:4px; }
.garden-feature + .wellness-section-heading { margin-top:16px; }
@media(max-width:350px) { .garden-feature { padding:13px 16px; } }
</style>

<style scoped>
.garden-entry-notice { position:fixed; left:50%; top:46%; transform:translate(-50%,-50%); z-index:99; max-width:calc(100vw - 64px); width:max-content; padding:13px 20px; box-sizing:border-box; border-radius:14px; background:rgba(32,59,49,.94); color:#fff; font-size:13px; line-height:1.6; text-align:center; pointer-events:none; opacity:1; transition:opacity 400ms ease; box-shadow:0 6px 24px #203b3120; }
.garden-entry-notice-fading { opacity:0; }
</style>
