<template>
	<view class="support-page wellness-page">
		<view class="support-heading"><view><text class="support-title">{{ supportName }}</text><text class="support-caption">{{ tr('给我们留言，回复后可在这里查看。', 'Leave a message and return here for our reply.') }}</text></view><button v-if="info.phoneNumber" class="phone-button" @click="dial"><text>{{ tr('客服电话', 'Call support') }}</text><text>{{ info.phoneNumber }}</text></button></view>
		<view v-if="!user" class="support-empty"><text>{{ tr('登录后即可与客服对话。', 'Sign in to chat with customer support.') }}</text><button class="primary" @click="login">{{ tr('去登录', 'Sign in') }}</button></view>
		<template v-else>
			<scroll-view class="message-list" scroll-y :scroll-into-view="scrollTarget" :scroll-with-animation="true" @scrolltoupper="following = false" @scrolltolower="following = true">
				<button v-if="chat.hasOlder" class="history-button" :disabled="chat.loading" @click="older">{{ tr('查看更早的消息', 'Load earlier messages') }}</button>
				<text v-if="!chat.messages.length" class="empty-copy">{{ chat.loading ? tr('正在读取会话…', 'Loading conversation…') : tr('你好，有什么可以帮你？', 'Hello, how can we help?') }}</text>
				<view v-for="message in chat.messages" :id="'message-' + message.sequence" :key="message.id" :data-sequence="message.sequence" class="message" :class="message.sender === 'user' ? 'mine' : 'theirs'"><text class="message-label">{{ message.sender === 'user' ? tr('我', 'Me') : supportName }} · {{ messageTime(message.createdAt) }}</text><text class="message-bubble" selectable>{{ message.text }}</text><text v-if="message.sender === 'user' && message.readAt !== undefined" class="message-read-state" :class="{ unread: message.readAt === null }">{{ readLabel(message) }}</text></view>
				<view id="support-end" class="scroll-end" />
			</scroll-view>
			<view class="composer">
				<text v-if="notice || chat.error || infoError" class="support-notice" role="status">{{ notice || (chat.error ? tr('会话暂未同步。发送失败时，点击发送可重试同一条消息。', 'Could not sync. If sending failed, tap Send to retry the same message.') : infoError) }}</text>
				<text v-if="infoState === 'ready' && info.enabled === false" class="support-notice">{{ tr('人工客服暂未开通，可稍后再试或拨打客服电话。', 'Chat is not available yet. Please return later or call support.') }}</text>
				<view class="composer-row"><textarea v-model="chat.draft" class="message-input" :maxlength="2000" :disabled="chat.sending || info.enabled !== true" :auto-height="true" :cursor-spacing="20" :placeholder="tr('输入你想咨询的问题…', 'Type your message…')" /><button class="send-button" :disabled="chat.sending || !chat.draft.trim() || info.enabled !== true" :loading="chat.sending" @click="send">{{ tr('发送', 'Send') }}</button></view>
				<text class="composer-hint">{{ chat.sent ? tr('消息已发送', 'Message sent') : tr('人工服务，回复可能需要等待。', 'A person will reply. Please allow some time.') }}</text>
			</view>
		</template>
	</view>
</template>

<script>
	import { tr, syncPlatformLanguage } from '../../common/i18n.js'
	import { accountState, accountSessionKey, restoreSession, request, createTurnId } from '../../common/api.js'
	import { supportInfo, callSupport } from '../../common/support.js'
	import { supportViewState, createSupportConversation } from '../../common/support-conversation.js'

	export default {
		data() { return { chat: supportViewState(), info: { name: '', phoneNumber: '', enabled: null }, infoState: 'loading', infoError: '', notice: '', scrollTarget: '', showEpoch: 0, following: true } },
		computed: {
			user() { return accountState.user },
			supportName() {
				const name = String(this.info.name || '').trim()
				return name && name !== '人工客服' && name !== 'Customer support' ? name : tr('人工客服-小顺', 'Customer support - Xiaoshun')
			}
		},
		watch: { 'user.id'() { this.conversation?.reset() } },
		onLoad() {
			this.conversation = createSupportConversation({ state: this.chat, owner: accountSessionKey, request, newId: createTurnId, canRead: () => this.following, changed: event => { if (event) this.observeMessages(); if (event?.initial || event?.type === 'sent') this.following = true; if (event && !event.older && this.following) this.scrollToEnd() } })
		},
		async onShow() {
			syncPlatformLanguage(); const stamp = ++this.showEpoch; this.infoState = 'loading'; this.infoError = ''; this.notice = ''
			const publicInfo = supportInfo().then(info => { if (stamp === this.showEpoch) { this.info = info; this.infoState = 'ready' } }).catch(() => { if (stamp === this.showEpoch) { this.infoState = 'error'; this.infoError = tr('客服信息暂未读取，请稍后重试。', 'Could not load support information. Please try later.') } })
			try { await restoreSession() } catch { /* A signed-out user can still call support. */ }
			if (stamp !== this.showEpoch) return
			await Promise.all([publicInfo, this.conversation.show()])
		},
		onHide() { this.showEpoch++; this.stopObserving(); this.conversation?.hide() },
		onUnload() { this.showEpoch++; this.stopObserving(); this.conversation?.reset() },
		methods: {
			tr,
			readLabel(message) { return message.sender === 'user' ? (message.readAt === null ? tr('客服未读','Not read by support') : tr('客服已读','Read by support')) : (message.readAt === null ? tr('未读','Unread') : tr('已读','Read')) },
			stopObserving() { this.readObserver?.disconnect(); this.readObserver = null; clearTimeout(this.readTimer); this.visibleReads = new Set() },
			observeMessages() {
				const stamp = this.showEpoch
				this.$nextTick(() => {
					if (stamp !== this.showEpoch || !this.user) return
					this.readObserver?.disconnect()
					if (typeof uni.createIntersectionObserver !== 'function') return
					this.readObserver = uni.createIntersectionObserver(this,{observeAll:true,thresholds:[0,0.01]})
					this.readObserver.relativeTo('.message-list').observe('.message', entry => {
						if (stamp !== this.showEpoch || entry.intersectionRatio <= 0) return
						const sequence = Number(entry.dataset?.sequence || String(entry.id || '').replace('message-',''))
						if (!Number.isSafeInteger(sequence) || sequence < 1) return
						if (!this.visibleReads) this.visibleReads = new Set()
						this.visibleReads.add(sequence); clearTimeout(this.readTimer)
						this.readTimer = setTimeout(() => { if (stamp === this.showEpoch) { const ids = [...this.visibleReads]; this.visibleReads.clear(); this.conversation.markVisible(ids) } },50)
					})
				})
			},
			login() { uni.switchTab({ url: '/pages/profile/profile' }) },
			messageTime(value) { const d = new Date(value * 1000); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` },
			scrollToEnd() { if (!this.loadingOlder) { this.scrollTarget = ''; this.$nextTick(() => { this.scrollTarget = 'support-end' }) } },
			async older() { const anchor = this.chat.messages[0]?.sequence; this.loadingOlder = true; this.following = false; try { await this.conversation.load(true); if (anchor) { this.scrollTarget = ''; this.$nextTick(() => { this.scrollTarget = 'message-' + anchor }) } } finally { this.loadingOlder = false } },
			async send() { if (this.info.enabled) await this.conversation.send() },
			async dial() { try { await callSupport(this.info.phoneNumber) } catch { this.notice = tr('暂时无法打开拨号，可复制号码手动拨打。', 'Could not open the dialer. You can dial the number manually.') } }
		}
	}
</script>

<style scoped>
	.support-page{height:calc(100vh - var(--window-top) - var(--window-bottom));max-width:880px;margin:0 auto;background:#f7f8f3;color:#203b31;display:flex;flex-direction:column;box-sizing:border-box}.support-heading{padding:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #e1e7de;background:#fff}.support-heading>view{flex:1;min-width:0}.support-title{display:block;font-size:18px;font-weight:600}.support-caption{display:block;color:#738076;font-size:12px;line-height:1.6;margin-top:4px}.phone-button{display:flex;flex-direction:column;justify-content:center;min-height:44px;padding:6px 10px;margin:0;border-radius:8px;background:#edf7fb;color:#204f3e;line-height:1.5;font-size:12px;max-width:48%;word-break:break-all}.message-list{flex:1;min-height:0;height:0;box-sizing:border-box;padding:0 16px}.message{display:flex;flex-direction:column;align-items:flex-start;margin:18px 0}.message.mine{align-items:flex-end}.message-label{font-size:10px;color:#7d8978;line-height:1.5;margin-bottom:6px}.message-bubble{max-width:86%;border:1px solid #e1e7de;border-radius:12px;padding:10px 14px;background:#fff;white-space:pre-wrap;word-break:break-word;font-size:15px;line-height:1.65;box-sizing:border-box}.mine .message-bubble{background:#e5f4f8;border-color:#cce6ef}.message-read-state{font-size:10px;color:#7d8978;margin-top:5px;line-height:1.5}.message-read-state.unread{color:#204f3e}.empty-copy{display:block;text-align:center;white-space:pre-line;color:#7d8978;font-size:14px;line-height:1.9;padding:48px 16px}.history-button{font-size:12px;color:#204f3e;background:transparent;line-height:44px;margin:0}.scroll-end{height:1px}.composer{padding:12px 16px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #e1e7de;background:#fff}.composer-row{display:flex;align-items:flex-end;gap:10px}.message-input{flex:1;min-width:0;max-height:120px;min-height:44px;padding:10px 12px;box-sizing:border-box;background:#f1f4ec;border-radius:10px;font-size:15px;line-height:24px}.send-button{margin:0;padding:0 15px;line-height:44px;font-size:14px;flex-shrink:0;background:#204f3e;color:#fff;border-radius:10px}.send-button[disabled]{background:#a9c7d1;color:#fff}.composer-hint{display:block;font-size:10px;color:#7d8978;margin-top:7px;line-height:1.5}.support-notice{display:block;font-size:12px;line-height:1.6;color:#9f5145;padding-bottom:8px}.support-empty{margin:48px 20px;text-align:center;color:#738076;line-height:1.8;font-size:14px}.primary{background:#204f3e;color:#fff;border-radius:10px;font-size:14px;line-height:44px;margin-top:20px;max-width:200px}button::after{border:0}
	@media(prefers-color-scheme:dark){.support-page{background:#17262d;color:#e1e7de}.support-heading,.composer{background:#20343c;border-color:#344b55}.phone-button{background:#294956;color:#8cd0e1}.message-bubble{background:#243a43;border-color:#344b55}.mine .message-bubble{background:#284b58;border-color:#3b6370}.message-input{background:#172b34;color:#e1e7de}.composer-hint,.support-caption,.empty-copy,.message-label{color:#a0b1b9}}
</style>
