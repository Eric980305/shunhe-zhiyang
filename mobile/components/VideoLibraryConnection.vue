<template>
	<view class="video-connection" :class="{ compact }" role="status" aria-live="polite">
		<view class="connection-dot" :class="{ online: status === 'online' && ready > 0 }" aria-hidden="true"></view>
		<text class="connection-label">{{ statusText }}</text>
	</view>
</template>

<script>
import { tr, localeState } from '../common/i18n.js'
export default {
	props: { status: { type: String, default: 'connecting' }, preparing: { type: Number, default: 0 }, ready: { type: Number, default: 0 }, scope: { type: String, default: 'library' }, compact: { type: Boolean, default: false } },
	computed: {
		statusText() {
			void localeState.current
			if (this.status === 'connecting') return tr('正在准备视频，请稍候…', 'Preparing videos, please wait…')
			if (this.status === 'online' && this.scope === 'path') {
				if (this.ready === 0) return tr('本阶段视频准备中，请稍后再来。', 'This learning path is being prepared. Please check back later.')
				if (this.preparing > 0) return tr('本阶段部分视频准备中，可先学习已就绪的课程。', 'Some videos in this learning path are being prepared. Ready lessons are available.')
				return tr('本阶段视频已就绪', 'This learning path is ready')
			}
			if (this.status === 'online' && this.scope === 'course') {
				if (this.ready === 0) return tr('本系列视频准备中，请稍后再来。', 'This series is being prepared. Please check back later.')
				if (this.preparing > 0) return tr('本系列部分视频准备中，可先学习已就绪的选集。', 'Some lessons in this series are being prepared. Ready lessons are available.')
				return tr('本系列视频已就绪', 'This series is ready')
			}
			if (this.status === 'online' && this.ready === 0) return tr('后台视频暂未就绪，请耐心等待…', 'Videos are not ready yet. Please wait…')
			if (this.status === 'online' && this.preparing > 0) return this.ready > 0 ? tr('部分视频准备中，可以先学习已就绪的课程。', 'Some videos are being prepared. Ready lessons are available.') : tr('后台视频暂未就绪，请耐心等待…', 'Videos are not ready yet. Please wait…')
			if (this.status === 'online') return tr('视频已就绪', 'Videos are ready')
			return tr('后台视频暂未就绪，请耐心等待…', 'Videos are not ready yet. Please wait…')
		}
	}
}
</script>

<style scoped>
.video-connection { display: flex; align-items: center; gap: 7px; margin: 14px 0 22px; }
.video-connection.compact { margin: 6px 0 10px; }
.video-connection.compact .connection-label { line-height: 1.5; }
.connection-label { color: #768076; font-size: 12px; line-height: 1.7; flex: 1; min-width: 0; }
.connection-dot { width: 6px; height: 6px; flex-shrink: 0; border-radius: 50%; background: #b8ad9c; }
.connection-dot.online { background: #668976; }
</style>
