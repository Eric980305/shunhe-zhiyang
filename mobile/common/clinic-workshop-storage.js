import { WORKSHOP_STORAGE_KEY, restoreWorkshop, freshWorkshop } from './clinic-workshop.js'
// Use explicit uni API calls: H5 compiles these to platform imports, whereas
// passing a bare `uni` object through another module leaves no H5 global.
export const platformStudyStorage = {
 getStorageSync: key => uni.getStorageSync(key),
 setStorageSync: (key, value) => uni.setStorageSync(key, value)
}
const LEGACY_OWNER_KEY = 'shunhe_clinic_workshop_legacy_owner_v1'
const validOwner = value => typeof value === 'string' && value.length > 0 && value.length <= 200
const binding = storage => { const value = storage.getStorageSync(LEGACY_OWNER_KEY); return validOwner(value) ? value : '' }
export const studyStorageKey = owner => owner ? WORKSHOP_STORAGE_KEY + ':account:' + encodeURIComponent(owner) : WORKSHOP_STORAGE_KEY
const guestKey = WORKSHOP_STORAGE_KEY + ':guest'

/** Preserve the old unscoped object; never silently assign it to every account. */
export function readStudyProgress(storage, owner = '') {
 const claimed = binding(storage)
 const key = owner ? studyStorageKey(owner) : claimed ? guestKey : WORKSHOP_STORAGE_KEY
 const raw = storage.getStorageSync(key)
 if (raw && typeof raw === 'object' && [1,2,3].includes(raw.version)) return { progress: restoreWorkshop(raw), key, needsImport: false }
 const legacy = storage.getStorageSync(WORKSHOP_STORAGE_KEY)
 if (owner && claimed === owner && legacy && typeof legacy === 'object') return { progress: restoreWorkshop(legacy), key, needsImport: false }
 const declined = storage.getStorageSync(studyStorageKey(owner) + ':legacy-declined') === true
 const needsImport = Boolean(owner && !claimed && !declined && legacy && typeof legacy === 'object' && [1,2,3].includes(legacy.version))
 return { progress: freshWorkshop(), key, needsImport }
}
export function saveStudyProgress(storage, owner, progress) {
 const key = owner ? studyStorageKey(owner) : binding(storage) ? guestKey : WORKSHOP_STORAGE_KEY
 storage.setStorageSync(key, progress)
}
export function importLegacyStudy(storage, owner) {
 if (!validOwner(owner)) throw Error('请先登录要归属的账号。')
 const claimed = binding(storage)
 if (claimed && claimed !== owner) throw Error('这份旧学习记录已归入另一账号。')
 const legacy = storage.getStorageSync(WORKSHOP_STORAGE_KEY)
 const progress = restoreWorkshop(legacy)
 // Bind before writing: if device storage fills up, only this owner can recover
 // the untouched original legacy object on the next attempt.
 storage.setStorageSync(LEGACY_OWNER_KEY, owner)
 saveStudyProgress(storage, owner, progress)
 return progress
}
export function declineLegacyStudy(storage, owner) { if (owner) storage.setStorageSync(studyStorageKey(owner) + ':legacy-declined', true) }
export const collectedForGarden = (storage, owner) => owner ? readStudyProgress(storage, owner).progress.collected : []

export function confirmLegacyStudy(storage, owner, showModal, english = false, isCurrent = () => true) {
 const current = readStudyProgress(storage, owner)
 if (!current.needsImport) return Promise.resolve(current.progress)
 return new Promise((resolve, reject) => showModal({
  title: english ? 'Keep your earlier learning' : '保留本机旧学习记录',
  content: english ? 'Assign the earlier learning on this device to the current account? Its answers and collections will be kept.' : '要把这台设备上的旧学习进度归入当前账号吗？原来的答题、收藏与修习值都会保留。',
  confirmText: english ? 'Import' : '归入此账号', cancelText: english ? 'Later' : '暂不导入',
  success(result) { if (!isCurrent()) { resolve(current.progress); return } try { if (result.confirm) resolve(importLegacyStudy(storage, owner)); else { declineLegacyStudy(storage, owner); resolve(current.progress) } } catch(error) { reject(error) } },
  fail() { resolve(current.progress) }
 }))
}
