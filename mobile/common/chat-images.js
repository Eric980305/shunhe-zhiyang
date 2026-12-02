/** Image selection stays local until the user sends the consultation. */
export const CHAT_IMAGE_LIMIT = 3
export const CHAT_IMAGE_BYTES = 8 * 1024 * 1024

export function chooseChatImages(count, source = 'album') {
 count = Math.max(1, Math.min(CHAT_IMAGE_LIMIT, Number(count) || 1))
 if (!['camera', 'album'].includes(source)) return Promise.reject(new Error('Unknown image source.'))
 if (source === 'camera') count = 1
 return new Promise((resolve, reject) => {
  const fail = error => {
   if (error?.code === -2 || /cancel|取消/i.test(error?.errMsg || error?.message || '')) { resolve([]); return }
   reject(new Error('未能选择图片，请重试。 / Unable to choose images.'))
  }
  const accept = result => {
   const files = result.tempFiles || (result.tempFilePaths || []).map(path => ({ path }))
   const selected = files.slice(0, count).map(file => ({ path: file.tempFilePath || file.path, size: file.size || 0 }))
   if (selected.some(file => typeof file.path !== 'string' || !file.path || file.size > CHAT_IMAGE_BYTES)) { reject(new Error('单张图片需小于8MB，请裁剪后重试。 / Each image must be at most8MB.')); return }
   resolve(selected)
  }
  // #ifdef APP-PLUS
  // The distributed host has Native.js, but no optional Camera/Gallery modules.
  if (typeof plus !== 'undefined' && plus.os.name === 'Android') {
   chooseAndroidImages(count, source).then(resolve, fail)
   return
  }
  // #endif
  // #ifdef MP-WEIXIN
  uni.chooseMedia({ count, mediaType: ['image'], sourceType: [source], sizeType: ['compressed'], success: accept, fail })
  return
  // #endif
  // #ifndef MP-WEIXIN
  uni.chooseImage({ count, sizeType: ['compressed'], sourceType: [source], success: accept, fail })
  // #endif
 })
}

// #ifdef APP-PLUS
let androidPickerActive = false
let androidPickerSequence = 0

/** System-only photo access; no broad album/storage or CAMERA permission. */
function chooseAndroidImages(count, source) {
 if (androidPickerActive) return Promise.reject(new Error('An image picker is already open.'))
 androidPickerActive = true
 return new Promise((resolve, reject) => {
  let main, previous, handler, photoFile, photoUri, finished = false, processing = false
  const invoke = (object, method, ...args) => plus.android.invoke(object, method, ...args)
  const removePhoto = () => { if (photoFile) { try { invoke(photoFile, 'delete') } catch {} } }
  const finish = (error, files = []) => {
   if (finished) return
   finished = true; androidPickerActive = false
   if (main && handler && main.onActivityResult === handler) main.onActivityResult = previous
   if (photoUri) { try { invoke(main, 'revokeUriPermission', photoUri, 3) } catch {} }
   if (error || !files.length) removePhoto()
   if (error) reject(error); else resolve(files)
  }
  try {
   main = plus.android.runtimeMainActivity()
   const Intent = plus.android.importClass('android.content.Intent')
   const requestCode = 0x4c00 + (++androidPickerSequence % 128)
   previous = main.onActivityResult
   handler = (code, result, data) => {
    if (Number(code) !== requestCode) { if (typeof previous === 'function') previous.call(main, code, result, data); return }
    if (finished || processing) return
    if (Number(result) === 0) { finish(null); return }
    if (Number(result) !== -1) { finish(new Error('Image selection failed.')); return }
    processing = true
    if (main.onActivityResult === handler) main.onActivityResult = previous
    // Leave the native callback immediately; decoding/compression is asynchronous.
    Promise.resolve().then(async () => {
     const paths = []
     if (source === 'camera') paths.push('file://' + invoke(photoFile, 'getAbsolutePath'))
     else if (data) {
      const clips = invoke(data, 'getClipData')
      if (clips) for (let index = 0; index < Math.min(count, invoke(clips, 'getItemCount')); index++) paths.push(String(invoke(invoke(invoke(clips, 'getItemAt', index), 'getUri'), 'toString')))
      else { const uri = invoke(data, 'getData'); if (uri) paths.push(String(invoke(uri, 'toString'))) }
     }
     if (!paths.length) throw new Error('No image returned.')
     const images = []
     try {
      for (const path of [...new Set(paths)].slice(0, count)) {
       const info = await new Promise((yes, no) => uni.getImageInfo({ src: path, success: yes, fail: no }))
       let prepared = source === 'camera' ? path : (info.path || path), temporary = source === 'camera'
       if (Math.max(info.width || 0, info.height || 0) > 3072) {
        const scale = 3072 / Math.max(info.width, info.height)
        const compressed = await new Promise((yes, no) => uni.compressImage({ src: prepared, quality: 90, compressedWidth: Math.round(info.width * scale), compressedHeight: Math.round(info.height * scale), success: yes, fail: no }))
        prepared = compressed.tempFilePath; temporary = true
        if (source === 'camera' && prepared !== path) removePhoto()
       }
       images.push({ path: prepared, size: 0, ...(temporary ? { temporary: true } : {}) })
      }
      finish(null, images)
     } catch (error) { discardChatImageTemps(images.filter(image => image.temporary).map(image => image.path)); throw error }
    }).catch(error => finish(error))
   }
   main.onActivityResult = handler
   if (source === 'camera') {
    const File = plus.android.importClass('java.io.File')
    photoFile = invoke(File, 'createTempFile', 'consultation-', '.jpg', invoke(main, 'getExternalCacheDir') || invoke(main, 'getCacheDir'))
    const Provider = plus.android.importClass('androidx.core.content.FileProvider')
    photoUri = invoke(Provider, 'getUriForFile', main, invoke(main, 'getPackageName') + '.dc.fileprovider', photoFile)
    const intent = new Intent('android.media.action.IMAGE_CAPTURE')
    invoke(intent, 'putExtra', 'output', photoUri)
    invoke(intent, 'addFlags', 3)
    const ClipData = plus.android.importClass('android.content.ClipData')
    invoke(intent, 'setClipData', invoke(ClipData, 'newRawUri', 'consultation-photo', photoUri))
    invoke(main, 'startActivityForResult', intent, requestCode)
   } else {
    const intent = new Intent('android.provider.action.PICK_IMAGES')
    invoke(intent, 'setType', 'image/*')
    if (count > 1) invoke(intent, 'putExtra', 'android.provider.extra.PICK_IMAGES_MAX', count)
    try { invoke(main, 'startActivityForResult', intent, requestCode) }
    catch {
     const fallback = new Intent('android.intent.action.GET_CONTENT')
     invoke(fallback, 'setType', 'image/*'); invoke(fallback, 'addCategory', 'android.intent.category.OPENABLE')
     invoke(fallback, 'putExtra', 'android.intent.extra.ALLOW_MULTIPLE', count > 1)
     invoke(fallback, 'addFlags', 1)
     invoke(main, 'startActivityForResult', fallback, requestCode)
    }
   }
  } catch (error) { finish(error) }
 })
}
// #endif

/** Only private downloads and explicitly owned temporary copies, never original album files. */
export function discardChatImageTemps(paths) {
 for (const path of new Set(paths.filter(value => typeof value === 'string' && value))) {
  // #ifdef H5
  if (path.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL(path)
  // #endif
  // #ifdef MP-WEIXIN
  try { uni.getFileSystemManager().unlink({ filePath: path, fail() {} }) } catch { /* Temporary cache cleanup is best effort. */ }
  // #endif
  // #ifdef APP-PLUS
  if (typeof plus !== 'undefined' && /^(_doc\/|_downloads\/|file:)/.test(path)) plus.io.resolveLocalFileSystemURL(path, entry => entry.remove(() => {}, () => {}), () => {})
  // #endif
 }
}
