<template>
	<view class="history-page wellness-page"><AppMeta /><ConversationHistory :visible="visible" @close="goBack" @select="openConversation" /></view>
</template>

<script>
	import AppMeta from '../../components/AppMeta.vue'
	import ConversationHistory from '../../components/ConversationHistory.vue'
	import { syncPlatformLanguage } from '../../common/i18n.js'

	export default {
		components: { AppMeta, ConversationHistory },
		data() { return { visible: false } },
		onShow() { syncPlatformLanguage(); this.visible = true },
		onHide() { this.visible = false },
		methods: {
			goBack() { uni.navigateBack() },
			openConversation() { uni.switchTab({ url: '/pages/index/index' }) }
		}
	}
</script>

<style scoped>
	.history-page { max-width: 760px; margin: 0 auto; height: calc(100vh - var(--window-top)); padding: 16px; box-sizing: border-box; display: flex; flex-direction: column; }
	.history-page > view:last-child { flex: 1; min-height: 0; margin-top: 16px; border-radius: 18px; overflow: hidden; }
</style>
