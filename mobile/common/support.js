import { request, ApiError } from './api.js'

export function validSupportPhone(value) { return typeof value === 'string' && /^\+?\d{5,20}$/.test(value) ? value : '' }
export async function supportInfo() {
	const result = await request('/support/info', { authenticated: false })
	if (!result || typeof result.enabled !== 'boolean' || typeof result.name !== 'string' || typeof result.phoneNumber !== 'string') throw new ApiError('Invalid support information.')
	return { enabled: result.enabled, name: result.name, phoneNumber: validSupportPhone(result.phoneNumber) }
}
export async function supportUnread() {
	const result = await request('/support/status')
	if (!Number.isSafeInteger(result?.unreadCount) || result.unreadCount < 0) throw new ApiError('Invalid unread count.')
	return result.unreadCount
}

/** Android ACTION_DIAL opens the dialer without a phone-call permission. */
export function callSupport(value) {
	const phone = validSupportPhone(value)
	if (!phone) return Promise.reject(new ApiError('Invalid support phone number.'))
	return new Promise((resolve, reject) => {
		// #ifdef APP-PLUS
		if (typeof plus !== 'undefined') {
			try {
				if (plus.os.name === 'Android') {
					const Intent = plus.android.importClass('android.content.Intent')
					const Uri = plus.android.importClass('android.net.Uri')
					const intent = new Intent(Intent.ACTION_DIAL, Uri.parse(`tel:${phone}`))
					plus.android.runtimeMainActivity().startActivity(intent)
					resolve(); return
				}
				plus.runtime.openURL(`tel:${phone}`, reject); resolve(); return
			} catch { reject(new ApiError('Unable to open the phone dialer.')); return }
		}
		// #endif
		uni.makePhoneCall({ phoneNumber: phone, success: resolve, fail: reject })
	})
}
