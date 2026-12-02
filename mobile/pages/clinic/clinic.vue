<template>
 <ClinicWorkshop ref="workshop" :appearance="activeAppearance" />
</template>

<script>
 import ClinicWorkshop from '../../components/ClinicWorkshop.vue'
 import { accountState, birthState, birthInformation, restoreSession } from '../../common/api.js'
 import { clinicAppearance } from '../../common/clinic-avatar.js'

 export default {
  components: { ClinicWorkshop },
  data() { return { appearance: null, avatarOwner: '', appearanceGeneration: 0, visible: false } },
  computed: {
   user() { return accountState.user },
   birthRevision() { return birthState.revision },
   appearanceScope() { return this.user?.saveConsultations ? this.user.id : '' },
   activeAppearance() { return this.visible && this.user?.saveConsultations && this.user.id === this.avatarOwner ? this.appearance : null }
  },
  watch: {
   appearanceScope() { this.clearAppearance(); if (this.visible) this.loadAppearance() },
   birthRevision() { this.clearAppearance(); if (this.visible) this.loadAppearance() }
  },
  onReady() { if (this.visible) this.$refs.workshop?.refreshSeason() },
  async onShow() {
   this.visible = true; this.clearAppearance(); this.$refs.workshop?.refreshSeason()
   try { await restoreSession(); if (this.visible) await this.loadAppearance() } catch { /* Offline play keeps the neutral character. */ }
  },
  onHide() { this.visible = false; this.clearAppearance(); this.$refs.workshop?.pause() },
  onUnload() { this.visible = false; this.clearAppearance(); this.$refs.workshop?.pause() },
  onBackPress() { return this.$refs.workshop?.closeOverlay() || false },
  methods: {
   clearAppearance() { this.appearanceGeneration++; this.appearance = null; this.avatarOwner = '' },
   async loadAppearance() {
    const id = this.user?.id
    if (!this.visible || !id || !this.user.saveConsultations || this.avatarOwner === id) return
    const generation = ++this.appearanceGeneration; this.avatarOwner = id; this.appearance = null
    try {
     const result = await birthInformation()
     if (this.visible && this.user?.id === id && this.user.saveConsultations && this.appearanceGeneration === generation) this.appearance = clinicAppearance(result.birthProfile)
    } catch { /* Birth context must never prevent opening the offline hall. */ }
   }
  }
 }
</script>
