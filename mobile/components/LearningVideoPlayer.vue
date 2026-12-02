<template>
	<view class="learning-video-stage" :class="{ 'is-portrait': episode.height > episode.width }">
		<video id="learning-video" class="learning-native-video" :src="src" :poster="poster" :initial-time="initialTime" :title="episode.title" controls :autoplay="false" :http-cache="false" :show-progress="true" :show-fullscreen-btn="true" :enable-progress-gesture="true" object-fit="contain" @play="onPlay" @pause="onPause" @ended="onEnded" @timeupdate="onTick" @error="onError" @loadedmetadata="onMetadata" />
	</view>
</template>

<script>
export default {
	props: { episode: { type: Object, required: true }, src: String, poster: String, initialTime: { type: Number, default: 0 }, rate: { type: Number, default: 1 } },
	emits: ['progress', 'state', 'failure', 'ended'],
	data() { return { playing: false, position: this.initialTime, duration: this.episode.duration || 0, previousPosition: null, previousAt: 0 } },
	watch: { rate(value) { this.previousPosition = null; this.context().playbackRate(value) } },
	methods: {
		context() { return uni.createVideoContext('learning-video', this) },
		pause() { this.playing = false; this.context().pause(); this.emitProgress(true); this.$emit('state', 'paused') },
		onMetadata(event) { if (Number.isFinite(event.detail?.duration)) this.duration = event.detail.duration },
		onPlay() { this.playing = true; this.context().playbackRate(this.rate); this.previousPosition = this.position; this.previousAt = Date.now(); this.$emit('state', 'playing') },
		onPause() { this.playing = false; this.previousPosition = null; this.emitProgress(true); this.$emit('state', 'paused') },
		onEnded() { this.playing = false; this.emitProgress(true); this.$emit('ended', this.episode.id) },
		onError() { this.playing = false; this.$emit('failure', this.episode.id) },
		onTick(event) {
			if (!Number.isFinite(event.detail?.currentTime)) return
			this.position = event.detail.currentTime
			if (Number.isFinite(event.detail.duration) && event.detail.duration > 0) this.duration = event.detail.duration
			this.emitProgress(false)
		},
		emitProgress(flush) {
			const now = Date.now()
			this.$emit('progress', { id: this.episode.id, position: this.position, duration: this.duration, previousPosition: this.previousPosition, elapsedMs: this.previousAt ? now - this.previousAt : 0, playing: this.playing, rate: this.rate, flush })
			this.previousPosition = this.position; this.previousAt = now
		}
	}
}
</script>

<style scoped>
.learning-video-stage { width: 100%; height: 0; padding-bottom: 56.25%; position: relative; background: #19251e; border-radius: 16px; overflow: hidden; }
.learning-native-video { position: absolute; inset: 0; width: 100%; height: 100%; }
.learning-video-stage.is-portrait { height: 460px; padding-bottom: 0; }
@media screen and (max-width: 600px) { .learning-video-stage.is-portrait { height: 380px; max-height: 58vh; } }
</style>
