export const CLINIC_AVATAR_FALLBACK = '/static/clinic/avatars.jpg'
let initialImage = CLINIC_AVATAR_FALLBACK
// #ifndef MP-WEIXIN
import hdAtlas from '../assets/clinic-avatars-hd.jpg'
initialImage = hdAtlas
// #endif
export const CLINIC_AVATAR_INITIAL = initialImage

// #ifdef MP-WEIXIN
export const CLINIC_AVATAR_FILENAME = 'avatars-78be5a6651e2d709aa4e3aa27dd078cff471e09c3e868b6e55aa91992b49b4c9.jpg'
export const CLINIC_AVATAR_URL = 'https://health.linkwise.site/app-assets/clinic/' + CLINIC_AVATAR_FILENAME
let pendingImage = null

/** Validate public artwork before promoting it to the account-independent cache. */
async function validAtlas(filesystem, file) {
 if (filesystem.statSync(file).size !== 160794) throw Error('Invalid portrait bytes')
 const image = await new Promise((resolve, reject) => uni.getImageInfo({ src: file, success: resolve, fail: reject }))
 if (image.width !== 720 || image.height !== 1296 || !['jpg', 'jpeg'].includes(image.type)) throw Error('Invalid portrait image')
}

async function wechatAtlas() {
 const filesystem = uni.getFileSystemManager()
 const cache = wx.env.USER_DATA_PATH + '/' + CLINIC_AVATAR_FILENAME
 try { await validAtlas(filesystem, cache); return cache } catch { /* Missing or invalid public-art cache is replaceable. */ }
 const result = await new Promise((resolve, reject) => uni.downloadFile({ url: CLINIC_AVATAR_URL, timeout: 10000, success: resolve, fail: reject }))
 if (result.statusCode !== 200 || !result.tempFilePath) throw Error('Portrait download unavailable')
 await validAtlas(filesystem, result.tempFilePath)
 try { filesystem.copyFileSync(result.tempFilePath, cache); return cache } catch { return result.tempFilePath }
}
// #endif

/** Keep first paint/offline play available; a later hall visit can retry failed loading. */
export function loadClinicAvatarImage() {
 // #ifdef MP-WEIXIN
 if (!pendingImage) pendingImage = wechatAtlas().catch(() => CLINIC_AVATAR_FALLBACK).finally(() => { pendingImage = null })
 return pendingImage
 // #endif
 // #ifndef MP-WEIXIN
 return Promise.resolve(CLINIC_AVATAR_INITIAL)
 // #endif
}
