import assert from 'node:assert/strict'
import test from 'node:test'
import { checkAndroidPermissions, checkWechatPermissions } from '../scripts/check-mobile-permissions.mjs'

const networkReport = `package: site.linkwise.health
uses-permission: name='android.permission.INTERNET'
uses-permission: name='android.permission.ACCESS_NETWORK_STATE'
permission: site.linkwise.health.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION
uses-permission: name='site.linkwise.health.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
`

test('APK gate retains network and AndroidX protection while rejecting sensitive or unknown permissions', () => {
	assert.equal(checkAndroidPermissions(networkReport).length, 3)
	for (const name of ['android.permission.CAMERA', 'android.permission.QUERY_ALL_PACKAGES', 'vendor.permission.NEW_CAPABILITY']) {
		assert.throws(() => checkAndroidPermissions(`${networkReport}uses-permission: name='${name}'\n`), /Unexpected APK permissions/)
	}
	assert.throws(() => checkAndroidPermissions(`${networkReport}uses-permission-sdk-23: name='android.permission.RECORD_AUDIO'\n`), /RECORD_AUDIO/)
})

test('APK gate fails closed for incomplete reports and a different application', () => {
	assert.throws(() => checkAndroidPermissions(''), /Expected/)
	assert.throws(() => checkAndroidPermissions(networkReport.replace('package: site.linkwise.health', 'package: other.app')), /Expected/)
	assert.throws(() => checkAndroidPermissions(networkReport.replace("uses-permission: name='android.permission.INTERNET'\n", '')), /missing/)
})

test('Mini Program gate rejects private scopes, background modes and plugins without affecting normal pages', () => {
	const pages = ['pages/index/index', 'pages/profile/profile']
	checkWechatPermissions({ pages, window: {}, permission: {}, requiredPrivateInfos: [] })
	for (const declaration of [
		{ permission: { 'scope.userLocation': { desc: 'Unexpected location' } } },
		{ requiredPrivateInfos: ['getLocation'] },
		{ requiredBackgroundModes: ['audio'] },
		{ plugins: { unused: { version: '1.0.0', provider: 'test' } } },
		{ permission: true },
		{ requiredPrivateInfos: '' },
		{ requiredBackgroundModes: {} },
		{ plugins: [] }
	]) assert.throws(() => checkWechatPermissions({ pages, ...declaration }), /Unexpected WeChat/)
	assert.throws(() => checkWechatPermissions({}), /compiled/)
	assert.throws(() => checkWechatPermissions(null), /compiled/)
})
