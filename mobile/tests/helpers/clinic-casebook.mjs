import { readFile } from 'node:fs/promises'
export async function casebookComponent(options = {}, failedNavigation = false) {
 const source = await readFile(new URL('../../pages/casebook/casebook.vue', import.meta.url), 'utf8')
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import (?:ClinicFormulaShelf|AppMeta|CasebookPicture|MaterialProcessing|ClinicBirthContext)[^\n]*$/gm, line => 'const ' + line.trim().split(' ')[1] + ' = {}')
  .replace(/^\s*import \{ localeState[^\n]*$/m, "const localeState={current:'zh-CN'};const tr=(zh,en)=>localeState.current==='en-US'?en:zh;const syncPlatformLanguage=()=>{};")
  .replaceAll(/'\.\.\/\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../../common/' + path, import.meta.url).href))
 const calls = [], navigate = type => options => { calls.push({ type, ...options }); if (failedNavigation) options.fail?.(); else options.success?.() }
 globalThis.__clinicCaseReturnHarness = { getCurrentPages: () => [{}, {}], uni: {
  navigateTo: navigate('push'), redirectTo: navigate('replace'), navigateBack: navigate('back'), switchTab: navigate('tab'),
  pageScrollTo(options) { calls.push({ type: 'scroll', ...options }) }, showToast(options) { calls.push({ type: 'toast', ...options }) }, setClipboardData() {}
 } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const {uni,getCurrentPages}=globalThis.__clinicCaseReturnHarness;\n' + script + '\n//' + Math.random()).toString('base64'))
 delete globalThis.__clinicCaseReturnHarness
 const page = module.default.data(); page.$nextTick = callback => callback(); page.$refs = {}
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 module.default.onLoad.call(page, options)
 return { page, calls, module }
}
