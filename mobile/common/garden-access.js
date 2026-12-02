import { reactive } from 'vue'
import { accountState, restoreSession } from './api.js'
import { tr } from './i18n.js'

let pendingEntry = null
let holdTimer = null
let fadeTimer = null
export const gardenAccessNotice = reactive({ visible: false, fading: false, message: '' })

function showSignInNotice() {
  clearTimeout(holdTimer)
  clearTimeout(fadeTimer)
  gardenAccessNotice.message = tr('登录后可进入本草药园', 'Sign in to enter your herb garden')
  gardenAccessNotice.visible = true
  gardenAccessNotice.fading = false
  holdTimer = setTimeout(() => {
    gardenAccessNotice.fading = true
    fadeTimer = setTimeout(() => { gardenAccessNotice.visible = false; gardenAccessNotice.fading = false }, 400)
  }, 2400)
}

/** Entry/route gate only: keep garden saves and gameplay rules intact. */
export function guardGardenAccess() {
  if (accountState.user?.id) return true
  // Native toasts can be cleared by switchTab, including switching to the current tab.
  showSignInNotice()
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  const current = pages.length ? pages[pages.length - 1].route : ''
  if (current !== 'pages/profile/profile') uni.switchTab({ url: '/pages/profile/profile', success: showSignInNotice })
  return false
}

export function openOwnGarden() {
  if (!pendingEntry) pendingEntry = (async () => {
    if (!accountState.user?.id || accountState.restoring) {
      try { await restoreSession() } catch { /* Never open an anonymous garden after a failed restore. */ }
    }
    if (!guardGardenAccess()) return false
    uni.navigateTo({ url: '/pages/herb-garden/garden' })
    return true
  })().finally(() => { pendingEntry = null })
  return pendingEntry
}
