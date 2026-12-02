import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appId = '__UNI__E79D76D'
const frameworks = ['uni-jsframework-vue3.js', 'uni-jsframework.js']

function readEntry(archive, entry) {
	try {
		return execFileSync('unzip', ['-p', resolve(archive), entry], {
			encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']
		})
	} catch {
		throw new Error(`Missing or unreadable runtime entry: ${entry}`)
	}
}

/** Read the SDK's own framework header, which drives the startup version check. */
export function runtimeVersion(source) {
	try {
		const header = source.split(/\r?\n/, 1)[0]
		const version = header.startsWith('//') && JSON.parse(header.slice(2)).version
		if (typeof version === 'string' && /^\d+\.\d+(?:\.\d+)?$/.test(version)) return version
	} catch { /* A malformed header must fail closed. */ }
	throw new Error('Missing or invalid native runtime version header.')
}

export function verifyRuntime(manifest, sources) {
	const compiler = manifest?.plus?.['uni-app']?.compilerVersion
	if (typeof compiler !== 'string' || !/^\d+\.\d+(?:\.\d+)?$/.test(compiler)) {
		throw new Error('Missing or invalid exported uni-app compiler version.')
	}
	if (sources.length !== frameworks.length) throw new Error('Incomplete native runtime frameworks.')
	for (const source of sources) {
		const runtime = runtimeVersion(source)
		if (compiler !== runtime) {
			throw new Error(`Compiler/runtime mismatch: compiler ${compiler}, native runtime ${runtime}. Rebuild with matching tools.`)
		}
	}
	return compiler
}

export function checkAndroidRuntime(apk) {
	const manifest = JSON.parse(readEntry(apk, `assets/apps/${appId}/www/manifest.json`))
	return verifyRuntime(manifest, frameworks.map(name => readEntry(apk, `assets/${name}`)))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		const [mode, path, sdk] = process.argv.slice(2)
		let version
		if (mode === 'android' && path && !sdk) version = checkAndroidRuntime(path)
		else if ((mode === 'aar' || mode === 'ios') && path && sdk) {
			const manifest = JSON.parse(readFileSync(resolve(path, 'manifest.json'), 'utf8'))
			version = verifyRuntime(manifest, frameworks.map(name => mode === 'aar'
				? readEntry(sdk, `assets/${name}`) : readFileSync(resolve(sdk, name), 'utf8')))
		} else throw new Error('Usage: check-app-runtime.mjs android APK | aar WWW AAR | ios WWW SDK_BUNDLES')
		console.log(`App compiler and native runtime verified: ${version}`)
	} catch (error) {
		console.error(error.message)
		process.exitCode = 1
	}
}
