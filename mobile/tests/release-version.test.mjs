import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { readReleaseVersion, syncNativeVersions } from '../scripts/release-version.mjs'

test('Release input supports comments and rejects invalid native versions', () => {
	assert.deepEqual(readReleaseVersion(`{
		/* Release metadata */ "versionName": "1.1.0", // Native version
		"versionCode": "101", "url": "https://health.linkwise.site/api/v1"
	}`), { name: '1.1.0', code: 101 })
	for (const values of [
		{ versionName: '1.1', versionCode: '101' },
		{ versionName: '1.1.0', versionCode: '0' },
		{ versionName: '1.1.0', versionCode: '101.5' },
		{ versionName: '1.1.0', versionCode: '2100000001' }
	]) assert.throws(() => readReleaseVersion(JSON.stringify(values)))
	assert.throws(() => readReleaseVersion('{'), /valid JSON/)
})

test('Native synchronization preserves identity/dependencies and rejects incomplete hosts before writing', () => {
	const root = mkdtempSync(join(tmpdir(), 'wellness-version-'))
	const android = join(root, 'native/android/Android-SDK@5.24.82669_20260813/HBuilder-HelloUniApp/app/build.gradle')
	const ios = join(root, 'native/ios/SDK/HBuilder-Hello/HBuilder-Hello.xcodeproj/project.pbxproj')
	try {
		for (const path of [android, ios]) mkdirSync(dirname(path), { recursive: true })
		const oldAndroid = '    applicationId "site.linkwise.health"\r\n    versionCode 100\r\n    versionName "1.0.0"\r\nimplementation "dependency:1.0.0"\r\n'
		writeFileSync(android, oldAndroid)
		writeFileSync(ios, '    CURRENT_PROJECT_VERSION = 100;\n    MARKETING_VERSION = 1.0.0;\n')
		assert.throws(() => syncNativeVersions(root, { name: '1.1.0', code: 101 }), /Unexpected native/)
		assert.equal(readFileSync(android, 'utf8'), oldAndroid)
		writeFileSync(ios, readFileSync(ios, 'utf8').repeat(2))
		syncNativeVersions(root, { name: '1.1.0', code: 101 })
		assert.equal(readFileSync(android, 'utf8'), oldAndroid.replace('versionCode 100', 'versionCode 101').replace('versionName "1.0.0"', 'versionName "1.1.0"'))
		assert.equal((readFileSync(ios, 'utf8').match(/MARKETING_VERSION = 1\.1\.0;/g) || []).length, 2)
		assert.equal((readFileSync(ios, 'utf8').match(/CURRENT_PROJECT_VERSION = 101;/g) || []).length, 2)
	} finally {
		rmSync(root, { recursive: true, force: true })
	}
})
