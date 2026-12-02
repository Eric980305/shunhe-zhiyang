export function gardenAdAvailable(config) {
 let platform = 'web'
 // #ifdef MP-WEIXIN
 platform = 'weixin-mp'
 // #endif
 // #ifdef APP-PLUS
 platform = typeof plus !== 'undefined' && plus.os.name === 'iOS' ? 'iOS' : 'Android'
 // #endif
 return !!config?.enabled && config.platforms?.includes(platform) && typeof uni.createRewardedVideoAd === 'function'
}

// A completed client video never directly credits currency or energy.
export function watchGardenAd(config, owner, nonce) {
 if (!gardenAdAvailable(config)) return Promise.reject(new Error('广告暂未开通，体力会自然恢复。'))
 return new Promise((resolve, reject) => {
  let ad, settled = false
  const cleanup = () => { ad?.offClose?.(closed); ad?.offError?.(failed); ad?.destroy?.() }
  const finish = (error, completed) => { if (settled) return; settled = true; cleanup(); error ? reject(error) : resolve(completed) }
  const closed = event => finish(null, event?.isEnded === true)
  const failed = () => finish(new Error('广告暂时加载失败，请稍后再试。'))
  try {
   ad = uni.createRewardedVideoAd({ adpid: config.adpid, urlCallback: { userId: owner, extra: nonce } })
   ad.onClose(closed); ad.onError(failed)
   Promise.resolve(ad.load()).then(() => ad.show()).catch(failed)
  } catch { failed() }
 })
}
