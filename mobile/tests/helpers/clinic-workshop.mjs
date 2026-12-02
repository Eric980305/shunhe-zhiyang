import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
export async function workshopComponent(stored, unavailable = false, confirm = true, failedNavigation = false) {
 const source = await readFile(new URL('../../components/ClinicWorkshop.vue', import.meta.url), 'utf8')
 const calls = []; let saved = stored
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import \{ openOwnGarden \}[^\n]*$/m, "const openOwnGarden = () => uni.navigateTo({ url: '/pages/herb-garden/garden' })")
  .replace(/^\s*import ClinicFormulaShelf[^\n]*$/m, 'const ClinicFormulaShelf = {}')
  .replace(/^\s*import \{ accountState \}[^\n]*$/m, 'const accountState = { user: null }')
  .replace('confirmLegacyStudy, platformStudyStorage }', 'confirmLegacyStudy }')
  .replace(/^\s*import AppMeta[^\n]*$/m, 'const AppMeta = {}')
  .replace(/^\s*import AppIcon[^\n]*$/m, 'const AppIcon = {}')
  .replace(/^\s*import ClinicBirthContext[^\n]*$/m, 'const ClinicBirthContext = {}')
  .replace(/^\s*import \{ CLINIC_AVATAR_INITIAL[^\n]*$/m, "const CLINIC_AVATAR_INITIAL='/static/clinic/avatars.jpg';const CLINIC_AVATAR_FALLBACK=CLINIC_AVATAR_INITIAL;const loadClinicAvatarImage=async()=>CLINIC_AVATAR_INITIAL;")
  .replace(/^\s*import \{ localeState[^\n]*$/m, "const localeState={current:'zh-CN'};const tr=(zh,en)=>localeState.current==='en-US'?en:zh;")
  .replaceAll(/'\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../../common/' + path, import.meta.url).href))
 const query = { in() { return this }, select(selector) { assert.ok(selector === '.answer-feedback' || /^#encounter-[a-z]+$/.test(selector)); return this }, boundingClientRect() { return this }, selectViewport() { return this }, scrollOffset() { return this }, exec(callback) { callback([{ top: 500 }, { scrollTop: 0 }]) } }
 globalThis.__clinicRetryHarness = { uni: { getStorageSync() { if (unavailable) throw Error('Unavailable'); return saved }, setStorageSync(key, value) { assert.equal(key, 'shunhe_clinic_workshop_v1'); if (unavailable) throw Error('Unavailable'); saved = structuredClone(value) }, showModal(options) { if (typeof confirm === 'function') confirm(options); else options.success({ confirm }) }, pageScrollTo(options) { calls.push({ scroll: options }) }, createSelectorQuery() { calls.push({ selectorQuery: true }); return query }, navigateTo(options) { calls.push({ navigate: options.url, options }); if (typeof failedNavigation === 'function') failedNavigation(options); else if (failedNavigation) options.fail?.(); else options.success?.() }, setClipboardData(options) { calls.push(options); options.success() }, showToast() {} } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const {uni}=globalThis.__clinicRetryHarness;const platformStudyStorage=uni;\n' + script + '\nexport const locale=v=>localeState.current=v;\n//' + Math.random()).toString('base64'))
 delete globalThis.__clinicRetryHarness
 const page = module.default.data()
 page.$nextTick = callback => callback()
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 module.default.mounted.call(page)
 return { page, module, calls, saved: () => saved }
}

