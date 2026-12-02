<template>
	<view class="library-page wellness-page">
		<view class="library-meta"><text class="section-caption">{{ tr('专家资料', 'Expert resources') }}</text><AppMeta compact /></view>
		<text class="page-note">{{ tr('咨询时自动检索专家资料。展开目录即可查看或下载原文件。', 'Expert libraries are searched automatically. Expand a folder to view or download original documents.') }}</text>
		<view class="expert-tabs"><button v-for="id in expertIds" :key="id" class="expert-tab" :class="{ 'expert-tab-active': id === expertId }" @click="selectExpert(id)">{{ expertName(id) }}</button></view>
		<view class="library-heading"><text class="section-title">{{ expertName(expertId) }}{{ tr('的知识库', ' libraries') }}</text><button class="small-button" :disabled="busy" @click="load">{{ tr('刷新', 'Refresh') }}</button></view>
		<text v-if="error" class="error-copy" role="alert">{{ error }}</text>
		<view v-if="!user && !busy" class="empty-card"><text>{{ tr('登录后可查看专家资料', 'Sign in to browse expert documents') }}</text><button class="small-button" @click="openProfile">{{ tr('登录 / 注册', 'Sign in / Register') }}</button></view>
		<text v-if="busy" class="page-note">{{ tr('正在加载资料…', 'Loading documents…') }}</text>
		<text v-if="user && !busy && !libraries.length && !error" class="page-note">{{ tr('这位专家暂未绑定知识库。', 'No libraries are bound to this expert yet.') }}</text>
		<view v-for="library in libraries" :key="library.id" class="library-card">
			<button class="library-disclosure" :aria-expanded="expandedLibraries.includes(library.id)" @click="toggleLibrary(library.id)">
				<view class="document-copy"><text class="library-title">{{ libraryName(library) }}</text><text class="library-count">{{ (documents[library.id] || []).length }} {{ tr('份文档', 'documents') }}<template v-if="documentGroups[library.id].length"> · {{ documentGroups[library.id].length }} {{ tr('个目录', 'folders') }}</template></text></view>
				<text class="disclosure-action">{{ expandedLibraries.includes(library.id) ? tr('收起 ↑', 'Collapse ↑') : tr('展开 ↓', 'Expand ↓') }}</text>
			</button>
			<view v-if="expandedLibraries.includes(library.id)" class="library-documents">
				<text v-if="!busy && !(documents[library.id] || []).length" class="empty-note">{{ tr('资料尚未发布。当前回答会明确说明缺少知识库证据。', 'Documents have not been published yet. Answers will state when library evidence is unavailable.') }}</text>
				<view v-for="row in documentRows(library.id)" :key="row.key" class="document-entry" :style="{ paddingLeft: Math.min(row.depth, 3) * 8 + 'px' }">
					<button v-if="row.type === 'folder'" class="folder-disclosure" :aria-expanded="folderExpanded(library.id, row.path)" @click="toggleFolder(library.id, row.path)"><text class="folder-name">{{ row.label || tr('根目录文档', 'Root documents') }}</text><text class="folder-count">{{ row.count }} {{ tr('份', 'files') }}</text><text class="folder-arrow">{{ folderExpanded(library.id, row.path) ? '−' : '+' }}</text></button>
					<view v-else class="document-row">
						<view class="document-copy"><text class="document-name">{{ row.file.name.split('/').pop() }}</text><text class="document-meta">{{ row.file.format.toUpperCase() }} · {{ sizeText(row.file.sizeBytes) }}</text></view>
						<view class="document-actions"><button class="small-button" :disabled="!!downloading" :aria-label="tr('查看 ', 'View ') + row.file.name" @click="viewDocument(library, row.file)">{{ tr('查看', 'View') }}</button><button class="small-button" :disabled="!!downloading" :aria-label="tr('下载 ', 'Download ') + row.file.name" @click="download(library, row.file)">{{ downloading === library.id + ':' + row.file.name ? tr('下载中', 'Saving…') : tr('下载', 'Download') }}</button></view>
					</view>
				</view>
			</view>
		</view>
		<text v-if="notice" class="page-note" role="status">{{ notice }}</text>
		<view v-if="preview" class="document-viewer">
			<view class="viewer-header"><view class="viewer-copy"><text class="library-count">{{ libraryName(preview.library) }}</text><text class="document-name">{{ preview.file.name }}</text></view><button class="small-button" @click="closePreview">{{ tr('关闭', 'Close') }}</button></view>
			<scroll-view scroll-y class="viewer-scroll"><text v-if="previewLoading" class="page-note">{{ tr('正在读取文档…', 'Reading document…') }}</text><text v-if="previewError" class="error-copy">{{ previewError }}</text><text v-if="!previewLoading && !previewError && !previewText" class="page-note">{{ tr('这份文档没有可提取的文字，请下载原文件查看。', 'No text could be extracted. Download the original to view it.') }}</text><text class="viewer-text" selectable>{{ previewText }}</text><text v-if="previewTruncated" class="page-note">{{ tr('此处展示前 10 万字，请下载查看完整文档。', 'Preview shows the first 100,000 characters. Download for the full document.') }}</text></scroll-view>
			<text v-if="error || notice" class="viewer-feedback" :class="{ 'error-copy': error }" role="status">{{ error || notice }}</text>
			<view class="viewer-footer"><text class="page-note">{{ tr('文档文字预览 · 排版以原文件为准', 'Text preview · Original file preserves formatting') }}</text><button class="small-button" :disabled="!!downloading" @click="download(preview.library, preview.file)">{{ tr('下载原文件', 'Download original') }}</button></view>
		</view>
	</view>
</template>

<script>
	import AppMeta from '../../components/AppMeta.vue'
	import { tr, syncPlatformLanguage, localeState } from '../../common/i18n.js'
	import { EXPERT_IDS, expertName, libraryName } from '../../common/experts.js'
	import { request, restoreSession, accountState, downloadDocument } from '../../common/api.js'
	import { groupDocuments, visibleDocumentRows } from '../../common/documents.js'

	export default {
		components: { AppMeta },
		data() { return { expertId: 'integrative', expertIds: EXPERT_IDS, libraries: [], documents: {}, expandedLibraries: [], expandedFolders: [], busy: false, error: '', notice: '', loadGeneration: 0, previewGeneration: 0, preview: null, previewText: '', previewError: '', previewLoading: false, previewTruncated: false, downloading: '' } },
		computed: { user() { return accountState.user }, locale() { return localeState.current }, documentGroups() { return Object.fromEntries(this.libraries.map(library => [library.id, groupDocuments(this.documents[library.id] || [])])) } },
		watch: { 'user.id'() { this.libraries = []; this.documents = {}; this.expandedLibraries = []; this.expandedFolders = []; this.closePreview() } },
		onLoad(options) { const id = options.expertId || uni.getStorageSync('wellness_selected_expert'); if (EXPERT_IDS.includes(id)) this.expertId = id },
		onShow() { syncPlatformLanguage(); this.load() },
		onHide() { this.loadGeneration++; this.closePreview(); this.busy = false },
		onUnload() { this.loadGeneration++; this.closePreview() },
		methods: {
			tr, expertName, libraryName,
			documentRows(libraryId) { return visibleDocumentRows(this.documentGroups[libraryId], path => this.folderExpanded(libraryId, path)) },
			toggleLibrary(id) { this.expandedLibraries = this.expandedLibraries.includes(id) ? this.expandedLibraries.filter(value => value !== id) : [...this.expandedLibraries, id] },
			folderExpanded(libraryId, path) { return this.expandedFolders.includes(JSON.stringify([libraryId, path])) },
			toggleFolder(libraryId, path) { const key = JSON.stringify([libraryId, path]); this.expandedFolders = this.expandedFolders.includes(key) ? this.expandedFolders.filter(value => value !== key) : [...this.expandedFolders, key] },
			sizeText(value) { return value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB` },
			openProfile() { uni.switchTab({ url: '/pages/profile/profile' }) },
			async load() {
				const operation = ++this.loadGeneration
				const expert = this.expertId
				this.busy = true
				this.error = ''
				this.libraries = []; this.documents = {}; this.expandedLibraries = []; this.expandedFolders = []
				try {
					await restoreSession()
					if (operation !== this.loadGeneration || !this.user) return
					const result = await request(`/bootstrap?locale=${this.locale}`)
					if (operation !== this.loadGeneration || expert !== this.expertId) return
					if (!Array.isArray(result.knowledgeBases)) throw new Error('Invalid library response.')
					const libraries = result.knowledgeBases.filter(item => Array.isArray(item.expertIds) && item.expertIds.includes(expert))
					const lists = await Promise.all(libraries.map(async library => {
						const result = await request(`/knowledge-bases/${encodeURIComponent(library.id)}/documents`)
						if (!Array.isArray(result.documents)) throw new Error('Invalid document response.')
						return [library.id, result.documents]
					}))
					if (operation !== this.loadGeneration || expert !== this.expertId) return
					this.libraries = libraries; this.documents = Object.fromEntries(lists)
				} catch (error) { if (operation === this.loadGeneration) this.error = error.message }
				finally { if (operation === this.loadGeneration) this.busy = false }
			},
			selectExpert(id) { if (id === this.expertId) return; this.closePreview(); this.expertId = id; this.notice = ''; this.load() },
			closePreview() { this.previewGeneration++; this.preview = null; this.previewLoading = false; this.previewText = ''; this.previewError = '' },
			async viewDocument(library, file) {
				const operation = ++this.previewGeneration
				this.error = ''; this.notice = ''
				this.preview = { library, file }; this.previewText = ''; this.previewError = ''; this.previewTruncated = false; this.previewLoading = true
				try {
					const result = await request(`/knowledge-bases/${encodeURIComponent(library.id)}/preview?filename=${encodeURIComponent(file.name)}`)
					if (operation !== this.previewGeneration) return
					if (!result.document || typeof result.document.text !== 'string') throw new Error('Invalid document preview.')
					this.previewText = result.document.text; this.previewTruncated = result.document.truncated
				} catch (error) { if (operation === this.previewGeneration) this.previewError = error.message }
				finally { if (operation === this.previewGeneration) this.previewLoading = false }
			},
			async download(library, file) {
				if (this.downloading) return
				const operation = this.loadGeneration
				const accountId = this.user && this.user.id
				this.downloading = library.id + ':' + file.name; this.error = ''; this.notice = ''
				try {
					const filePath = await downloadDocument(library.id, file.name)
					if (operation !== this.loadGeneration || !this.user || this.user.id !== accountId) return
					// #ifdef H5
					const link = document.createElement('a')
					link.href = filePath; link.download = file.name.split('/').pop(); link.click()
					this.notice = tr('下载已开始', 'Download started')
					// #endif
					// #ifndef H5
					const saved = await new Promise((resolve, reject) => uni.saveFile({ tempFilePath: filePath, success: resolve, fail: () => reject(new Error(tr('文件保存失败，请重试', 'Could not save the file. Please retry.'))) }))
					if (operation !== this.loadGeneration || !this.user || this.user.id !== accountId) return
					this.notice = tr('文件已保存到应用本地', 'File saved in the app')
					if (['pdf', 'docx'].includes(file.format)) uni.openDocument({ filePath: saved.savedFilePath, fileType: file.format, showMenu: true, fail: () => { if (operation === this.loadGeneration && this.user && this.user.id === accountId) this.notice = tr('文件已保存，可在应用文档预览中查看文字内容', 'File saved. Use the in-app text preview to read it.') } })
					// #endif
				} catch (error) { if (operation === this.loadGeneration && this.user && this.user.id === accountId) this.error = error.message }
				finally { this.downloading = '' }
			}
		}
	}
</script>

<style scoped>
	.library-page { max-width: 760px; min-height: calc(100vh - var(--window-top) - var(--window-bottom)); margin: 0 auto; padding: 12px 16px 24px; box-sizing: border-box; color: #203b31; }
	.library-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
	.section-caption { font-size: 13px; font-weight: 600; color: #68786d; }
	.page-note { display: block; margin: 8px 0 12px; font-size: 13px; line-height: 1.65; color: #68786d; }
	.expert-tabs { display: flex; gap: 6px; margin: 12px 0 16px; }
	.expert-tab { flex: 1; min-width: 0; margin: 0; padding: 10px 6px; border-radius: 14px; line-height: 1.5; font-size: 12px; color: #68786d; background: #f1f4ec; border: 1px solid #e1e7de; overflow-wrap: anywhere; }
	.expert-tab-active { color: #204f3e; border-color: #204f3e; background: #edf2e7; }
	.library-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
	.section-title { font-size: 15px; font-weight: 600; }
	.library-card, .empty-card { margin-bottom: 12px; border: 1px solid #e1e7de; border-radius: 22px; background: #fff; }
	.empty-card { padding: 16px; }
	.library-disclosure { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; margin: 0; padding: 16px; text-align: left; line-height: 1.5; background: #f5f9fc; border-radius: 22px; }
	.disclosure-action { flex-shrink: 0; color: #204f3e; font-size: 12px; }
	.library-documents { padding: 0 14px; border-top: 1px solid #edf2e7; }
	.document-copy { min-width: 0; flex: 1; }
	.document-entry + .document-entry { border-top: 1px solid #edf2e7; }
	.folder-disclosure { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; margin: 0; padding: 14px 0; background: transparent; text-align: left; line-height: 1.5; border-radius: 0; }
	.folder-name { min-width: 0; flex: 1; overflow-wrap: anywhere; color: #3f584a; font-size: 13px; font-weight: 600; }
	.folder-count, .folder-arrow { flex-shrink: 0; color: #738076; font-size: 12px; }
	.folder-arrow { width: 12px; text-align: center; font-size: 16px; }
	.library-title { display: block; font-size: 16px; font-weight: 600; word-break: break-word; }
	.library-count { display: block; margin-top: 6px; font-size: 12px; color: #738076; }
	.empty-note { display: block; margin: 12px 0; font-size: 13px; line-height: 1.7; color: #68786d; }
	.document-row { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 12px 0; }
	.document-name { display: block; font-size: 14px; line-height: 1.5; word-break: break-word; }
	.document-meta { display: block; margin-top: 5px; font-size: 12px; color: #738076; }
	.document-actions { display: flex; flex-shrink: 0; gap: 6px; }
	.small-button { margin: 0; padding: 0 10px; min-height: 40px; line-height: 40px; border-radius: 14px; font-size: 13px; background: #edf2e7; color: #204f3e; }
	.document-actions .small-button { margin: 0; padding: 0 8px; font-size: 12px; }
	.document-row .document-copy { flex-basis: 160px; }
	.error-copy { display: block; margin: 12px 0; font-size: 13px; color: #a83b35; word-break: break-word; }
	.document-viewer { position: fixed; top: var(--window-top); bottom: var(--window-bottom); left: 0; right: 0; z-index: 30; display: flex; flex-direction: column; background: #fff; padding: 16px; box-sizing: border-box; }
	.viewer-header, .viewer-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; max-width: 760px; margin: 0 auto; padding: 10px 0; }
	.viewer-header { border-bottom: 1px solid #e1e7de; }
	.viewer-copy { flex: 1; min-width: 0; }
	.viewer-scroll { flex: 1; height: 0; min-height: 0; max-width: 760px; width: 100%; margin: 0 auto; }
	.viewer-text { display: block; padding: 18px 0; font-size: 15px; color: #3f584a; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.8; }
	.viewer-footer { border-top: 1px solid #e1e7de; }
	.viewer-feedback { display: block; width: 100%; max-width: 760px; margin: 0 auto 8px; font-size: 13px; color: #68786d; }
	.viewer-footer .small-button, .viewer-header .small-button { flex-shrink: 0; }
	button::after { border: 0; }
</style>
