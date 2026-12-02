<template>
	<view class="page-shell consultation-page wellness-page" :class="{ 'locale-en': locale === 'en-US', 'has-history': historyOpen }" @keydown.esc="historyOpen = false; expertPickerOpen = false; attachmentPanelOpen = false">
		<view class="consultation-header">
			<view class="expert-bar">
				<view class="selected-expert"><view class="status-dot" :class="{ 'status-waiting': !backendConnected }" :aria-label="backendConnected ? tr('后台已连接', 'Connected') : tr('等待连接', 'Waiting for connection')"></view><text class="selected-label">{{ tr('已选中', 'Selected') }}</text><view class="selected-choice"><text>「</text><text class="selected-name">{{ expertName(selectedExpert.id) }}</text><view class="selected-mark" aria-hidden="true">{{ selectedExpert.mark }}</view><text>」</text></view></view>
				<button class="expert-picker-toggle" :aria-expanded="expertPickerOpen" :disabled="isReplying || messageBusy" @click="expertPickerOpen = !expertPickerOpen; historyOpen = false">{{ tr('选择专家', 'Experts') }} {{ expertPickerOpen ? '⌃' : '⌄' }}</button>
			</view>
			<view class="utility-bar">
			<view class="chat-toolbar">
				<button class="toolbar-button history-toggle" :aria-expanded="historyOpen" @click="historyOpen = !historyOpen; expertPickerOpen = false">{{ historyOpen ? tr('查看历史←', 'history←') : tr('查看历史→', 'history→') }}</button>
				<button class="toolbar-button" :disabled="isReplying || messageBusy" @click="newConversation">{{ tr('新对话', 'New+') }}</button>
			</view>
			<view class="utility-actions"><AppMeta compact dense class="consultation-meta" /></view>
			</view>
			<view v-if="expertPickerOpen" class="expert-picker-panel">
				<button v-for="expert in experts" :key="expert.id" class="expert-option" :class="{ 'expert-option-active': expert.id === selectedExpertId }" :disabled="isReplying || messageBusy" @click="selectExpert(expert.id)"><view class="expert-option-mark">{{ expert.mark }}</view><text class="expert-option-name">{{ expert.name }}</text><text v-if="expert.id === selectedExpertId" class="expert-check">✓</text></button>
			</view>
		</view>
		<view v-if="expertPickerOpen" class="expert-picker-backdrop" @click="expertPickerOpen = false"></view>
		<view class="chat-stage" :class="{ 'history-expanded': historyOpen }">
			<view class="history-slot" :aria-hidden="!historyOpen"><ConversationHistory ref="history" :visible="historyOpen" :disabled="isReplying || messageBusy" :active-id="conversationId" @close="historyOpen = false" @select="openSavedConversation" @deleted="historyDeleted" /></view>
			<view v-if="historyOpen" class="history-backdrop" @click="historyOpen = false"></view>
		<view class="page-content">
			<view v-if="expertTrainingNotice" class="expert-training-notice" role="status"><text>{{ expertTrainingNotice }}</text></view>
			<view v-if="translationBusy || translationError" class="translation-bar">
				<text>{{ translationError ? tr('内容加载失败，请重试', 'Could not load content. Please retry.') : tr('加载中…', 'Loading…') }}</text>
				<button v-if="translationError" @click="refreshTranslation(true)">{{ tr('重试', 'Retry') }}</button>
			</view>
			<!-- Immediate positioning avoids stale animated offsets during a quick rejection and retry. -->
			<view class="conversation-frame"><scroll-view class="conversation" scroll-y :scroll-into-view="scrollTarget">
			<view v-if="!user" class="service-panel">
				<text>{{ tr('登录后可连接专家后台并同步咨询记录', 'Sign in to connect to expert guidance and your history') }}</text>
				<!-- #ifdef MP-WEIXIN -->
				<button class="service-button" @click="openProfile">{{ tr('微信快捷进入', 'Continue with WeChat') }}</button>
				<!-- #endif -->
				<!-- #ifndef MP-WEIXIN -->
				<button class="service-button" @click="openProfile">{{ tr('登录 / 注册', 'Sign in / Register') }}</button>
				<!-- #endif -->
			</view>
			<view v-else-if="user && !user.saveConsultations" class="service-panel">
				<text>{{ tr('问题由后台及配置的AI服务处理。开始前需同意保存记录到账号，仅本人账号可查看，保留最近20个对话，可删除。', 'Questions are processed by the server and its configured AI services. Before starting, consent to saving history that only your account can view. The latest 20 conversations are kept and can be deleted.') }}</text>
				<button class="service-button" :disabled="consentBusy" @click="grantConsent">{{ tr('同意保存并开始', 'Consent and start') }}</button>
			</view>
			<text v-if="error" class="service-error">{{ error }}</text>
			<button v-if="error && conversationId" class="toolbar-button" @click="refreshConversation">{{ tr('查询任务状态', 'Check task status') }}</button>
			<view v-if="!hasConversation" class="welcome-panel heritage-panel">
				<image class="heritage-art" src="/static/heritage-sprig.png" mode="aspectFit" aria-hidden="true" />
				<text class="welcome-kicker">{{ tr('顺和知养 · 陪伴每一天', 'SHUNHE WELLNESS · HERE FOR YOU') }}</text>
				<view class="heritage-heading"><text class="welcome-title heritage-title">{{ selectedExpert.welcomeTitle }}</text></view>
				<text class="welcome-text heritage-body">{{ selectedExpert.welcomeText }}</text>
			</view>

			<text v-if="!hasConversation" class="suggestion-title">{{ copy.suggestionTitle }}</text>
			<view v-if="!hasConversation" class="suggestion-list">
				<button
					v-for="question in suggestedQuestions"
					:key="question"
					class="suggestion-button"
					:disabled="isReplying || messageBusy"
					@click="sendSuggested(question)"
				>
					<text class="suggestion-copy">{{ question }}</text>
					<text class="suggestion-arrow">›</text>
				</button>
			</view>

			<view v-if="hasConversation">
				<view
					v-for="message in messages"
					:id="`message-${message.id}`"
					:key="message.id"
					class="message-row"
					:class="`message-row-${message.role}`"
				>
					<view v-if="message.role === 'expert'" class="expert-avatar expert-avatar-small">{{ selectedExpert.mark }}</view>
					<view class="message-bubble" :class="`message-bubble-${message.role}`" :tabindex="message.welcome || message.local ? -1 : 0" :aria-label="message.welcome || message.local ? '' : tr('长按引用、复制或删除消息', 'Hold to quote, copy or delete message')" @longpress.stop="holdMessage(message)" @touchend="finishMessageHold" @contextmenu.prevent.stop="openMessageActions(message)" @keydown.enter.prevent="openMessageActions(message)">
						<view v-if="message.quote && quoteText(message.quote)" class="message-quote"><text>{{ quoteLabel(message.quote) }}</text><text class="quote-excerpt">{{ quoteText(message.quote) }}</text></view>
						<view v-if="message.images && message.images.length" class="message-images">
							<view v-for="(image, imageIndex) in message.images || []" :key="image.id" class="message-image-tile" @click.stop="previewMessageImage(message, image)">
								<image v-if="imageSource(image)" class="message-image" :src="imageSource(image)" mode="aspectFill" :aria-label="tr('查看图片', 'View image') + ' ' + (imageIndex + 1)" />
								<text v-else class="image-loading-label">{{ imageErrors[image.id] ? tr('加载失败·点击重试', 'Retry image') : tr('加载图片…', 'Loading…') }}</text>
							</view>
						</view>
						<text class="message-copy">{{ messageContent(message) }}</text>
						<text v-if="message.stopped" class="stopped-label">{{ tr('已停止回答', 'Answer stopped') }}</text>
					</view>
				</view>
				<view v-if="isReplying" id="reply-progress" class="message-row message-row-expert">
					<view class="expert-avatar expert-avatar-small">{{ selectedExpert.mark }}</view>
					<view class="message-bubble message-bubble-expert typing-bubble">
						<text class="progress-title">{{ progressText }}</text>
						<text v-if="progressHint" class="progress-hint">{{ progressHint }}</text>
						<text v-if="pendingSafetyNotice" class="service-error">{{ pendingSafetyNotice }}</text>
					</view>
				</view>
			</view>
			</scroll-view></view>
		</view>

		</view>

		<view class="composer-area" :class="{ 'composer-history-open': historyOpen }">
			<view class="composer-content">
			<view v-if="quotedMessage" class="composer-quote"><view class="quote-copy"><text>{{ quoteLabel(quotedMessage) }}</text><text class="quote-excerpt">{{ quoteText(quotedMessage) }}</text></view><button class="quote-dismiss" :aria-label="tr('取消引用', 'Remove quote')" @click="quotedMessage = null">×</button></view>
			<view class="composer-card" :class="{ 'composer-card-images': pendingImages.length }">
			<view v-if="pendingImages.length" class="composer-attachments">
				<view class="attachment-strip">
					<view v-for="(image, imageIndex) in pendingImages" :key="image.key" class="attachment-tile"><image class="attachment-preview" :src="image.path" mode="aspectFill" :aria-label="tr('预览图片', 'Preview image') + ' ' + (imageIndex + 1)" @click="previewDraftImage(image)" /><button class="attachment-remove" :aria-label="tr('移除图片', 'Remove image') + ' ' + (imageIndex + 1)" :disabled="isReplying" @click="removeDraftImage(image.key)"><text aria-hidden="true">×</text></button></view>
					<button v-if="pendingImages.length < 3" class="attachment-add-tile" :disabled="!canAttach" :aria-label="tr('继续添加图片', 'Add another image')" @click="chooseImages('album')"><text aria-hidden="true">＋</text></button>
				</view>
			</view>
			<view class="composer-row">
				<textarea
					v-model="messageText"
					class="message-input"
					:aria-label="tr('描述您的问题和相关情况', 'Describe your question and relevant details')"
					:placeholder="pendingImages.length ? tr('输入问题或直接发送', 'Ask a question or send images') : copy.placeholder"
					placeholder-class="message-placeholder"
					:maxlength="4000"
					:disabled="isReplying || messageBusy"
					:show-confirm-bar="false"
					confirm-type="send"
					@focus="attachmentPanelOpen = false"
					@confirm="sendMessage()"
				/>
				<button v-if="isReplying" class="send-button stop-button" role="button" :disabled="isStopping" :aria-label="tr('停止回答', 'Stop answer')" @click="stopGenerating"><view class="stop-ring" :class="{ 'stop-pending': isStopping }" aria-hidden="true"><view class="stop-square"></view></view></button>
				<button v-else
					class="send-button"
					:class="{ 'send-button-disabled': !canSend, 'send-image-button': pendingImages.length }"
					:disabled="!canSend"
					:aria-label="pendingImages.length ? tr('发送图片', 'Send images') : copy.send"
					@click="sendMessage()"
				>
					<view v-if="pendingImages.length" class="send-arrow" aria-hidden="true"><view class="send-arrow-shaft"></view><view class="send-arrow-wing send-arrow-wing-left"></view><view class="send-arrow-wing send-arrow-wing-right"></view></view><text v-else>{{ copy.send }}</text>
				</button>
				<button v-if="!pendingImages.length" class="attach-button" :disabled="!canAttach" :aria-label="attachmentPanelOpen ? tr('收起图片面板', 'Close image panel') : tr('添加图片', 'Add images')" :aria-expanded="attachmentPanelOpen" @click="toggleAttachmentPanel"><text aria-hidden="true">{{ attachmentPanelOpen ? '×' : '＋' }}</text></button>
			</view>
			</view>
			<view v-if="attachmentPanelOpen" class="attachment-panel" :aria-label="tr('添加图片方式', 'Image sources')">
				<view class="attachment-panel-heading"><text>{{ tr('添加图片', 'Add images') }}</text><text class="attachment-count">{{ pendingImages.length }}/3</text><button class="attachment-panel-close" :aria-label="tr('收起图片面板', 'Close image panel')" @click="attachmentPanelOpen = false">×</button></view>
				<view class="attachment-actions">
					<button class="attachment-action" :disabled="!canAttach" @click="chooseImages('camera')"><view class="attachment-action-icon"><view class="camera-icon" aria-hidden="true"><view class="camera-lens"></view></view></view><text>{{ tr('相机', 'Camera') }}</text></button>
					<button class="attachment-action" :disabled="!canAttach" @click="chooseImages('album')"><view class="attachment-action-icon"><view class="album-icon" aria-hidden="true"><view class="album-sun"></view><view class="album-mountain"></view></view></view><text>{{ tr('相册', 'Photos') }}</text></button>
				</view>
				<text class="attachment-panel-hint">{{ pickingImages ? tr('正在选取图片…', 'Choosing images…') : tr('最多3张，每张不超过8MB', 'Up to 3 images, 8MB each') }}</text>
			</view>
			<text v-if="attachmentError" class="attachment-error" role="alert">{{ attachmentError }}</text>
			<text class="disclaimer">{{ copy.disclaimer }}</text>
			</view>
		</view>
	</view>
</template>

<script>
	import AppMeta from '../../components/AppMeta.vue'
	import ConversationHistory from '../../components/ConversationHistory.vue'
	import { expertName, EXPERT_IDS } from '../../common/experts.js'
	import { tr, localeState, syncPlatformLanguage } from '../../common/i18n.js'
	import { needsDisplayTranslation } from '../../common/display-language.js'
	import { chooseChatImages, discardChatImageTemps, CHAT_IMAGE_LIMIT } from '../../common/chat-images.js'
	import { accountState, request, restoreSession, signInWithWeChat, saveConsent, getConversation, createConversation, startChat, createTurnId, cancelChat, deleteMessage, activeConversationKey, startTranslation, getTranslation, uploadChatImage, downloadChatImage, removeChatImage } from '../../common/api.js'

	let miniProgram = false
	// #ifdef MP-WEIXIN
	miniProgram = true
	// #endif

	export default {
		components: { AppMeta, ConversationHistory },
		data() {
			return {
				miniProgram, startupLoginPrompted: false,
				selectedExpertId: 'integrative',
				messageText: '',
				pendingImages: [], submissionImages: [], submissionDraftText: '', pickingImages: false, attachmentPanelOpen: false, attachmentError: '', imageUploadsAvailable: false, imageGeneration: 0, imageSequence: 0, imageUploadTask: null, uploadImageIndex: 0,
				imageCache: {}, imageLoading: {}, imageErrors: {}, downloadedImagePaths: [],
				isReplying: false,
				isStopping: false, stopRequested: false, accepting: false, pendingTurnId: '',
				sendGeneration: 0, refreshGeneration: 0, submissionMessages: [], submissionQuestion: '', submissionQuoteId: '', localQuestion: null, messageHeld: false,
				quotedMessage: null, messageBusy: false,
				consentBusy: false,
				scrollTarget: '',
				nextMessageId: 1,
				messages: [], historyOpen: false, expertPickerOpen: false, conversationId: '', error: '', backendConnected: false, pendingStage: 'skill', queuePosition: 0, pendingSafetyNotice: '', elapsedSeconds: 0, replyStartedAt: 0, elapsedTimer: null, pollTimer: null, pollingVisible: false, pageGeneration: 0, showGeneration: 0,
				translation: null, translationError: false, translationGeneration: 0, translationTimer: null, translationSource: ''
			}
		},
		computed: {

			user() { return accountState.user },
			hasConversation() { return this.isReplying || this.messages.some(message => !message.welcome) },
			translationBusy() { return !!this.translation && ['queued', 'running'].includes(this.translation.state) },
			needsTranslation() { return this.messages.some(message => !message.welcome && needsDisplayTranslation(message.content, this.locale)) },
			progressText() {
				if (this.stopRequested) return tr('正在停止...', 'Stopping...')
				if (this.pendingStage === 'upload') return tr(`正在上传图片 ${this.uploadImageIndex}/${this.submissionImages.length}…`, `Uploading images ${this.uploadImageIndex}/${this.submissionImages.length}…`)
				if (this.pendingStage === 'queued') {
					const position = this.queuePosition > 0 ? tr(`排队中 · 第 ${this.queuePosition} 位`, `Queued · Position ${this.queuePosition}`) : tr('排队中 · 即将开始', 'Queued · Starting soon')
					return `${position} · ${this.elapsedSeconds}s`
				}
				return `${tr('行业专家AI正在思考分析中...', 'Expert AI is thinking and analyzing...')} ${this.elapsedSeconds}s`
			},
			expertTrainingNotice() {
				return ['healing', 'frontier'].includes(this.selectedExpertId)
					? tr('本专家大模型还未训练，请耐心等待中... ...', "This expert's specialized model has not been trained yet. Please be patient... ...")
					: ''
			},
			progressHint() {
				if (this.stopRequested) return ''
				if (this.pendingStage === 'upload') return tr('上传完成后开始解析，请勿重复发送。', 'Analysis starts after upload. Please do not send again.')
				if (this.pendingStage === 'queued') return tr('问题已进入队列，轮到你后开始分析，无需重复提交。', 'Your question is queued. Analysis will start when a slot is available. No need to resubmit.')
				if (this.elapsedSeconds >= 60) return tr('本次等待较久，请勿重复提交。你也可以随时停止回答。', 'This is taking longer than usual. No need to resubmit; you can stop the answer at any time.')
				if (this.expertTrainingNotice) return tr('当前仅提供一般科普解答，通常需要几十秒。', 'Current replies provide general educational guidance. This usually takes tens of seconds.')
				return tr('需要经过专家思考、分析和整理，请耐心等待30秒左右。', 'The expert needs time to think, analyze, and organize a response. Please allow about 30 seconds.')
			},
			locale() {
				return localeState.current
			},
			copy() {
				const english = this.locale === 'en-US'
				return english ? {
					online: 'Online',
					suggestionTitle: 'Try asking',
					typing: 'Preparing guidance…',
					placeholder: 'Describe your question',
					send: 'Send',
					disclaimer: 'Education and support only; not a substitute for medical care or psychotherapy. Seek urgent help in a crisis.'
				} : {
					online: '在线',
					suggestionTitle: '您可以这样问',
					typing: '正在整理建议…',
					placeholder: '描述问题和相关情况',
					send: '发送',
					disclaimer: '仅供科普与情绪支持，不替代诊疗或心理治疗；紧急情况请立即求助。'
				}
			},
			experts() {
				if (this.locale === 'en-US') {
					return [
						{
							id: 'integrative',
							mark: 'TCM',
							shortName: 'TCM',
							name: 'TCM Expert',
							specialty: 'TCM wellness · Daily routines · Classical learning',
							welcomeTitle: 'Bring TCM wellness into daily life',
							welcomeText: 'Explore TCM wellness through everyday food, sleep, movement and emotions, with Nihaixia-informed classical learning.',
							welcomeMessage: 'What would you like to improve in your daily routine? Tell me about your sleep, meals or concerns, and I will explain relevant TCM wellness ideas and practical next steps.',
							suggestions: [
								'What does eating in moderation mean in everyday life?',
								'I often stay up late. How can I improve my routine?',
								'How can I start learning TCM wellness?'
							]
						},
						{
							id: 'healing',
							mark: '♥',
							shortName: 'Emotional Healing',
							name: 'Emotional Healing Expert',
							specialty: 'Emotional support · Stress relief · Mindful healing',
							welcomeTitle: 'A safe place to talk and be heard',
							welcomeText: 'I offer supportive listening, emotional awareness, and practical stress-regulation exercises without judgment.',
							welcomeMessage: 'You can begin with what has felt hardest recently. I will listen and help you name the feelings, needs, and small next steps.',
							suggestions: [
								'I have been anxious lately. How can I calm down?',
								'I feel emotionally exhausted and do not know why.',
								'How can I sleep when my mind will not stop?'
							]
						},
						{
							id: 'frontier',
							mark: '∞',
							shortName: 'Frontier Medicine',
							name: 'Advanced & Frontier Medicine Expert',
							specialty: 'Precision medicine · Emerging research · Evidence review',
							welcomeTitle: 'Understand new medicine without the hype',
							welcomeText: 'I explain precision medicine, biomarkers, digital health, and emerging therapies while separating clinical evidence from early research.',
							welcomeMessage: 'Tell me which technology, treatment, or research finding you want to understand. I will distinguish established care, early evidence, and experimental approaches.',
							suggestions: [
								'What can genetic testing actually tell me?',
								'How is AI being used in medical diagnosis?',
								'How should I judge a new therapy in the news?'
							]
						}
					]
				}

				return [
					{
						id: 'integrative',
						mark: '医',
						shortName: '中医',
						name: '中医专家',
						specialty: '中医养生 · 饮食起居 · 经典解读',
						welcomeTitle: '把中医养生融入日常生活',
						welcomeText: '参考倪海厦的经典学习思路，从饮食、起居与情志入手，讲清养生道理与日常做法。',
						welcomeMessage: '您最近想改善哪方面的生活状态？可以说说睡眠、饮食或身体感受，我会结合中医养生思路，给出具体、适度的日常建议。',
						suggestions: [
							'饮食有节，具体在三餐中怎么做？',
							'经常熬夜，日常作息该怎么调整？',
							'想学习中医养生，应该从哪里入手？'
						]
					},
					{
						id: 'healing',
						mark: '心',
						shortName: '心灵疗愈',
						name: '心灵疗愈专家',
						specialty: '情绪支持 · 压力调适 · 正念疗愈',
						welcomeTitle: '一个可以安心表达、被认真倾听的空间',
						welcomeText: '通过支持性倾听、情绪觉察与可实践的减压方法，陪您看见感受和需要。',
						welcomeMessage: '您可以从最近最难受的一件事说起。我会陪您辨认情绪、需要和当下可以迈出的小一步。',
						suggestions: [
							'最近总是焦虑，怎样让自己平静下来？',
							'感觉情绪耗尽了，却不知道为什么。',
							'脑子停不下来，怎样才能睡着？'
						]
					},
					{
						id: 'frontier',
						mark: '新',
						shortName: '前沿医学',
						name: '先进与前沿医学专家',
						specialty: '精准医学 · 前沿研究 · 循证解读',
						welcomeTitle: '看懂医学进展，也看清证据边界',
						welcomeText: '解读精准医学、生物标志物、数字医疗和新疗法，区分成熟临床证据与早期研究。',
						welcomeMessage: '请告诉我您想了解的技术、疗法或研究发现，我会区分标准诊疗、早期证据和实验性方向。',
						suggestions: [
							'基因检测目前到底能告诉我什么？',
							'人工智能现在怎样辅助医学诊断？',
							'新闻里的新疗法应该怎样判断可信度？'
						]
					}
				]
			},
			selectedExpert() {
				return this.experts.find(expert => expert.id === this.selectedExpertId) || this.experts[0]
			},
			suggestedQuestions() {
				return this.selectedExpert.suggestions
			},
			canSend() {
				return (this.messageText.trim().length > 0 || this.pendingImages.length > 0) && !this.isReplying && !this.messageBusy && !this.accepting && !this.pickingImages && !!this.user && this.user.saveConsultations && this.backendConnected
			},
			canAttach() {
				return !this.isReplying && !this.messageBusy && !this.accepting && !this.pickingImages && this.pendingImages.length < CHAT_IMAGE_LIMIT
			}
		},
		watch: {
			'user.id'() { this.stopPolling(); this.pageGeneration++; this.sendGeneration++; this.accepting = false; this.messageBusy = false; this.conversationId = ''; this.historyOpen = false; this.expertPickerOpen = false; this.backendConnected = false; this.isReplying = false; this.resetConversation() },
			'user.saveConsultations'(value) { if (!value) { this.stopPolling(); this.sendGeneration++; this.accepting = false; this.isReplying = false; this.resetConversation(); this.conversationId = '' } },
			locale() { this.resetTranslation(); this.refreshTranslation() }
		},
		created() { this.resetConversation() },
		async onShow() {
			syncPlatformLanguage()
			this.pollingVisible = true
			if (this.pickingImages) return
			if (this.isReplying) this.startElapsedTimer()
			this.error = ''
			if (uni.getStorageSync('wellness_open_history')) { this.historyOpen = true; uni.removeStorageSync('wellness_open_history') }
			const operation = ++this.showGeneration
			try {
				try { await restoreSession() } catch (error) { if (error.status !== 401) throw error }
				if (operation !== this.showGeneration) return
				if (!this.user && await this.promptWeChatEntry(operation)) return
				if (operation !== this.showGeneration || !this.user) return
				const accountId = this.user.id
				const bootstrap = await request(`/bootstrap?locale=${this.locale}`)
				if (operation !== this.showGeneration || !this.user || this.user.id !== accountId) return
				this.backendConnected = true
				this.imageUploadsAvailable = bootstrap?.chatImages?.enabled === true
				const selected = uni.getStorageSync('wellness_selected_expert')
				if (this.experts.some(item => item.id === selected) && selected !== this.selectedExpertId) { this.selectedExpertId = selected; this.resetConversation() }
				this.conversationId = uni.getStorageSync(activeConversationKey(this.selectedExpertId)) || ''
				if (this.conversationId) await this.refreshConversation()
				else { this.isReplying = this.accepting; if (!this.accepting && !this.pendingImages.length) this.resetConversation() }
			} catch (error) { if (operation === this.showGeneration) { this.error = error.message; this.backendConnected = false } }
		},
		onHide() { if (!this.pickingImages) this.attachmentPanelOpen = false; this.pollingVisible = false; this.historyOpen = false; this.expertPickerOpen = false; this.showGeneration++; this.pageGeneration++; this.stopPolling(); this.stopElapsedTimer(); this.resetTranslation() },
		onUnload() { this.pollingVisible = false; this.showGeneration++; this.pageGeneration++; if (this.pendingStage === 'upload') { this.sendGeneration++; this.accepting = false; this.isReplying = false }; this.stopPolling(); this.stopElapsedTimer(); this.resetTranslation(); this.clearImageDrafts(); this.clearImageCache() },
		methods: {
			tr, expertName,
			toggleAttachmentPanel() {
				if (!this.canAttach && !this.attachmentPanelOpen) return
				this.attachmentPanelOpen = !this.attachmentPanelOpen
				if (this.attachmentPanelOpen) { this.attachmentError = ''; uni.hideKeyboard() }
			},
			async chooseImages(source = 'album') {
				if (!this.canAttach) return
				const owner = this.user?.id || '', generation = this.imageGeneration
				this.pickingImages = true; this.attachmentError = ''
				try {
					const files = await chooseChatImages(CHAT_IMAGE_LIMIT - this.pendingImages.length, source)
					if (generation !== this.imageGeneration || (this.user?.id || '') !== owner) { discardChatImageTemps(files.filter(file => file.temporary).map(file => file.path)); return }
					this.pendingImages = [...this.pendingImages, ...files.map(file => ({ ...file, key: `image-${++this.imageSequence}`, owner }))]
					if (files.length) this.attachmentPanelOpen = false
				} catch (error) { if (generation === this.imageGeneration && (this.user?.id || '') === owner) this.attachmentError = error.message }
				finally { if (generation === this.imageGeneration) this.pickingImages = false }
			},
			previewDraftImage(image) { uni.previewImage({ current: image.path, urls: this.pendingImages.map(item => item.path) }) },
			removeDraftImage(key) {
				if (this.isReplying) return
				const image = this.pendingImages.find(item => item.key === key)
				if (image?.attachmentId && image.owner === this.user?.id) removeChatImage(image.conversationId, image.attachmentId).catch(() => {})
				if (image?.temporary) discardChatImageTemps([image.path])
				this.pendingImages = this.pendingImages.filter(item => item.key !== key)
				this.attachmentError = ''
			},
			clearImageDrafts() {
				this.imageGeneration++; this.pickingImages = false; this.attachmentPanelOpen = false; this.attachmentError = ''
				if (this.imageUploadTask) this.imageUploadTask.abort()
				this.imageUploadTask = null
				for (const image of this.pendingImages) if (image.attachmentId && image.owner === this.user?.id) removeChatImage(image.conversationId, image.attachmentId).catch(() => {})
				discardChatImageTemps([...this.pendingImages, ...this.submissionImages].filter(image => image.temporary).map(image => image.path))
				this.pendingImages = []; this.submissionImages = []
			},
			clearImageCache() {
				discardChatImageTemps(this.downloadedImagePaths)
				this.downloadedImagePaths = []; this.imageCache = {}; this.imageLoading = {}; this.imageErrors = {}
			},
			imageSource(image) { return image.localPath || this.imageCache[image.id] || '' },
			async loadMessageImages() {
				const id = this.conversationId, owner = this.user?.id, generation = this.imageGeneration
				if (!id || !owner || !this.user.saveConsultations) return
				const visibleIds = new Set([...this.messages.flatMap(message => (message.images || []).map(image => image.id)), ...this.pendingImages.map(image => image.attachmentId), ...this.submissionImages.map(image => image.attachmentId)])
				for (const imageId of Object.keys(this.imageCache)) if (!visibleIds.has(imageId)) {
					const path = this.imageCache[imageId]
					if (this.downloadedImagePaths.includes(path)) { discardChatImageTemps([path]); this.downloadedImagePaths = this.downloadedImagePaths.filter(value => value !== path) }
					delete this.imageCache[imageId]; delete this.imageErrors[imageId]
				}
				for (const message of this.messages) for (const image of message.images || []) {
					if (generation !== this.imageGeneration || id !== this.conversationId || this.user?.id !== owner) return
					if (image.localPath || this.imageCache[image.id] || this.imageLoading[image.id]) continue
					this.imageLoading[image.id] = true
					try {
						const path = await downloadChatImage(id, image.id)
						if (generation !== this.imageGeneration || id !== this.conversationId || this.user?.id !== owner || !this.user.saveConsultations || !this.messages.some(item => item.images?.some(value => value.id === image.id))) { discardChatImageTemps([path]); return }
						this.imageCache[image.id] = path; this.downloadedImagePaths.push(path); delete this.imageErrors[image.id]
					} catch { if (generation === this.imageGeneration) this.imageErrors[image.id] = true }
					finally { if (generation === this.imageGeneration) delete this.imageLoading[image.id] }
				}
			},
			previewMessageImage(message, image) {
				const source = this.imageSource(image)
				if (!source) { this.loadMessageImages(); return }
				uni.previewImage({ current: source, urls: (message.images || []).map(item => this.imageSource(item)).filter(Boolean) })
			},
			async promptWeChatEntry(operation) {
				if (!this.miniProgram || this.startupLoginPrompted || this.user) return false
				this.startupLoginPrompted = true
				const result = await new Promise(resolve => uni.showModal({
					title: tr('登录顺和知养', 'Sign in to Wellness'),
					content: tr('使用微信账号登录，无需注册。', 'Sign in with WeChat. No registration needed.'),
					confirmText: tr('授权登录', 'Sign in'), cancelText: tr('暂不登录', 'Skip'), confirmColor: '#168bb6',
					success: resolve, fail: () => resolve({ confirm: false })
				}))
				if (!result.confirm || operation !== this.showGeneration || this.user) return false
				try { await signInWithWeChat() }
				catch (error) {
					if (operation === this.showGeneration) this.error = error.status === 503 ? tr('微信登录暂不可用，请稍后在“我的”中重试。', 'WeChat sign-in is temporarily unavailable. Retry under Profile later.') : tr('微信登录未完成，可在“我的”中重试。', 'WeChat sign-in did not complete. You can retry under Profile.')
					return false
				}
				if (operation !== this.showGeneration || !this.user) return false
				if (!this.user.nickname && !this.user.hasAvatar && !uni.getStorageSync(`wellness_profile_prompted_${this.user.id}`)) { this.openProfile(); return true }
				return false
			},
			openProfile() { uni.switchTab({ url: '/pages/profile/profile' }) },
			historyDeleted(id) { if (id === this.conversationId) this.newConversation() },
			openSavedConversation(conversation) {
				if (this.isReplying || this.messageBusy || !conversation.settings || !EXPERT_IDS.includes(conversation.settings.expertId)) return
				this.pageGeneration++
				this.clearImageDrafts(); this.clearImageCache()
				this.stopPolling()
				this.selectedExpertId = conversation.settings.expertId
				this.conversationId = conversation.id
				this.error = ''
				this.historyOpen = false
				this.expertPickerOpen = false
				this.resetTranslation()
				this.quotedMessage = null
				this.applyConversation(conversation)
			},
			async grantConsent() {
				if (this.consentBusy || !this.user) return
				const accountId = this.user.id
				this.consentBusy = true
				try {
					const result = await new Promise(resolve => uni.showModal({ title: tr('同意保存咨询', 'Consent to saving'), content: tr('问题由后台及配置的 AI 服务处理。问题和回答保存到账号，仅本人账号可查看，保留最近 20 个对话，可删除；关闭保存将删除全部历史。是否同意？', 'Questions are processed by the server and its configured AI services. Questions and answers are saved to your account and are only visible to that account. The latest 20 conversations are kept and can be deleted. Turning saving off removes all history. Do you consent?'), confirmText: tr('确认', 'Confirm'), cancelText: tr('取消', 'Cancel'), success: resolve, fail: () => resolve({ confirm: false }) }))
					if (result.confirm && this.user && this.user.id === accountId) await saveConsent(true)
				} catch (error) { this.error = error.message }
				finally { this.consentBusy = false }
			},
			newConversation() {
				if (this.isReplying || this.messageBusy || this.accepting) return
				this.historyOpen = false
				this.expertPickerOpen = false
				this.pageGeneration++
				this.stopPolling()
				this.conversationId = ''
				const key = activeConversationKey(this.selectedExpertId)
				if (key) uni.removeStorageSync(key)
				this.error = ''
				this.resetConversation()
			},
			async selectExpert(expertId) {
				if (this.isReplying || this.messageBusy || this.accepting) return
				this.expertPickerOpen = false
				if (expertId === this.selectedExpertId) return
				this.pageGeneration++
				this.selectedExpertId = expertId
				uni.setStorageSync('wellness_selected_expert', expertId)
				this.resetConversation()
				const key = activeConversationKey(expertId)
				this.conversationId = key ? uni.getStorageSync(key) || '' : ''
				if (this.conversationId) await this.refreshConversation()
			},
			resetConversation() {
				this.clearImageDrafts(); this.clearImageCache()
				this.resetTranslation()
				this.stopElapsedTimer()
				this.replyStartedAt = 0
				this.elapsedSeconds = 0
				this.localQuestion = null
				this.submissionMessages = []
				this.submissionQuestion = ''
				this.submissionQuoteId = ''
				this.quotedMessage = null
				this.stopRequested = false
				this.isStopping = false
				this.pendingTurnId = ''
				this.pendingSafetyNotice = ''
				this.queuePosition = 0
				this.nextMessageId = 2
				this.messages = [
					{
						id: 'welcome',
						role: 'expert',
						welcome: true
					}
				]
				this.messageText = ''
				this.scrollTarget = ''
			},
			messageContent(message) {
				if (message.welcome) return this.selectedExpert.welcomeMessage
				if (message.local) return message.content
				if (message.failed) {
					const failure = tr('暂时没能答复，请稍后重试。', "I couldn't answer just now. Please try again shortly.")
					if (!message.safetyNotice) return failure
					// Failed replies skip display translation, so retain the server's safety guidance in either locale.
					const recurrent = /^(反复胸闷|Recurrent chest discomfort)/.test(message.safetyNotice)
					const notice = recurrent
						? tr('反复胸闷、气短需要尽快线下检查。如当下正在发作、加重，或伴冷汗、晕厥、明显呼吸困难，请立即联系急救（中国大陆 120）。养生建议不能代替排查病因。', 'Recurrent chest discomfort or breathlessness needs prompt medical assessment. If it is happening now, worsening, or accompanied by sweating, faintness or severe breathing difficulty, contact local emergency services immediately. Wellness advice cannot rule out disease.')
						: tr('可能存在急症或危机：如正在发生或加重，请立即联系当地急救（中国大陆 120）及可信赖的人，不要等待线上回答。', 'Possible emergency or crisis: if this is happening now or worsening, contact local emergency services and a trusted person immediately. Do not wait for an online answer.')
					return notice + '\n\n' + failure
				}
				let content = message.content || (this.locale === 'en-US' ? message.en : message.zh) || ''
				const translated = this.translation && this.translation.locale === this.locale && this.translation.state === 'complete' && this.translation.messages.find(item => item.id === message.id)
				if (translated) content = translated.content
				else if (needsDisplayTranslation(content, this.locale)) return this.translationError ? tr('内容暂不可用', 'Content unavailable') : tr('加载中…', 'Loading…')
				if (message.role === 'expert' && !message.failed && message.sources && message.sources.length) {
					// Hide validated document markers in display text; retain originals, links and code.
					content = content.replace(/https?:\/\/\S+|`[^`\n]*`|\[(\d+)\](?!\()/g, (token, number) => number && Number(number) >= 1 && Number(number) <= message.sources.length ? '' : token)
				}
				const evidenceStatus = message.processing && message.processing.evidenceStatus
				if (message.role === 'expert' && !message.failed && ['empty', 'not_selected', 'no_hits'].includes(evidenceStatus)) {
					// The server's separate notice paragraph also survives display translation.
					const separator = content.indexOf('\n\n')
					if (separator !== -1) {
						const notice = evidenceStatus === 'empty'
							? tr('本专家大模型还未训练，请耐心等待中... ...', "This expert's specialized model has not been trained yet. Please be patient... ...")
							: tr('以下为一般科普解答，仅供参考。', 'The following is general educational guidance.')
						return notice + content.slice(separator)
					}
				}
				return content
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
				if (!this.pollingVisible || !this.user || !this.user.saveConsultations || !this.conversationId || this.isReplying) return
				const source = JSON.stringify([this.conversationId, this.locale, this.messages.map(item => [item.id, item.content])])
				if (!force && source === this.translationSource) return
				this.resetTranslation()
				this.translationSource = source
				const operation = this.translationGeneration
				const id = this.conversationId, accountId = this.user.id, locale = this.locale
				const current = () => operation === this.translationGeneration && this.pollingVisible && this.user && this.user.id === accountId && this.user.saveConsultations && id === this.conversationId && locale === this.locale
				const deadline = Date.now() + 190000
				this.translation = { locale, state: 'queued', messages: [] }
				const accept = value => {
					if (!current()) return
					if (value.state === 'failed' || Date.now() > deadline) { this.translation = null; this.translationError = true; return }
					if (value.state === 'complete' && (value.messages.length !== this.messages.length || value.messages.some(item => !this.messages.some(message => message.id === item.id)))) throw new Error('Translation source mismatch.')
					this.translation = value
					if (['queued', 'running'].includes(value.state)) this.translationTimer = setTimeout(async () => {
						try { if (current()) accept(await getTranslation(id, value.id, locale)) }
						catch { if (current()) { this.translation = null; this.translationError = true } }
					}, value.pollAfterMs)
				}
				try { accept(await startTranslation(id, locale)) }
				catch { if (current()) { this.translation = null; this.translationError = true } }
			},
			sendSuggested(question) {
				this.sendMessage(question)
			},
			quoteLabel(quote) { return quote.role === 'user' ? tr('引用你的提问', 'Your question') : tr('引用专家回答', 'Expert answer') },
			holdMessage(message) { this.messageHeld = true; this.openMessageActions(message) },
			finishMessageHold(event) {
				// Web synthesizes a click on lift; prevent it from dismissing the new sheet.
				if (this.messageHeld && event && typeof event.preventDefault === 'function') event.preventDefault()
				this.messageHeld = false
			},
			quoteText(quote) {
				const source = this.messages.find(item => item.id === quote.id && !item.welcome)
				if (!source) return ''
				const characters = Array.from(this.messageContent(source).replace(/\s+/g, ' ').trim())
				return characters.slice(0, 32).join('') + (characters.length > 32 ? '…' : '')
			},
			async openMessageActions(message) {
				if (message.welcome || message.local || this.messageBusy || !this.user || !this.conversationId) return
				const operation = this.pageGeneration, id = this.conversationId, accountId = this.user.id
				const current = () => operation === this.pageGeneration && this.user && this.user.id === accountId && this.conversationId === id && this.messages.some(item => item.id === message.id)
				const actions = message.failed ? ['copy', 'delete'] : ['quote', 'copy', 'delete']
				const labels = { quote: tr('引用', 'Quote'), copy: tr('复制', 'Copy'), delete: tr('删除', 'Delete') }
				const selected = await new Promise(resolve => uni.showActionSheet({ itemList: actions.map(action => labels[action]), success: result => resolve(actions[result.tapIndex]), fail: () => resolve(null) }))
				if (!selected || !current()) return
				if (selected === 'quote') { this.quotedMessage = { id: message.id, role: message.role === 'user' ? 'user' : 'assistant' }; return }
				if (selected === 'copy') {
					const source = this.messages.find(item => item.id === message.id)
					return new Promise(resolve => uni.setClipboardData({
						data: this.messageContent(source), showToast: false,
						success: () => { if (current()) uni.showToast({ title: tr('已复制', 'Copied'), icon: 'none' }); resolve() },
						fail: () => { if (current()) uni.showToast({ title: tr('复制失败，请重试。', 'Copy failed. Please retry.'), icon: 'none' }); resolve() }
					}))
				}
				if (this.isReplying || this.accepting) { uni.showToast({ title: tr('请先停止当前回答', 'Stop the current answer first'), icon: 'none' }); return }
				const confirmed = await new Promise(resolve => uni.showModal({ title: tr('删除这条消息？', 'Delete this message?'), content: tr('删除后无法恢复。', 'This cannot be undone.'), confirmText: tr('删除', 'Delete'), cancelText: tr('取消', 'Cancel'), success: result => resolve(result.confirm), fail: () => resolve(false) }))
				if (!confirmed || !current() || this.isReplying || this.accepting) return
				this.messageBusy = true
				this.refreshGeneration++
				this.stopPolling()
				this.resetTranslation()
				try {
					const conversation = await deleteMessage(id, message.id)
					if (current()) { this.error = ''; this.applyConversation(conversation); if (this.$refs.history) this.$refs.history.load() }
				} catch { if (current()) this.error = tr('删除未完成，请重试。', 'Could not delete the message. Please retry.') }
				finally { if (this.user && this.user.id === accountId && this.conversationId === id) this.messageBusy = false }
			},
			async stopGenerating() {
				if (!this.isReplying || this.isStopping || !this.user) return
				this.stopRequested = true
				this.isStopping = true
				this.refreshGeneration++
				this.stopPolling()
				this.resetTranslation()
				if (this.accepting && !this.pendingTurnId) { if (this.imageUploadTask) this.imageUploadTask.abort(); return } // Uploading has not submitted paid work.
				const accountId = this.user.id, id = this.conversationId, generation = this.sendGeneration
				const current = () => this.user && this.user.id === accountId && this.conversationId === id && generation === this.sendGeneration
				try {
					let turn = this.pendingTurnId
					if (!turn) {
						const value = await getConversation(id)
						if (!current()) return
						const submitted = value.messages.find(item => item.role === 'user' && !this.submissionMessages.includes(item.id) && item.content === this.submissionQuestion)
						turn = value.pending?.turnId || (submitted && submitted.id.replace(/-user$/, ''))
					}
					if (!turn) throw new Error('Unconfirmed submission')
					const conversation = await cancelChat(id, turn)
					if (!current()) return
					this.stopRequested = false
					this.error = ''
					if (conversation.messages.some(item => item.id === `${turn}-user`)) {
						if (this.messageText === this.submissionQuestion) this.messageText = ''
						if (this.quotedMessage?.id === this.submissionQuoteId) this.quotedMessage = null
					} else this.restoreSubmissionDraft()
					this.localQuestion = null
					this.accepting = false
					this.isStopping = false
					this.sendGeneration++ // Ignore a late acceptance response from this stopped request.
					this.applyConversation(conversation)
				} catch { if (current()) { this.isReplying = true; this.error = tr('停止尚未确认，请点停止重试。', 'Stop is not confirmed. Tap stop to retry.') } }
				finally { if (current()) this.isStopping = false }
			},
			restoreSubmissionDraft() {
				this.stopElapsedTimer()
				if (!this.messageText) this.messageText = this.submissionImages.length ? this.submissionDraftText : this.submissionQuestion
				if (this.submissionImages.length) this.pendingImages = this.submissionImages.slice()
				this.submissionImages = []
				this.localQuestion = null
				this.messages = this.messages.filter(item => !item.local)
				if (!this.messages.length) this.messages = [{ id: 'welcome', role: 'expert', welcome: true }]
			},
			async sendMessage(presetText = '') {
				const text = (presetText || this.messageText).trim()
				const content = text || (this.pendingImages.length ? tr('请帮我解读图片中的信息。', 'Please help me understand the information in these images.') : '')
				if (!content || this.isReplying || this.messageBusy || this.accepting || this.pickingImages) return
				if (!this.user || !this.user.saveConsultations) { this.openProfile(); return }
				if (this.pendingImages.length && !this.imageUploadsAvailable) { this.attachmentError = tr('图片已选好，图片分析服务暂未就绪，请稍后重试。', 'Images are selected. Image analysis is not ready yet. Please try again later.'); return }
				this.attachmentError = ''; this.attachmentPanelOpen = false
				this.error = ''
				this.isReplying = true
				this.refreshGeneration++
				this.stopPolling()
				this.accepting = true
				this.isStopping = false
				this.stopRequested = false
				this.pendingTurnId = ''
				this.pendingStage = 'answer'
				this.startElapsedTimer(Date.now())
				this.submissionMessages = this.messages.map(item => item.id)
				this.submissionQuestion = content
				this.submissionDraftText = presetText || this.messageText
				this.submissionImages = this.pendingImages.slice(); this.pendingImages = []
				if (this.submissionImages.length) this.pendingStage = 'upload'
				this.pendingSafetyNotice = ''
				const operation = this.pageGeneration
				const accountId = this.user.id, generation = ++this.sendGeneration
				const quoteId = this.quotedMessage && this.quotedMessage.id
				this.submissionQuoteId = quoteId || ''
				const turnId = createTurnId()
				this.localQuestion = { id: `${turnId}-user`, role: 'user', content, local: true, ...(this.submissionImages.length ? { images: this.submissionImages.map(image => ({ id: image.key, localPath: image.path })) } : {}), ...(quoteId ? { quote: { ...this.quotedMessage } } : {}) }
				this.messages = [...this.messages.filter(item => !item.welcome), this.localQuestion]
				this.messageText = ''
				this.scrollTarget = ''
				this.scrollToLatest()
				const current = () => this.user && this.user.saveConsultations && this.user.id === accountId && generation === this.sendGeneration
				let submitted = false
				try {
					if (!this.conversationId) {
						const conversation = await createConversation()
						if (!current()) return
						this.conversationId = conversation.id
						uni.setStorageSync(activeConversationKey(this.selectedExpertId), conversation.id)
					}
					const imageIds = []
					for (let index = 0; index < this.submissionImages.length; index++) {
						if (this.stopRequested) break
						const image = this.submissionImages[index]
						this.uploadImageIndex = index + 1
						if (!image.attachmentId || image.conversationId !== this.conversationId) {
							const uploaded = await uploadChatImage(this.conversationId, image.path, task => { this.imageUploadTask = task })
							if (!current()) return
							image.attachmentId = uploaded.id; image.conversationId = this.conversationId
							this.imageCache[uploaded.id] = image.path
							if (image.temporary && !this.downloadedImagePaths.includes(image.path)) this.downloadedImagePaths.push(image.path)
						}
						imageIds.push(image.attachmentId)
						this.imageUploadTask = null
					}
					if (this.stopRequested) { this.restoreSubmissionDraft(); this.accepting = false; this.isStopping = false; this.stopRequested = false; this.isReplying = false; return }
					this.pendingStage = 'answer'
					submitted = true
					this.pendingTurnId = turnId
					const accepted = await startChat({ conversationId: this.conversationId, turnId: this.pendingTurnId, expertId: this.selectedExpertId, question: content, locale: this.locale, ...(imageIds.length ? { imageIds } : {}), ...(quoteId ? { quotedMessageId: quoteId } : {}) })
					if (!current()) return
					this.accepting = false
					this.pendingTurnId = accepted.turnId
					this.pendingSafetyNotice = accepted.safetyNotice || ''
					this.submissionImages = []
					this.messageText = ''
					if (this.quotedMessage?.id === quoteId) this.quotedMessage = null
					if (this.stopRequested) { this.isStopping = false; await this.stopGenerating(); return }
					if (this.pollingVisible) await this.refreshConversation()
				} catch (error) {
					if (!current()) return
					this.imageUploadTask = null
					this.accepting = false
					this.isStopping = false
					const rejected = error.status >= 400 && error.status < 500 && error.status !== 408
					if (this.stopRequested) {
						if (!submitted || rejected) { this.restoreSubmissionDraft(); this.pendingTurnId = ''; this.stopRequested = false; this.isReplying = false; if (rejected) this.error = tr('问题未提交，请重试。', 'The question was not submitted. Please retry.'); return }
						await this.stopGenerating(); return
					}
					if (!submitted || rejected) { this.restoreSubmissionDraft(); this.pendingTurnId = ''; this.isReplying = false; this.error = error.message; return }
					if (operation !== this.pageGeneration && !this.pollingVisible) return
					this.error = tr('连接中断，请查询任务状态；请勿重复提交。', 'Connection interrupted. Check task status before submitting again.')
					if (this.conversationId) {
						try { await this.refreshConversation({ waitForCompletion: false }); if (!this.localQuestion) this.error = ''; return }
						catch { this.error = tr('连接中断，请查询任务状态；请勿重复提交。', 'Connection interrupted. Check task status before submitting again.') }
					} else { this.isReplying = false; this.stopElapsedTimer() }
				}
			},
			startElapsedTimer(startedAt = this.replyStartedAt || Date.now()) {
				this.replyStartedAt = startedAt
				const update = () => { this.elapsedSeconds = Math.max(0, Math.floor((Date.now() - this.replyStartedAt) / 1000)) }
				update()
				if (this.pollingVisible && !this.elapsedTimer) this.elapsedTimer = setInterval(update, 1000)
			},
			stopElapsedTimer() { if (this.elapsedTimer) clearInterval(this.elapsedTimer); this.elapsedTimer = null },
			stopPolling() { if (this.pollTimer) clearTimeout(this.pollTimer); this.pollTimer = null },
			async refreshConversation({ waitForCompletion = true } = {}) {
				const id = this.conversationId
				const operation = this.pageGeneration
				const refresh = ++this.refreshGeneration, accountId = this.user && this.user.id
				if (this.stopRequested || this.messageBusy) return
				if (!id) { this.isReplying = false; this.stopElapsedTimer(); return }
				try {
					const waitMs = waitForCompletion && this.isReplying && !this.accepting && this.pendingTurnId ? 10000 : 0
					const conversation = await getConversation(id, { waitMs })
					if (operation !== this.pageGeneration || refresh !== this.refreshGeneration || id !== this.conversationId || !this.user || this.user.id !== accountId || this.stopRequested) return
					if (conversation.settings && conversation.settings.expertId !== this.selectedExpertId) throw new Error('Conversation expert mismatch.')
					this.applyConversation(conversation)
				} catch (error) {
					if (operation !== this.pageGeneration || refresh !== this.refreshGeneration || !this.user || this.user.id !== accountId || this.stopRequested) return
					if (error.status === 404) { this.isReplying = false; this.stopElapsedTimer(); this.newConversation(); this.error = tr('该记录已删除或超过保留期限。', 'This conversation was deleted or expired.'); return }
					this.error = error.message
					throw error
				}
			},
			applyConversation(conversation) {
					const continuingTurn = this.isReplying && conversation.pending && conversation.pending.turnId === this.pendingTurnId
					const previous = JSON.stringify(this.messages.map(item => [item.id, item.content]))
					if (this.localQuestion && conversation.messages.some(item => item.id === this.localQuestion.id)) { this.localQuestion = null; this.error = '' }
					if (conversation.messages.some(item => item.id === `${this.pendingTurnId}-user`)) this.submissionImages = []
					this.messages = conversation.messages.length ? conversation.messages.map(message => ({ ...message, role: message.role === 'assistant' ? 'expert' : 'user' })) : [{ id: 'welcome', role: 'expert', welcome: true }]
					if (this.localQuestion) this.messages = [...this.messages.filter(item => !item.welcome), this.localQuestion]
					if (this.quotedMessage && !this.messages.some(item => item.id === this.quotedMessage.id)) this.quotedMessage = null
					if (previous !== JSON.stringify(this.messages.map(item => [item.id, item.content]))) this.resetTranslation()
					this.isReplying = !!conversation.pending || this.accepting || !!this.localQuestion
					this.pendingTurnId = conversation.pending ? conversation.pending.turnId : (this.accepting || this.localQuestion ? this.pendingTurnId : '')
					this.pendingSafetyNotice = conversation.pending ? conversation.pending.safetyNotice || '' : ''
					if (conversation.pending) {
						this.pendingStage = conversation.pending.stage
						this.queuePosition = conversation.pending.queuePosition || 0
						const startedAt = continuingTurn && this.replyStartedAt ? Math.min(this.replyStartedAt, conversation.pending.startedAt) : conversation.pending.startedAt
						this.startElapsedTimer(startedAt)
					} else if (this.isReplying) this.startElapsedTimer()
					else this.stopElapsedTimer()
					this.scrollToLatest()
					this.stopPolling()
					if ((conversation.pending || (this.localQuestion && this.pendingTurnId)) && this.pollingVisible) {
						const delay = conversation.pending?.pollAfterMs || (this.pendingStage === 'queued' ? 5000 : 1500)
						this.pollTimer = setTimeout(() => this.refreshConversation().catch(error => { this.error = error.message }), delay + Math.floor(Math.random() * delay * 0.2))
					}
					this.refreshTranslation()
					this.loadMessageImages()
			},
			scrollToLatest() {
				this.$nextTick(() => {
					const latestMessage = this.messages[this.messages.length - 1]
					this.scrollTarget = this.isReplying ? 'reply-progress' : latestMessage ? `message-${latestMessage.id}` : ''
				})
			}
		}
	}
</script>

<style scoped>
	page {
		background: #ffffff;
		color: #203b31;
	}

	button::after {
		border: 0;
	}

	.page-shell {
		height: calc(100vh - var(--window-top, 0px) - var(--window-bottom, 0px));
		--consultation-header-height: 102px;
		min-height: 0;
		overflow: hidden;
		background: #ffffff;
		display: flex;
		flex-direction: column;
	}

	.page-content {
		width: 100%;
		max-width: 760px;
		margin: 0 auto;
		padding: 0 16px;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		flex: 1;
	}
	.expert-training-notice { flex-shrink: 0; margin: 8px 0 4px; padding: 10px 12px; border-radius: 9px; background: #fff7e7; color: #80561b; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }


	.status-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: #19b779;
	}






	.expert-option {
		width: 100%;
		min-width: 0;
		height: auto;
		min-height: 44px;
		margin: 0;
		padding: 10px 12px;
		border: 1px solid #e1e7de;
		border-radius: 9px;
		background: #ffffff;
		display: flex;
		align-items: center;
		gap: 6px;
		line-height: 1.2;
	}

	.expert-option-active {
		border-color: #204f3e;
		background: #edf2e7;
	}

	.expert-option-mark {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: #dce8df;
		color: #204f3e;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 9px;
		font-weight: 700;
		flex-shrink: 0;
	}

	.expert-option-name {
		font-size: 12px;
		font-weight: 600;
		color: #294762;
		white-space: normal;
		text-align: left;
	}

	.expert-avatar {
		border-radius: 50%;
		background: #204f3e;
		color: #ffffff;
		display: flex;
		align-items: center;
		justify-content: center;
		font-weight: 600;
		flex-shrink: 0;
	}


	.expert-avatar-small {
		width: 26px;
		height: 26px;
		font-size: 11px;
		margin-top: 3px;
	}




	.welcome-panel {
		margin-top: 12px;
		padding: 14px;
		background: #eff3e8;
		border-radius: 12px;
	}

	/* Keep welcome and suggestion text at the owner's preferred reply size. */
	.welcome-title,
	.welcome-text,
	.suggestion-title,
	.suggestion-button,
	.suggestion-copy,
	.message-bubble,
	.message-copy {
		font-size: 13.5px;
		line-height: 1.55;
	}

	.welcome-text {
		display: block;
		margin-top: 5px;
		color: #536a5b;
	}

	.welcome-title,
	.suggestion-title {
		font-weight: 600;
		color: #203b31;
	}

	.suggestion-title {
		margin-top: 16px;
	}

	.suggestion-list {
		display: flex;
		flex-direction: column;
		gap: 7px;
		margin-top: 7px;
	}

	.suggestion-button {
		width: 100%;
		min-height: 39px;
		height: auto;
		margin: 0;
		padding: 8px 12px;
		border: 1px solid #e1e7de;
		border-radius: 9px;
		background: #ffffff;
		color: #294762;
		font-weight: 400;
		display: flex;
		align-items: center;
		justify-content: space-between;
		text-align: left;
	}

	.suggestion-copy {
		min-width: 0;
		flex: 1;
	}

	.suggestion-arrow {
		flex-shrink: 0;
		font-size: 21px;
		line-height: 1;
		color: #7d91a5;
	}

	.conversation-frame {
		flex: 1;
		height: 0;
		min-height: 0;
		overflow: hidden;
	}

	.conversation {
		display: block;
		height: 100%;
		padding: 6px 0 4px;
		box-sizing: border-box;
	}

	.message-row {
		display: flex;
		gap: 7px;
		margin-bottom: 10px;
	}

	.message-row-user {
		justify-content: flex-end;
	}

	.message-bubble {
		max-width: 78%;
		padding: 10px 12px;
		border-radius: 12px;
		box-sizing: border-box;
	}

	.message-bubble-expert {
		background: #edf2e7;
		color: #294762;
		border-top-left-radius: 4px;
	}

	.message-bubble-user {
		background: #204f3e;
		color: #ffffff;
		border-bottom-right-radius: 4px;
	}

	.typing-bubble {
		color: #738076;
	}
	.progress-title { display: block; color: #294762; }
	.progress-hint { display: block; margin-top: 6px; font-size: 12px; line-height: 1.6; color: #68786d; }

	.composer-area {
		flex-shrink: 0;
		z-index: 10;
		width: 100%;
		padding: 12px 16px 10px;
		background: #ffffff;
		border-top: 0.5px solid #e4e9df;
		box-sizing: border-box;
	}

	.composer-card { max-width: 704px; margin: 0 auto; padding: 7px; border: 1px solid #e3e9ed; border-radius: 20px; background: #fff; box-shadow: 0 3px 12px rgba(23, 50, 77, 0.08); box-sizing: border-box; }
	.composer-row {
		max-width: 704px;
		margin: 0 auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.composer-content { max-width: 1040px; margin: 0 auto; }

	.message-input {
		min-width: 0;
		height: 44px;
		padding: 10px 12px;
		background: transparent;
		border-radius: 9px;
		box-sizing: border-box;
		font-size: 14px;
		line-height: 24px;
		color: #203b31;
		flex: 1;
	}

	.message-placeholder {
		color: #93a2b4;
	}

	.send-button {
		width: 63px;
		height: 44px;
		margin: 0;
		padding: 0;
		border-radius: 9px;
		background: #204f3e;
		color: #ffffff;
		font-size: 14px;
		font-weight: 600;
		line-height: 44px;
	}

	.send-button-disabled {
		background: #b7c9d4;
		color: #eef4f7;
	}
	.attach-button { width: 40px; height: 44px; flex: 0 0 40px; padding: 0; margin: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 12px; color: #204f3e; background: #f2f8fa; font-size: 28px; font-weight: 400; line-height: 1; }
	.attach-button[disabled] { color: #a1b4bd; background: #f6f8f9; }
	.composer-attachments { padding: 5px 5px 8px; margin-bottom: 3px; border-bottom: 1px solid #edf0f2; }
	.attachment-strip { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
	.attachment-tile { width: 64px; height: 64px; position: relative; flex: 0 0 64px; }
	.attachment-preview { width: 64px; height: 64px; border: 1px solid #dce7ed; border-radius: 10px; box-sizing: border-box; }
	.attachment-remove { position: absolute; top: -7px; right: -7px; width: 28px; height: 28px; margin: 0; padding: 0; border: 3px solid #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; line-height: 1; font-size: 20px; color: #fff; background: #667782; }
	.attachment-add-tile { width: 64px; height: 64px; flex: 0 0 64px; margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; color: #73818a; background: #f3f5f6; border-radius: 10px; font-size: 30px; line-height: 1; }
	.attachment-count { color: #7d909c; font-size: 12px; }
	.attachment-error { display: block; max-width: 704px; margin: 7px auto 0; line-height: 1.5; color: #aa4d4d; font-size: 12px; }
	.send-image-button { width: 44px; min-width: 44px; flex: 0 0 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #1677ff; }
	.send-image-button.send-button-disabled { background: #c1d2e0; }
	.send-arrow { position: relative; width: 24px; height: 24px; }
	.send-arrow-shaft { position: absolute; top: 2.5px; left: 50%; width: 3px; height: 19px; transform: translateX(-50%); background: #fff; border-radius: 2px; }
	.send-arrow-wing { position: absolute; top: 2.5px; left: 50%; width: 13px; height: 3px; background: #fff; border-radius: 2px; transform-origin: 1.5px 1.5px; }
	.send-arrow-wing-left { transform: translateX(-1.5px) rotate(135deg); }
	.send-arrow-wing-right { transform: translateX(-1.5px) rotate(45deg); }
	.camera-icon { position: relative; width: 25px; height: 20px; border: 2px solid #294957; border-radius: 6px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; }
	.camera-icon::before { content: ''; position: absolute; top: -5px; left: 6px; width: 9px; height: 4px; border-radius: 3px 3px 0 0; background: #294957; }
	.camera-lens { width: 9px; height: 9px; border: 2px solid #294957; border-radius: 50%; box-sizing: border-box; }
	.attachment-panel { max-width: 704px; margin: 10px auto 0; padding: 4px 2px 0; box-sizing: border-box; }
	.attachment-panel-heading { display: flex; align-items: center; gap: 8px; color: #536976; font-size: 12px; }
	.attachment-panel-close { width: 32px; height: 28px; padding: 0; margin: 0 0 0 auto; background: transparent; color: #83929a; font-size: 22px; display: flex; align-items: center; justify-content: center; line-height: 1; }
	.attachment-actions { display: flex; gap: 12px; margin-top: 5px; }
	.attachment-action { width: 84px; height: 72px; flex: 0 0 84px; margin: 0; padding: 8px; border-radius: 12px; background: #f5f7f8; color: #4b5f6c; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-size: 13px; line-height: 1.3; }
	.attachment-action[disabled] { opacity: 0.5; }
	.attachment-action-icon { height: 25px; display: flex; align-items: center; justify-content: center; }
	.album-icon { width: 24px; height: 23px; position: relative; border: 2px solid #294957; border-radius: 5px; box-sizing: border-box; overflow: hidden; }
	.album-sun { position: absolute; top: 4px; left: 4px; width: 4px; height: 4px; background: #294957; border-radius: 50%; }
	.album-mountain { position: absolute; width: 19px; height: 19px; right: -4px; bottom: -12px; border: 2px solid #294957; border-radius: 3px; transform: rotate(45deg); }
	.attachment-panel-hint { display: block; margin-top: 9px; color: #8a99a2; font-size: 11px; line-height: 1.4; }
	.message-images { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 7px; }
	.message-image-tile { width: 78px; height: 78px; display: flex; align-items: center; justify-content: center; border-radius: 7px; background: #e7eff1; overflow: hidden; }
	.message-image { width: 78px; height: 78px; }
	.image-loading-label { padding: 5px; color: #637d88; font-size: 11px; line-height: 1.5; text-align: center; }
	.stop-button { display: flex; align-items: center; justify-content: center; background: #edf2e7; color: #204f3e; }
	.stop-ring { width: 26px; height: 26px; border: 2px solid #204f3e; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
	.stop-square { width: 11px; height: 11px; border-radius: 2px; background: #204f3e; }
	.stop-pending { opacity: 0.5; }
	.composer-quote { max-width: 704px; margin: 0 auto 8px; display: flex; gap: 8px; align-items: center; padding: 8px 10px; border-left: 3px solid #204f3e; background: #f1f4ec; border-radius: 5px; box-sizing: border-box; color: #68786d; font-size: 12px; line-height: 1.5; }
	.quote-copy { min-width: 0; flex: 1; }
	.quote-dismiss { margin: 0; padding: 0; flex-shrink: 0; width: 32px; height: 32px; line-height: 30px; background: transparent; color: #68786d; font-size: 22px; }
	.quote-excerpt { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	.message-quote { margin-bottom: 7px; padding: 5px 8px; border-left: 2px solid currentColor; background: rgba(255, 255, 255, 0.16); border-radius: 3px; font-size: 11px; line-height: 1.5; opacity: 0.85; }
	.stopped-label { display: block; margin-top: 5px; font-size: 11px; opacity: 0.8; }

	.disclaimer {
		display: block;
		max-width: 704px;
		margin: 7px auto 0;
		font-size: 11px;
		line-height: 1.5;
		color: #8494a7;
		text-align: left;
	}

	@media screen and (min-width: 768px) {
		.composer-history-open .composer-content { padding-left: 280px; box-sizing: border-box; }
	}
</style>

<style scoped>
	.service-panel { margin: 6px 0; padding: 10px; background: #edf2e7; border-radius: 9px; font-size: 13px; line-height: 1.6; }
	.service-button { margin-top: 6px; background: #204f3e; color: #fff; border-radius: 8px; font-size: 13px; }
	.consultation-header { position: relative; z-index: 14; flex-shrink: 0; display: flex; flex-direction: column; gap: 6px; max-width: 760px; width: 100%; margin: 0 auto; padding: 8px 16px; box-sizing: border-box; border-bottom: 1px solid #e9ede4; }
	.expert-bar, .utility-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
	.expert-bar { min-height: 40px; }
	.selected-expert { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; font-size: 13px; font-weight: 600; line-height: 1.4; }
	.selected-label { flex-shrink: 0; }
	.selected-choice { display: flex; align-items: center; gap: 2px; min-width: 0; }
	.selected-name { min-width: 0; }
	.selected-mark { display: flex; align-items: center; justify-content: center; width: 19px; height: 19px; flex-shrink: 0; border-radius: 50%; background: #dce8df; color: #204f3e; font-size: 8px; line-height: 1; }
	.locale-en .selected-expert { gap: 3px; font-size: 12px; }
	.locale-en .selected-label { font-size: 10px; }
	.locale-en .selected-choice { gap: 1px; }
	.locale-en .selected-mark { width: 17px; height: 17px; }
	.status-dot { flex-shrink: 0; }
	.status-waiting { background: #a0ab9e; }
	.expert-picker-toggle { flex-shrink: 0; height: 34px; line-height: 34px; padding: 0 10px; margin: 0; border: 1px solid #e1e7de; border-radius: 9px; font-size: 12px; color: #204f3e; background: #fff; }
	.utility-actions { display: flex; align-items: center; gap: 5px; }
	.expert-picker-panel { position: absolute; right: 16px; top: 50px; width: 248px; max-width: calc(100vw - 32px); padding: 6px; box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; background: #fff; border: 1px solid #e1e7de; border-radius: 12px; box-shadow: 0 8px 24px rgba(23, 50, 77, 0.14); }
	.expert-option-name { flex: 1; }
	.expert-check { color: #204f3e; font-size: 14px; }
	.expert-picker-backdrop { position: fixed; inset: 0; z-index: 13; }
	.chat-toolbar { display: flex; align-items: center; gap: 6px; }
	.toolbar-button { margin: 0; padding: 0 8px; min-height: 36px; line-height: 36px; font-size: 12px; color: #204f3e; background: #edf2e7; border-radius: 9px; }
	.chat-stage { position: relative; display: flex; flex: 1; height: 0; min-height: 0; max-width: 760px; width: 100%; margin: 0 auto; min-width: 0; }
	.chat-stage.history-expanded { max-width: 1040px; }
	.page-content { min-width: 0; min-height: 0; height: 100%; }
	.history-slot { height: 100%; min-height: 0; width: 0; flex-shrink: 0; overflow: hidden; opacity: 0; visibility: hidden; pointer-events: none; transform: translateX(-100%); transition: width 240ms ease, transform 240ms ease, opacity 240ms ease, visibility 0s linear 240ms; z-index: 12; }
	.history-expanded .history-slot { width: 280px; opacity: 1; visibility: visible; pointer-events: auto; transform: translateX(0); transition-delay: 0s; }
	.history-backdrop { display: none; }
	@media screen and (max-width: 767px) {
		.history-slot { position: fixed; top: calc(var(--window-top) + var(--consultation-header-height)); bottom: calc(var(--window-bottom) + 10px); left: 0; height: calc(100vh - var(--window-top) - var(--window-bottom) - var(--consultation-header-height) - 10px); min-height: 0; width: 280px; max-width: 85vw; border-right: 1px solid #e1e7de; box-shadow: 8px 0 28px rgba(23, 50, 77, 0.12); }
		.history-expanded .history-slot { width: 280px; }
		.history-backdrop { display: block; position: fixed; top: calc(var(--window-top) + var(--consultation-header-height)); bottom: var(--window-bottom); left: 0; right: 0; background: rgba(23, 50, 77, 0.16); z-index: 11; }
	}
	@media screen and (min-width: 768px) { .has-history .consultation-header { max-width: 1040px; } }
	@media (prefers-reduced-motion: reduce) { .history-slot { transition: none; } }

	.service-error { display: block; color: #a83b35; font-size: 12px; margin: 6px 0; word-break: break-word; }
	.message-bubble { white-space: pre-wrap; overflow-wrap: anywhere; }
	.translation-bar { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; gap: 5px; padding: 5px 0; color: #68786d; font-size: 10px; line-height: 1.4; }
	.translation-bar > text { flex: 1; }
	.translation-bar button { flex-shrink: 0; margin: 0; padding: 0 5px; line-height: 28px; font-size: 11px; background: #edf2e7; color: #204f3e; border-radius: 6px; }
</style>

<style scoped>

/* 3.0: calm guidance, expressive welcome and generous answer cards. */
.consultation-page { background:#f7f8f3; color:#203b31; }
.consultation-page .consultation-header { padding:12px 20px; gap:7px; border-bottom:1px solid #e5eade; background:#f7f8f3; }
.consultation-page .selected-expert { color:#203b31; }.consultation-page .selected-label{color:#8a9485;font-weight:400;font-size:11px;}.consultation-page .selected-mark{background:#dce8df;color:#456139;}.consultation-page .expert-picker-toggle{height:36px;line-height:36px;border-radius:20px;border-color:#e0e6da;font-size:11px;background:#fff;color:#49623f;}
.consultation-page .toolbar-button { background:#edf2e7; color:#506849; border-radius:18px; padding:0 12px; font-size:11px; }
.consultation-page .page-content { padding:0 20px; }
.consultation-page .service-panel { margin:12px 0 0; padding:12px 14px; border:1px solid #e0e7d9; border-radius:18px; background:#edf2e7; font-size:11px; color:#687b5d; }
.consultation-page .service-button { border-radius:12px; min-height:38px; line-height:38px; font-size:12px; background:#204f3e; }
.consultation-page .welcome-panel { padding:16px 20px; margin-top:12px; border-radius:26px; color:#fff; background:#204f3e; }
.consultation-page .welcome-kicker { position:relative;z-index:1;display:block;color:#c2d3b1;font-size:9px;letter-spacing:1.1px;line-height:1.6;margin-bottom:7px; }
.consultation-page .welcome-title { font-family:inherit; font-size:21px; letter-spacing:-.5px; font-weight:650; line-height:1.35; color:#fff; }
.consultation-page .welcome-text { position:relative;z-index:1; font-size:12px; line-height:1.65; color:#c8d9be; margin-top:8px; }
.consultation-page .welcome-panel .heritage-art { width:165px;height:170px;right:-28px;bottom:-24px;opacity:.16; }
.consultation-page .suggestion-title { display:block; font-size:16px; font-weight:650; color:#203b31; margin:18px 0 10px; }
.consultation-page .suggestion-list { gap:8px; }.consultation-page .suggestion-button{padding:9px 14px;background:#fff;border:1px solid #e1e7de;border-radius:15px;min-height:44px;box-sizing:border-box;text-align:left;}.consultation-page .suggestion-copy{font-size:13px;line-height:1.6;color:#4d6353;}.consultation-page .suggestion-arrow{color:#8ba075;}
.consultation-page .message-bubble-expert { border-color:#e1e7de;border-radius:20px;background:#fff; }.consultation-page .message-bubble-user{border-radius:20px;background:#dce8df;color:#203b31;}.consultation-page .composer-card{border-radius:22px;border-color:#e1e7de;background:#fff;box-shadow:0 6px 20px #23482908;}.consultation-page .composer-input{color:#203b31;}.consultation-page .send-button{background:#204f3e;}
.consultation-page .send-button.send-button-disabled{background:#e9eee5;color:#576953;opacity:1;box-shadow:inset 0 0 0 1px #dce4d7;}
.consultation-page .send-button.send-button-disabled .send-arrow-shaft,.consultation-page .send-button.send-button-disabled .send-arrow-wing{background:#697b63;}.consultation-page .disclaimer{color:#8a9384;}
@media(max-width:350px){.consultation-page .consultation-header{padding:10px 16px;}.consultation-page .page-content{padding:0 16px;}.consultation-page .welcome-panel{padding:15px 16px;}.consultation-page .welcome-title{font-size:20px;}.consultation-page .selected-label{display:none;}.consultation-page .suggestion-button{padding:9px 12px;} }
</style>

<style scoped>
/* 3.0.6: preserve pill/card styling while reclaiming space for the conversation. */
.consultation-page { --consultation-header-height:81px; }
.consultation-page .consultation-header { padding:6px 20px; gap:4px; }
.consultation-page .expert-bar { min-height:32px; }
.consultation-page .selected-expert { font-size:12px; }
.consultation-page .expert-picker-toggle { height:32px; line-height:30px; font-size:10px; }
.consultation-page .toolbar-button { min-height:32px; height:32px; line-height:32px; padding:0 11px; font-size:10px; }
.consultation-page .expert-picker-panel { top:42px; }
.consultation-page .welcome-panel { margin-top:10px; padding:12px 16px; border-radius:24px; }
.consultation-page .welcome-kicker { font-size:8px; margin-bottom:5px; }
.consultation-page .welcome-title { font-size:18px; line-height:1.35; }
.consultation-page .welcome-text { margin-top:6px; font-size:11px; line-height:1.6; }
.consultation-page .suggestion-title { margin:14px 0 8px; font-size:14px; }
.consultation-page .suggestion-list { gap:6px; }
.consultation-page .suggestion-button { min-height:40px; padding:7px 12px; border-radius:14px; }
.consultation-page .suggestion-copy { font-size:12px; line-height:1.65; }
.consultation-page .composer-area { padding:8px 20px 6px; }
.consultation-page .composer-card { padding:5px; border-radius:20px; }
.consultation-page .composer-row { gap:6px; }
.consultation-page .message-input { height:36px; padding:7px 8px; font-size:12px; line-height:22px; }
.consultation-page .send-button { flex:0 0 52px; width:52px; height:40px; line-height:40px; font-size:13px; }
.consultation-page .attach-button { height:40px; }
.consultation-page .disclaimer { margin-top:5px; font-size:10px; line-height:1.45; }
@media(max-width:350px){.consultation-page .consultation-header{padding:6px 16px;}.consultation-page .composer-area{padding:8px 16px 6px;}.consultation-page .welcome-panel{padding:12px 14px;}.consultation-page .welcome-title{font-size:17px;}.consultation-page .suggestion-button{padding:7px 10px;}.consultation-page.locale-en .selected-expert{font-size:11px;}}
</style>
