<template>
 <LearningLibrary v-if="validStage" ref="library" :stage-id="stageId" />
 <view v-else class="missing-stage wellness-page"><text>{{ tr('未找到这个学习阶段', 'Learning path not found') }}</text><button @click="back">{{ tr('返回学习', 'Back to learning') }}</button></view>
</template>

<script>
import LearningLibrary from '../../components/LearningLibrary.vue'
import { VIDEO_LEARNING_STAGES } from '../../common/learning-videos.js'
import { tr, syncPlatformLanguage } from '../../common/i18n.js'
export default {
 components: { LearningLibrary },
 data() { return { stageId: '' } },
 computed: { validStage() { return VIDEO_LEARNING_STAGES.some(item => item.id === this.stageId) } },
 onLoad(options) { this.stageId = typeof options.stage === 'string' ? options.stage : '' },
 onShow() { if (this.$refs.library) this.$refs.library.activate(); else syncPlatformLanguage() },
 onHide() { this.$refs.library?.deactivate() },
 onUnload() { this.$refs.library?.deactivate() },
 onBackPress() { return this.$refs.library?.closeOverlays() || false },
 methods: { tr, back() { uni.switchTab({ url: '/pages/learning/learning' }) } }
}
</script>

<style scoped>
.missing-stage { min-height: 100vh; box-sizing: border-box; padding: 60px 24px; background: #f8f7f2; color: #718064; text-align: center; font-size: 16px; }.missing-stage button { margin-top: 24px; padding: 10px 16px; background: #e8eddf; color: #617853; font-size: 13px; border-radius: 9px; }.missing-stage button::after { border: 0; }
</style>
