import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const applicationId = 'site.linkwise.health'
const networkPermissions = ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE']
const allowedPermissions = new Set([
	...networkPermissions,
	`${applicationId}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`
])

/** Inspect the merged APK because native libraries can add permissions absent from source. */
export function checkAndroidPermissions(output) {
	if (!output.includes(`package: ${applicationId}\n`)) {
		throw new Error(`Expected the ${applicationId} APK permission report.`)
	}
	const permissions = [...new Set([...output.matchAll(/^uses-permission(?:-sdk-\d+)?: name='([^']+)'/gm)]
		.map(match => match[1]))]
	const unexpected = permissions.filter(name => !allowedPermissions.has(name))
	if (unexpected.length) throw new Error(`Unexpected APK permissions: ${unexpected.join(', ')}`)
	if (networkPermissions.some(name => !permissions.includes(name))) {
		throw new Error('APK is missing its required network permissions.')
	}
	return permissions
}

/** This product has no Mini Program hardware, background or third-party plugin capability. */
export function checkWechatPermissions(config) {
	if (!Array.isArray(config?.pages) || !config.pages.length) {
		throw new Error('Expected a compiled WeChat app.json with pages.')
	}
	for (const field of ['permission', 'requiredPrivateInfos', 'requiredBackgroundModes', 'plugins']) {
		const value = config[field]
		if (value == null) continue
		const arrayField = field === 'requiredPrivateInfos' || field === 'requiredBackgroundModes'
		if (arrayField ? !Array.isArray(value) || value.length :
			Array.isArray(value) || typeof value !== 'object' || Object.keys(value).length) {
			throw new Error(`Unexpected WeChat capability declaration: ${field}`)
		}
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		const [platform, path, aapt] = process.argv.slice(2)
		if (platform === 'android' && path && aapt) {
			const output = execFileSync(aapt, ['dump', 'permissions', path], { encoding: 'utf8' })
			console.log(`APK permissions verified: ${checkAndroidPermissions(output).join(', ')}`)
		} else if (platform === 'wechat' && path && !aapt) {
			checkWechatPermissions(JSON.parse(readFileSync(resolve(path, 'app.json'), 'utf8')))
			console.log('WeChat configuration verified: no private/background/plugin capabilities.')
		} else {
			throw new Error('Usage: node scripts/check-mobile-permissions.mjs android APK AAPT | wechat BUILD_DIR')
		}
	} catch (error) {
		console.error(error.message)
		process.exitCode = 1
	}
}
