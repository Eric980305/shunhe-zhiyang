<template>
 <LearningLibrary ref="library" />
</template>

<script>
import LearningLibrary from '../../components/LearningLibrary.vue'
export default {
 components: { LearningLibrary },
 onShow() { this.$refs.library?.activate() },
 onHide() { this.$refs.library?.deactivate() },
 onUnload() { this.$refs.library?.deactivate() },
 onBackPress() { return this.$refs.library?.closeOverlays() || false }
}
</script>
