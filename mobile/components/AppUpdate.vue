<template>
	<view v-if="version" class="update-card">
		<view class="update-main">
			<view class="update-copy"><text class="update-title">{{ tr('版本更新', 'App updates') }}</text><text class="update-version">{{ tr('当前版本 ', 'Version ') + version.name }}</text></view>
			<button class="update-button" :disabled="checking" :loading="checking" @click="check">{{ checking ? tr('检查中…', 'Checking…') : tr('检查更新', 'Check updates') }}</button>
		</view>
		<view v-if="handoff" class="update-download">
			<text class="update-handoff">{{ tr('已打开 ', 'Opened ') + handoff.versionName + tr(' 的下载，请在浏览器继续下载或安装。', ' in your browser. Continue downloading or install the APK there.') }}</text>
			<view class="update-actions">
				<button class="update-button" :disabled="checking" @click="viewDownload">{{ tr('查看下载', 'View download') }}</button>
				<button class="update-retry" :disabled="checking" @click="retry">{{ tr('重新下载', 'Download again') }}</button>
			</view>
		</view>
	</view>
</template>

<script>
	import { tr } from '../common/i18n.js'
	import { checkForUpdates, installedAndroidVersion, openUpdateDownloadBrowser, retryUpdateDownload, updateState } from '../common/app-updates.js'

	export default {
		data() { return { version: installedAndroidVersion() } },
		computed: { checking() { return updateState.checking }, handoff() { return updateState.handoff } },
		methods: { tr, check() { return checkForUpdates(true) }, viewDownload: openUpdateDownloadBrowser, retry: retryUpdateDownload }
	}
</script>

<style scoped>
	.update-card { padding: 16px; margin-bottom: 12px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; color: #203b31; }
	.update-main { display: flex; align-items: center; gap: 12px; }
	.update-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
	.update-title { font-size: 15px; font-weight: 600; }
	.update-version { font-size: 12px; color: #738076; overflow-wrap: anywhere; }
	.update-button { flex-shrink: 0; margin: 0; padding: 0 12px; min-height: 40px; line-height: 40px; border: 1px solid #e1e7de; border-radius: 14px; background: #edf2e7; color: #204f3e; font-size: 13px; }
	.update-button::after { border: 0; }
	.update-download { margin-top: 12px; padding-top: 12px; border-top: 1px solid #e1e7de; }
	.update-handoff { display: block; font-size: 12px; line-height: 1.6; color: #738076; overflow-wrap: anywhere; }
	.update-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 8px; }
	.update-retry { margin: 0; padding: 0 4px; min-height: 40px; line-height: 40px; border: 0; background: transparent; color: #738076; font-size: 12px; }
	.update-retry::after { border: 0; }
</style>
