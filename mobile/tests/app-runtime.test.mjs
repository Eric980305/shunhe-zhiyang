import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkAndroidRuntime, runtimeVersion, verifyRuntime } from '../scripts/check-app-runtime.mjs'

const manifest = { plus: { 'uni-app': { compilerVersion: '5.26' } } }
const framework = version => `//${JSON.stringify({ version, encode: 'base64' })}\nruntime payload`

test('actual APK gate catches the shipped 5.26/5.24 mismatch and accepts a matched pair', () => {
	const dir = mkdtempSync(join(tmpdir(), 'wellness-runtime-'))
	try {
		mkdirSync(join(dir, 'assets/apps/__UNI__E79D76D/www'), { recursive: true })
		writeFileSync(join(dir, 'assets/apps/__UNI__E79D76D/www/manifest.json'), JSON.stringify(manifest))
		for (const version of ['5.24', '5.26']) {
			for (const name of ['uni-jsframework-vue3.js', 'uni-jsframework.js']) {
				writeFileSync(join(dir, 'assets', name), framework(version))
			}
			const apk = join(dir, `${version}.apk`)
			execFileSync('zip', ['-qr', apk, 'assets'], { cwd: dir })
			if (version === '5.24') assert.throws(() => checkAndroidRuntime(apk), /compiler 5\.26, native runtime 5\.24/)
			else assert.equal(checkAndroidRuntime(apk), '5.26')
		}
		rmSync(join(dir, 'assets/uni-jsframework.js'))
		execFileSync('zip', ['-qr', join(dir, 'incomplete.apk'), 'assets'], { cwd: dir })
		assert.throws(() => checkAndroidRuntime(join(dir, 'incomplete.apk')), /Missing or unreadable/)
	} finally { rmSync(dir, { recursive: true, force: true }) }
})

test('runtime gate fails closed for missing/malformed versions and mixed frameworks', () => {
	for (const source of ['', '//{}', '//broken', '//{"version":5.24}', '//{"version":"5.24-preview"}']) {
		assert.throws(() => runtimeVersion(source), /invalid native runtime/)
	}
	assert.throws(() => verifyRuntime({ plus: { compilerVersion: 3 } }, []), /invalid exported/)
	assert.throws(() => verifyRuntime(manifest, []), /Incomplete/)
	assert.throws(() => verifyRuntime(manifest, [framework('5.26'), framework('5.24')]), /mismatch/)
})
