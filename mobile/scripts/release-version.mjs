import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Read uni-app's commented JSON without stripping comment markers inside strings. */
export function readReleaseVersion(source) {
	const json = source.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
		token => token.startsWith('"') ? token : ' ')
	let manifest
	try {
		manifest = JSON.parse(json)
	} catch {
		throw new Error('manifest.json must contain valid JSON with optional comments.')
	}
	const name = manifest?.versionName
	const code = Number(manifest?.versionCode)
	if (typeof name !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(name)) {
		throw new Error('versionName must use the numeric major.minor.patch format.')
	}
	if (!/^[1-9]\d*$/.test(String(manifest?.versionCode)) || !Number.isSafeInteger(code) || code > 2100000000) {
		throw new Error('versionCode must be an integer between 1 and 2100000000.')
	}
	return { name, code }
}

/** Keep native host versions derived from the manifest before exporting App resources. */
export function syncNativeVersions(projectDir, version) {
	const android = 'native/android/Android-SDK@5.24.82669_20260813/HBuilder-HelloUniApp/app/build.gradle'
	const ios = 'native/ios/SDK/HBuilder-Hello/HBuilder-Hello.xcodeproj/project.pbxproj'
	const fields = [
		[android, [
			[/^([ \t]*versionCode[ \t]+)\d+([ \t]*\r?)$/gm, String(version.code), 1],
			[/^([ \t]*versionName[ \t]+)"[^"\r\n]+"([ \t]*\r?)$/gm, `"${version.name}"`, 1]
		]],
		[ios, [
			[/^([ \t]*CURRENT_PROJECT_VERSION = )[^;\r\n]+(;[ \t]*\r?)$/gm, String(version.code), 2],
			[/^([ \t]*MARKETING_VERSION = )[^;\r\n]+(;[ \t]*\r?)$/gm, version.name, 2]
		]]
	]
	// Validate every destination before writing; a changed SDK layout must fail clearly.
	const changes = fields.map(([relative, replacements]) => {
		const path = resolve(projectDir, relative)
		const original = readFileSync(path, 'utf8')
		let updated = original
		for (const [pattern, value, count] of replacements) {
			if ([...updated.matchAll(pattern)].length !== count) {
				throw new Error(`Unexpected native version fields in ${relative}.`)
			}
			updated = updated.replace(pattern, (_, prefix, suffix) => `${prefix}${value}${suffix}`)
		}
		return { path, original, updated }
	})
	for (const { path, original, updated } of changes) {
		if (original !== updated) writeFileSync(path, updated)
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		const projectDir = fileURLToPath(new URL('../', import.meta.url))
		const version = readReleaseVersion(readFileSync(resolve(projectDir, 'manifest.json'), 'utf8'))
		if (process.argv[2] === '--sync') syncNativeVersions(projectDir, version)
		else if (process.argv[2]) throw new Error('Usage: node scripts/release-version.mjs [--sync]')
		console.log(`${version.name} ${version.code}`)
	} catch (error) {
		console.error(error.message)
		process.exitCode = 1
	}
}
