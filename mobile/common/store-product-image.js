export const STORE_PRODUCT_FALLBACK = '/static/store/products-v3.jpg'
let initialImage = STORE_PRODUCT_FALLBACK
// #ifndef MP-WEIXIN
import hdAtlas from '../assets/store-products-hd.jpg'
initialImage = hdAtlas
// #endif
export const STORE_PRODUCT_INITIAL = initialImage

// #ifdef MP-WEIXIN
export const STORE_PRODUCT_FILENAME = 'products-1889be7646f7a19ba75300b222295447512db85fe8afb76d90be2542b7da5baa.jpg'
export const STORE_PRODUCT_URL = 'https://health.linkwise.site/app-assets/store/' + STORE_PRODUCT_FILENAME
let pendingImage = null
let sessionImage = null

async function validAtlas(filesystem, file) {
  if (filesystem.statSync(file).size !== 136536) throw Error('Invalid store image bytes')
  const image = await new Promise((resolve, reject) => uni.getImageInfo({ src: file, success: resolve, fail: reject }))
  if (image.width !== 1024 || image.height !== 1024 || !['jpg', 'jpeg'].includes(image.type)) throw Error('Invalid store image')
}

async function wechatAtlas(forceDownload) {
  const filesystem = uni.getFileSystemManager()
  const cache = wx.env.USER_DATA_PATH + '/' + STORE_PRODUCT_FILENAME
  if (!forceDownload) {
    for (const file of [...new Set([sessionImage, cache].filter(Boolean))]) {
      try { await validAtlas(filesystem, file); sessionImage = file; return file } catch { /* Replaceable public artwork only. */ }
    }
  }
  const result = await new Promise((resolve, reject) => uni.downloadFile({ url: STORE_PRODUCT_URL, timeout: 10000, success: resolve, fail: reject }))
  if (result.statusCode !== 200 || !result.tempFilePath) throw Error('Store image download unavailable')
  await validAtlas(filesystem, result.tempFilePath)
  try { filesystem.copyFileSync(result.tempFilePath, cache); sessionImage = cache } catch { sessionImage = result.tempFilePath }
  return sessionImage
}
// #endif

/** Same account-independent HD cache as clinic portraits; fallback stays usable. */
export function loadStoreProductImage(forceDownload = false) {
  // #ifdef MP-WEIXIN
  if (!pendingImage) pendingImage = wechatAtlas(forceDownload).catch(() => STORE_PRODUCT_FALLBACK).finally(() => { pendingImage = null })
  return pendingImage
  // #endif
  // #ifndef MP-WEIXIN
  return Promise.resolve(STORE_PRODUCT_INITIAL)
  // #endif
}
