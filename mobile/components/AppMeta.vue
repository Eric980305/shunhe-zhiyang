<template>
	<view class="app-meta" :class="{ 'app-meta-compact': compact, 'app-meta-dense': dense }">
		<text v-if="!hideAuthor" class="author">{{ tr('作者：浚民', 'Author: Junmin') }}</text>
		<button class="language-button" :aria-label="tr('切换语言', 'Switch language')" @click="changeLanguage">
			<text :class="{ active: locale === 'zh-CN' }">中文</text>
			<text class="separator">/</text>
			<text :class="{ active: locale === 'en-US' }">EN</text>
		</button>
	</view>
</template>

<script>
	import { localeState, syncPlatformLanguage, toggleLocale, tr } from '../common/i18n.js'

	export default {
		props: { compact: { type: Boolean, default: false }, dense: { type: Boolean, default: false }, hideAuthor: { type: Boolean, default: false } },
		computed: {
			locale() {
				return localeState.current
			}
		},
		mounted() {
			syncPlatformLanguage()
		},
		methods: {
			tr,
			changeLanguage() {
				toggleLocale()
			}
		}
	}
</script>

<style scoped>
	.app-meta {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 14rpx;
		min-height: 54rpx;
		margin-bottom: 14rpx;
	}

	.author {
		font-size: 22rpx;
		color: #738076;
	}

	.language-button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7rpx;
		height: 48rpx;
		margin: 0;
		padding: 0 16rpx;
		border: 1rpx solid #e1e7de;
		border-radius: 24rpx;
		background: #edf2e7;
		color: #7b877c;
		font-size: 21rpx;
		line-height: 48rpx;
	}

	.language-button::after {
		border: 0;
	}

	.active {
		color: #204f3e;
		font-weight: 700;
	}

	.separator {
		color: #c0cbd5;
	}

	.app-meta-compact { flex-direction: column; align-items: flex-end; gap: 4px; min-height: 40px; margin: 0; flex-shrink: 0; }
	.app-meta-compact .author { font-size: 11px; line-height: 16px; white-space: nowrap; }
	.app-meta-compact .language-button { gap: 4px; height: 38px; padding: 0 9px; border-width: 1px; border-radius: 22px; font-size: 11px; line-height: 36px; }
	.app-meta-dense { flex-direction:row; align-items:center; gap:6px; min-height:32px; }
	.app-meta-dense .author { font-size:9px; line-height:14px; }
	.app-meta-dense .language-button { height:32px; line-height:30px; font-size:10px; padding:0 9px; }
</style>
