import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { CASEBOOK_DOSE_GUIDE, casebookDoseSummary, CASEBOOK_PROCESSING_GUIDE, CASEBOOK_TOPICS, CASEBOOK_PATTERNS, CASEBOOK_CONSTITUTIONS, CASEBOOK_READINGS, findCasebookReadings, casebookReference, casebookProportions, casebookRoute } from '../common/clinic-casebook.js'
import { casebookDecoction, DECOCTION_REFERENCES } from '../common/clinic-decoction.js'
import { materialProcessing, followupProcessing, processingReferenceText, processingTiming, PROCESSING_TIMING_REFERENCES, PROCESSING_INTRO, PROCESSING_BOUNDARY, PROCESSING_REFERENCE, PROCESSING_METHODS } from '../common/clinic-material-processing.js'
import { CLINIC_HERBS } from '../common/clinic-herbs.js'

const byId = id => CASEBOOK_READINGS.find(item => item.id === id)
// Independently transcribed initial-prescription facts from the linked primary records.
const originalAmounts = {
 'fullness-20250307': '木香:6 砂仁:6 党参:15 生白术:30 茯苓:15 半夏:9 陈皮:10 厚朴:10 苍术:10 藿香:10 海螵蛸:15 炮姜:6 甘草:5',
 'insomnia-20180308': '柴胡:10 当归:12 白芍:15 茯苓:12 白术:12 薄荷:3 甘草:6 厚朴:10 枳壳:12 陈皮:12 远志:6 炒山药:20',
 'insomnia-20130823': '黄连:6 枳实:10 淡竹茹:15 生甘草:3 茯苓:15 陈皮:10 法夏:10 女贞子:15 旱莲草:15 肉桂:2 夜交藤:15 谷芽:20 麦芽:20 生姜:2 红枣:3 合欢皮:15 荞麦花粉:3',
 'dizziness-20181120': '黄芪:15 炒白术:15 党参:15 当归:12 甘草:3 茯苓:15 远志:6 木香:12 山茱萸:15 川芎:15 钩藤:15 天麻:15',
 'dryness-20160927': '黄芪:15 白术:15 茯苓:20 沙参:20 麦冬:20 石斛:20 玉竹:15 黄精:20 天花粉:15 枸杞子:20 川芎:15 香附:20 甘草:15',
 'eczema-20111110': '黄芪:20 当归:20 陈皮:15 升麻:10 白术:10 党参:10 柴胡:10 地肤子:10 白鲜皮:10 苦参:10 土茯苓:10 酸枣仁:20 远志:10 甘草:6',
 'diarrhea-202205': '黄连:10 党参:15 白术:10 干姜:10 炙甘草:5 茯苓:15 炒扁豆:15 芡实:15 薏苡仁:30 藿香:10 防风:10',
 'dysmenorrhea-20230715': '小茴香:6 干姜:6 肉桂:3 当归:15 川芎:10 蒲黄:10 五灵脂:10 乌药:10 艾叶:6'
}

test('All eight selected patients have complete source-backed bilingual clinical paths', () => {
 assert.equal(CASEBOOK_READINGS.length, 8); assert.equal(CASEBOOK_PATTERNS.length, 8)
 assert.equal(new Set(CASEBOOK_READINGS.map(item => item.id)).size, 8)
 for (const topic of CASEBOOK_TOPICS) assert.ok(CASEBOOK_READINGS.some(item => item.topic === topic.id))
 for (const pattern of CASEBOOK_PATTERNS) {
  assert.ok(findCasebookReadings('', 'all', pattern.id).length)
  assert.ok(pattern.references.every(item => item.url.startsWith('https://')))
 }
 for (const reading of CASEBOOK_READINGS) {
  for (const item of [...reading.processingDetails, ...reading.decoctionNotes]) {
   for (const copy of [item.name, item.meaning, item.purpose, item.phase].filter(Boolean)) {
    assert.ok(copy.zh.length > 1 && copy.en.length > 4)
    assert.doesNotMatch(copy.en, /[\u4e00-\u9fff]/)
   }
  }
  for (const key of ['title', 'patient', 'diagnosis', 'teaser', 'summary', 'examination', 'reasoning', 'principle', 'formula', 'compatibility', 'processing', 'administration']) {
   assert.ok(reading[key].zh.length > 2 && reading[key].en.length > 5, reading.id + ':' + key)
   assert.doesNotMatch(reading[key].zh, /未公开|不能移用|未载具体方名|未列完整药味/)
  }
  assert.ok(reading.followups.length > 0)
  assert.ok(reading.prescription.every(item => Number.isSafeInteger(item.amount) && item.amount > 0 && item.name.zh && item.name.en && ['g', 'slice', 'fruit'].includes(item.unit)))
  assert.ok(reading.herbIds.every(id => CLINIC_HERBS.some(herb => herb.id === id)))
  for (const locale of ['zh-CN', 'en-US']) {
   const ref = casebookReference(reading, locale)
   assert.ok(ref.includes(reading.source.url)); assert.ok(ref.includes(reading.source.date)); assert.ok(ref.includes(reading.source.published))
  }
 }
})

test('Every initial herb and amount matches its independently transcribed original list', () => {
 for (const [id, values] of Object.entries(originalAmounts)) {
  const expected = Object.fromEntries(values.split(' ').map(value => { const [name, amount] = value.split(':'); return [name, Number(amount)] }))
  assert.deepEqual(Object.fromEntries(byId(id).prescription.map(item => [item.name.zh, item.amount])), expected, id)
 }
 assert.equal(byId('fullness-20250307').prescription.filter(item => item.instruction.zh === '后下').length, 2)
 assert.equal(byId('dysmenorrhea-20230715').prescription.filter(item => item.instruction.zh === '包煎').length, 2)
 assert.equal(byId('insomnia-20130823').prescription.find(item => item.name.zh === '生姜').unit, 'slice')
 assert.equal(byId('insomnia-20130823').prescription.find(item => item.name.zh === '红枣').unit, 'fruit')
 assert.equal(byId('dryness-20160927').separate[0].amount, 3)
 assert.ok(!byId('dryness-20160927').prescription.some(item => item.name.zh === '三七粉'))
})

test('Clinical fidelity preserves partial outcomes, co-treatment, later forms and source precision', () => {
 assert.match(CASEBOOK_PROCESSING_GUIDE.definition.zh, /配药前/)
 assert.match(CASEBOOK_PROCESSING_GUIDE.purpose.zh, /作用侧重/)
 assert.ok(CASEBOOK_PROCESSING_GUIDE.references.every(item => item.url.startsWith('https://')))
 assert.equal(byId('diarrhea-202205').processingDetails.length, 3)
 assert.match(byId('diarrhea-202205').processingDetails[2].phase.zh, /三诊/)
 assert.equal(byId('dysmenorrhea-20230715').processingDetails.length, 0)
 assert.equal(byId('dysmenorrhea-20230715').decoctionNotes.length, 2)
 assert.match(byId('dryness-20160927').followups[0].text.zh, /略有好转，仍口干/)
 assert.match(byId('dizziness-20181120').administration.zh, /继续既有恩替卡韦/)
 assert.equal(byId('diarrhea-202205').source.date, '2022-05')
 assert.match(byId('insomnia-20180308').followups[1].text.zh, /醋北柴胡10g/)
 assert.equal(byId('insomnia-20180308').prescription[0].name.zh, '柴胡')
 assert.equal(byId('fullness-20250307').prescription.at(-1).name.zh, '甘草')
 assert.ok(!byId('eczema-20111110').prescription.some(item => item.name.zh.includes('扁豆')))
 assert.match(byId('eczema-20111110').followups[0].text.zh, /炒扁豆10g/)
})

test('Proportions reduce gram amounts only, preserving non-gram and separate administration', () => {
 assert.equal(casebookProportions(byId('dryness-20160927')).gramsPerPart, 5)
 assert.deepEqual(casebookProportions(byId('dryness-20160927')).parts, [3, 3, 4, 4, 4, 4, 3, 4, 3, 4, 3, 4, 3])
 assert.equal(casebookProportions(byId('dizziness-20181120')).gramsPerPart, 3)
 assert.deepEqual(casebookProportions(byId('diarrhea-202205')).parts, [2, 3, 2, 2, 1, 3, 3, 3, 6, 2, 2])
 const sleep = byId('insomnia-20130823'), parts = casebookProportions(sleep)
 assert.equal(parts.parts[sleep.prescription.findIndex(item => item.unit === 'slice')], null)
 assert.equal(parts.parts[sleep.prescription.findIndex(item => item.unit === 'fruit')], null)
})

test('Literal bilingual search covers herbs, formulas, colloquial patterns and exact source IDs', () => {
 assert.equal(findCasebookReadings().length, 8)
 assert.deepEqual(findCasebookReadings('结郁型').map(item => item.id), ['insomnia-20180308'])
 assert.deepEqual(findCasebookReadings('Sjögren').map(item => item.id), ['dryness-20160927'])
 assert.deepEqual(findCasebookReadings('fullness-20250307').map(item => item.id), ['fullness-20250307'])
 assert.equal(findCasebookReadings('XIAO YAO').length, 1)
 assert.equal(findCasebookReadings('麦冬', 'sleep').length, 0)
 assert.equal(findCasebookReadings('', '__proto__').length, 0)
 assert.equal(findCasebookReadings('', 'all', '__proto__').length, 0)
 assert.equal(findCasebookReadings('<script>not a case</script>').length, 0)
})

test('Eight constitution characters link related encounter findings without relabeling patients or inventing allergy cases', async () => {
 assert.deepEqual(CASEBOOK_CONSTITUTIONS.map(item => item.name.zh), ['气虚质', '阳虚质', '阴虚质', '痰湿质', '湿热质', '血瘀质', '气郁质', '特禀质'])
 const expected = {
  'qi-deficiency': ['fullness-20250307', 'dizziness-20181120', 'dryness-20160927', 'eczema-20111110'],
  'yang-deficiency': ['diarrhea-202205', 'dysmenorrhea-20230715'],
  'yin-deficiency': ['dryness-20160927'], 'phlegm-dampness': ['fullness-20250307'],
  'damp-heat': ['insomnia-20130823', 'diarrhea-202205'], 'blood-stasis': ['dysmenorrhea-20230715'],
  'qi-stagnation': ['insomnia-20180308'], special: []
 }
 const images = []
 for (const item of CASEBOOK_CONSTITUTIONS) {
  assert.deepEqual(findCasebookReadings('', 'all', 'all', item.id).map(reading => reading.id), expected[item.id])
  for (const key of ['name', 'note', 'background', 'clues', 'portraitAlt']) assert.ok(item[key].zh && item[key].en)
  assert.match(item.clues.zh, /原案未作相应体质判定/)
  assert.ok(item.references.every(reference => reference.url.startsWith('https://')))
  // WeChat's upload whitelist omits WebP even when the local simulator decodes it.
  assert.match(item.image, /^\/static\/clinic\/constitutions\/[a-z-]+\.jpg$/)
  const bytes = await readFile(new URL('..' + item.image, import.meta.url))
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff')
  images.push(bytes.toString('base64'))
 }
 assert.equal(new Set(images).size, 8)
 assert.deepEqual(findCasebookReadings('', 'skin', 'all', 'damp-heat'), [])
 assert.deepEqual(findCasebookReadings('', 'all', 'all', '__proto__'), [])
 assert.deepEqual(findCasebookReadings('气虚质').map(item => item.id), expected['qi-deficiency'])
 assert.ok(CASEBOOK_READINGS.every(item => !('constitutionId' in item)))
})

async function casebook(locale = 'zh-CN', clipboardFailure = false, options = {}, stackDepth = 2) {
 const source = await readFile(new URL('../pages/casebook/casebook.vue', import.meta.url), 'utf8')
 const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import ClinicFormulaShelf[^\n]*$/m, 'const ClinicFormulaShelf = {}')
  .replace(/^\s*import AppMeta[^\n]*$/m, 'const AppMeta = {}')
  .replace(/^\s*import CasebookPicture[^\n]*$/m, 'const CasebookPicture = {}')
  .replace(/^\s*import MaterialProcessing[^\n]*$/m, 'const MaterialProcessing = {}')
  .replace(/^\s*import ClinicBirthContext[^\n]*$/m, 'const ClinicBirthContext = {}')
  .replace(/^\s*import \{ localeState[^\n]*$/m, `const localeState={current:${JSON.stringify(locale)}};const tr=(zh,en)=>localeState.current==='en-US'?en:zh;const syncPlatformLanguage=()=>{};`)
  .replaceAll(/'\.\.\/\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../common/' + path, import.meta.url).href))
 const calls = []
 globalThis.__casebookHarness = { getCurrentPages: () => Array.from({ length: stackDepth }, () => ({})), uni: {
  navigateTo(options) { calls.push({ type: 'push', ...options }) }, redirectTo(options) { calls.push({ type: 'replace', ...options }) },
  navigateBack(options) { calls.push({ type: 'back', ...options }) }, switchTab(options) { calls.push({ type: 'tab', ...options }) }, showToast() {},
  setClipboardData(options) { calls.push({ type: 'copy', data: options.data }); (clipboardFailure ? options.fail : options.success)() }
 } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const {uni,getCurrentPages}=globalThis.__casebookHarness;\n' + script + '\nexport const setLocale=value=>localeState.current=value;\n//' + Math.random()).toString('base64'))
 delete globalThis.__casebookHarness
 const page = module.default.data()
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 module.default.onLoad.call(page, options)
 return { page, calls, module }
}

test('Real page uses native pushes for categories and patients; parent state is not overwritten', async () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const root = await casebook(locale)
  root.page.setQuery({ detail: { value: '薄荷' } }); assert.equal(root.page.isListing, false)
  root.page.submitSearch(); assert.equal(root.calls.at(-1).type, 'push')
  assert.equal(new URL('http://localhost' + root.calls.at(-1).url).searchParams.get('query'), '薄荷')
  root.page.clearQuery(); root.page.selectPattern('qi-stagnation'); assert.match(root.calls.at(-1).url, /pattern=qi-stagnation/)
  assert.equal(root.page.selectedPattern, null)
  for (const reading of CASEBOOK_READINGS) {
   const list = await casebook(locale, false, { pattern: reading.patternIds[0] })
   list.page.guideExpanded = true; list.page.openReading(reading.id)
   assert.equal(list.page.reading, null); assert.equal(list.page.guideExpanded, true)
   const url = new URL('http://localhost' + list.calls.at(-1).url)
   const detail = await casebook(locale, false, Object.fromEntries(url.searchParams))
   assert.equal(detail.page.reading.id, reading.id); assert.equal(detail.page.sections.length, 5)
   assert.ok(detail.page.sections.every(section => section.text))
   assert.equal(detail.page.hasOtherUnits, reading.id === 'insomnia-20130823')
   for (const herb of detail.page.relatedHerbs) {
    detail.page.toggleHerb(herb.id); assert.equal(detail.page.selectedHerb.id, herb.id)
    detail.page.copyDistributionSource(); assert.equal(detail.calls.at(-1).data, herb.distribution.url)
    detail.page.copyHerbSource(); assert.ok(detail.calls.at(-1).data.includes(herb.url))
    detail.page.toggleHerb(herb.id); assert.equal(detail.page.selectedHerb, null)
   }
   detail.page.copyReference(); assert.ok(detail.calls.at(-1).data.includes(reading.source.url))
   detail.page.back(); assert.equal(detail.calls.at(-1).type, 'back'); assert.equal(detail.calls.at(-1).delta, 1)
   list.page.back(); assert.equal(list.calls.at(-1).type, 'back')
  }
 }
})

test('Search recovery replaces the existing list level and direct-entry Back has a valid parent', async () => {
 const { page, calls, module } = await casebook('zh-CN', true, { pattern: 'qi-stagnation', query: 'no-match' })
 assert.equal(page.readings.length, 0); page.selectTopic('all'); assert.equal(calls.at(-1).type, 'replace')
 assert.equal(page.patternId, 'qi-stagnation')
 page.clearQuery(); assert.equal(page.readings.length, 1); page.copyGuideSources(); assert.match(page.feedback, /未能复制/)
 page.openReading('invalid'); page.selectTopic('__proto__'); page.selectPattern('__proto__'); assert.notEqual(calls.at(-1).type, 'push')
 page.setQuery({ detail: { value: 'x'.repeat(100) } }); assert.equal(page.query.length, 64)
 page.applyRoute({ topic: 'all', query: encodeURIComponent('薄荷 & 100%30') }); assert.equal(page.query, '薄荷 & 100%30')
 page.applyRoute({ topic: 'all', query: '%broken' }); assert.equal(page.query, '%broken')
 page.applyRoute({ reading: 'dryness-20160927' }); module.setLocale('en-US')
 assert.match(page.sections[0].text, /Four years/); page.copyReference(); assert.match(page.feedback, /Could not copy/)
 page.back(); calls.at(-1).fail(); assert.equal(calls.at(-1).type, 'replace'); assert.match(calls.at(-1).url, /topic=dryness/)
 page.applyRoute({ topic: 'all' }); page.back(); calls.at(-1).fail(); assert.equal(calls.at(-1).url, '/pages/casebook/casebook')
 page.applyRoute({ pattern: '__proto__', topic: 'bad', reading: 'bad', query: { value: 'bad' } }); assert.equal(page.isListing, false); assert.equal(page.reading, null)
 page.back(); calls.at(-1).fail(); assert.equal(calls.at(-1).url, '/pages/clinic/clinic')
 const direct = await casebook('zh-CN', false, { reading: 'fullness-20250307' }, 1)
 direct.page.back(); assert.equal(direct.calls.at(-1).type, 'replace'); assert.match(direct.calls.at(-1).url, /topic=digestive/)
 direct.page.applyRoute({ topic: 'digestive' }); direct.page.back(); assert.equal(direct.calls.at(-1).url, '/pages/casebook/casebook')
 direct.page.applyRoute({}); direct.page.back(); assert.equal(direct.calls.at(-1).type, 'tab')
})

test('Constitution selection, patient navigation and direct-entry Back preserve the same constitution context', async () => {
 for (const locale of ['zh-CN', 'en-US']) for (const item of CASEBOOK_CONSTITUTIONS) {
  const root = await casebook(locale)
  root.page.selectConstitution(item.id)
  assert.equal(root.calls.at(-1).type, 'push'); assert.equal(root.page.isListing, false)
  const options = Object.fromEntries(new URL('http://localhost' + root.calls.at(-1).url).searchParams)
  const list = await casebook(locale, false, options, 1)
  assert.equal(list.page.selectedConstitution.id, item.id); assert.equal(list.page.isListing, true)
  assert.equal(list.page.guideSections.length, 2)
  list.page.copyGuideSources(); assert.ok(list.calls.at(-1).data.includes(item.references[0].url))
  if (item.id === 'special') { assert.equal(list.page.readings.length, 0); continue }
  const reading = list.page.readings[0]
  list.page.openReading(reading.id)
  const detailOptions = Object.fromEntries(new URL('http://localhost' + list.calls.at(-1).url).searchParams)
  assert.equal(detailOptions.constitution, item.id)
  const direct = await casebook(locale, false, detailOptions, 1)
  direct.page.back(); assert.equal(direct.calls.at(-1).type, 'replace')
  const parent = new URL('http://localhost' + direct.calls.at(-1).url)
  assert.equal(parent.searchParams.get('constitution'), item.id); assert.equal(parent.searchParams.has('reading'), false)
 }
 const invalid = await casebook('zh-CN', false, { constitution: '__proto__' })
 assert.equal(invalid.page.selectedConstitution, null); assert.equal(invalid.page.isListing, false)
 invalid.page.selectConstitution('invalid'); assert.equal(invalid.calls.length, 0)
 assert.equal(casebookRoute({ constitution: '__proto__' }), '/pages/casebook/casebook')
})

test('Casebook route stays outside tabs and cannot access account, network, rewards or executable content', async () => {
 const page = await readFile(new URL('../pages/casebook/casebook.vue', import.meta.url), 'utf8')
 const pages = await readFile(new URL('../pages.json', import.meta.url), 'utf8')
 assert.doesNotMatch(page, /common\/api|clinic-workshop|accountState|getStorageSync|setStorageSync|uni\.request|fetch\(|v-html|<web-view|onBackPress/)
 assert.match(page, /onLoad\(options\)/); assert.match(page, /uni\.navigateBack/)
 assert.match(pages, /"path": "pages\/casebook\/casebook"/); assert.doesNotMatch(pages.split('"tabBar"')[1], /pages\/casebook/)
 const url = new URL('http://localhost' + casebookRoute({ topic: 'all', query: '薄荷 & 3g', reading: 'insomnia-20180308' }))
 assert.equal(url.searchParams.get('query'), '薄荷 & 3g'); assert.equal(url.searchParams.get('reading'), 'insomnia-20180308')
 assert.equal(casebookRoute({ topic: '__proto__', reading: 'bad' }), '/pages/casebook/casebook')
})


test('A prescription set counts all listed ingredients, with grams distinct from slices and separate powder', () => {
 const diarrhea = casebookDoseSummary(byId('diarrhea-202205'))
 assert.equal(diarrhea.ingredientCount, 11); assert.equal(diarrhea.grams, 145)
 assert.equal(diarrhea.otherUnits.length, 0)
 const mixed = casebookDoseSummary(byId('insomnia-20130823'))
 assert.equal(mixed.otherUnits.length, 2)
 assert.deepEqual(mixed.otherUnits.map(item => [item.amount, item.unit]), [[2, 'slice'], [3, 'fruit']])
 const powder = byId('dryness-20160927')
 assert.equal(casebookDoseSummary(powder).ingredientCount, powder.prescription.length)
 assert.ok(!casebookDoseSummary(powder).otherUnits.includes(powder.separate[0]))
 assert.match(CASEBOOK_DOSE_GUIDE.frequency.zh, /分几次服用/)
})

test('Initial-set preparation preserves recorded forms, exact special handling and unknown details', () => {
 for (const reading of CASEBOOK_READINGS) {
  const before = JSON.stringify(reading), plan = casebookDecoction(reading)
  assert.equal(plan.materials.length, reading.prescription.length)
  assert.deepEqual(plan.materials.map(item => item.drug), reading.prescription)
  assert.equal(JSON.stringify(reading), before)
  assert.equal(plan.timingBasis, 'general-reference')
  assert.equal(plan.steps.length, 5)
  for (const step of plan.steps) for (const value of [step.title, step.time, step.body, step.summary]) {
   assert.ok(value.zh && value.en); assert.doesNotMatch(value.en, /[\u4e00-\u9fff]/)
  }
 }
 const full = casebookDecoction(byId('fullness-20250307'))
 assert.deepEqual(full.late.map(item => item.drug.name.zh), ['木香', '砂仁'])
 assert.match(full.materials.find(item => item.drug.name.zh==='炮姜').preparation.zh, /药房提供/)
 assert.equal(full.materials.find(item => item.drug.name.zh==='半夏').confirm, true)
 assert.match(full.materials.find(item => item.drug.name.zh==='砂仁').preparation.zh, /捣碎/)
 assert.match(full.steps.find(step => step.id==='first').summary.zh, /最后5–10分钟/)
 assert.match(full.steps.find(step => step.id==='second').summary.zh, /后下药随原渣同煎/)
 assert.equal(full.course.days, 5); assert.equal(full.course.volumeMl, 400)
 const pain = casebookDecoction(byId('dysmenorrhea-20230715'))
 assert.deepEqual(pain.bag.map(item => item.drug.name.zh), ['蒲黄', '五灵脂'])
 assert.deepEqual(pain.late.map(item => item.drug.name.zh), ['肉桂'])
 assert.ok(pain.bag.every(item => /一、二煎/.test(item.preparation.zh)))
 const powder = casebookDecoction(byId('dryness-20160927'))
 assert.equal(powder.separate[0].name.zh, '三七粉')
 assert.ok(!powder.materials.some(item => item.drug.name.zh==='三七粉'))
 assert.equal(casebookDecoction(byId('eczema-20111110')).course.days, null)
 assert.equal(casebookDecoction(byId('diarrhea-202205')).course.volumeMl, null)
 assert.ok(!casebookDecoction(byId('diarrhea-202205')).materials.some(item => item.drug.name.zh.includes('淮山')))
 assert.ok(!casebookDecoction(byId('eczema-20111110')).materials.some(item => item.drug.name.zh.includes('扁豆')))
 assert.ok(DECOCTION_REFERENCES.every(item => item.url.startsWith('https://')))
})

test('Per-material details and source copying preserve the case and reset on navigation', async () => {
 const { page, calls } = await casebook('zh-CN', false, { reading: 'fullness-20250307' })
 const before = JSON.stringify(page.reading)
 assert.equal(page.expandedPreparationIndex, -1); assert.equal(page.flowDetailsExpanded, false)
 page.togglePreparation(1); assert.equal(page.expandedPreparationIndex, 1)
 assert.match(page.decoction.materials[1].preparation.zh, /捣碎.*去壳取仁/)
 page.togglePreparation(1); assert.equal(page.expandedPreparationIndex, -1)
 page.copyDecoctionSources(); assert.ok(calls.at(-1).data.includes(page.reading.source.url))
 for(const reference of DECOCTION_REFERENCES.filter(item => ['sequence', 'standard', 'sharen'].includes(item.id))) assert.ok(calls.at(-1).data.includes(reference.url))
 assert.ok(!calls.at(-1).data.includes(DECOCTION_REFERENCES.find(item => item.id==='suanzaoren').url))
 assert.equal(JSON.stringify(page.reading), before)
 page.flowDetailsExpanded = true; page.togglePreparation(0); page.applyRoute({ reading: 'insomnia-20180308' })
 assert.equal(page.expandedPreparationIndex, -1); assert.equal(page.flowDetailsExpanded, false)
 assert.equal(page.decoction.course.days, 6)
})

test('Every initial, separate and newly named follow-up form has its own sourced processing explanation', () => {
 const names = new Set()
 for (const reading of CASEBOOK_READINGS) {
  const before = JSON.stringify(reading)
  for (const ingredient of [...reading.prescription, ...(reading.separate || [])]) names.add(ingredient.name.zh)
  for (const group of followupProcessing(reading)) {
   assert.equal(group.label, reading.followups[group.visit].label)
   for (const profile of group.materials) { assert.ok(profile); names.add(profile.name) }
  }
  assert.equal(JSON.stringify(reading), before)
 }
 assert.equal(names.size, 77)
 for (const name of names) {
  const profile = materialProcessing(name)
  assert.ok(profile && profile.sources.length && profile.stages.length >= 2, name)
  for (const text of [profile.summary, profile.detail, ...profile.stages, ...profile.variants?.flatMap(item => [item.name, item.body]) || []]) {
   assert.ok(text.zh && text.en, name); assert.doesNotMatch(text.en, /[\u4e00-\u9fff]/)
  }
  assert.ok(PROCESSING_METHODS.some(method => method.id === profile.method))
  for (const source of profile.sources) assert.ok(/^https:\/\//.test(source.url) && !source.url.includes('undefined'))
  assert.ok(processingReferenceText(profile).includes(profile.sources[0].url))
 }
 assert.equal(materialProcessing('__proto__'), null); assert.equal(materialProcessing('constructor'), null)
 assert.equal(materialProcessing('missing'), null)
 assert.equal(materialProcessing('荞麦花粉').verified, false)
 assert.match(materialProcessing('荞麦花粉').detail.zh, /没有取得.*不能/)
})

test('Processing retains distinct raw, roasted, aided and toxic-material routes without choosing unknown specifications', () => {
 assert.match(materialProcessing('炮姜').detail.zh, /热砂.*鼓起.*棕褐.*筛去砂/)
 assert.match(materialProcessing('生白术').detail.zh, /未炒饮片/)
 assert.match(materialProcessing('法夏').detail.zh, /甘草石灰液/)
 assert.match(materialProcessing('半夏').notice.zh, /不能靠尝麻/)
 assert.equal(materialProcessing('半夏').variants.length, 3)
 assert.equal(materialProcessing('炒白术').needsConfirmation, true)
 assert.equal(materialProcessing('沙参').needsConfirmation, true)
 assert.match(materialProcessing('天花粉').detail.zh, /根.*不是花粉/)
 assert.match(materialProcessing('蒲黄').detail.zh, /包煎.*煎前/)
 assert.match(materialProcessing('盐知母').detail.zh, /盐水.*不凭口味/)
 assert.match(materialProcessing('炙甘草').detail.zh, /炼蜜.*文火/)
 assert.match(materialProcessing('荞麦花粉').notice.zh, /不以其他/)
 const later = followupProcessing(byId('insomnia-20180308'))
 assert.ok(later[0].materials.some(item => item.name === '醋北柴胡'))
 assert.ok(!byId('insomnia-20180308').prescription.some(item => item.name.zh === '醋北柴胡'))
 assert.ok(!byId('diarrhea-202205').prescription.some(item => item.name.zh === '炒淮山'))
})

test('Processing glossary explains every requested method and separates production from decoction', async () => {
 assert.equal(PROCESSING_METHODS.length, 14)
 assert.equal(new Set(PROCESSING_METHODS.map(item => item.id)).size, 14)
 for (const method of PROCESSING_METHODS) {
  assert.ok(method.name.zh && method.name.en && method.body.zh.length > 10 && method.body.en.length > 10)
 }
 const { page, calls } = await casebook('zh-CN', false, { reading: 'fullness-20250307' })
 const original = JSON.stringify(page.reading)
 page.processingGlossaryExpanded = true; page.selectedProcessingMethodId = 'vinegar'
 assert.match(page.selectedProcessingMethod.name.zh, /醋/)
 page.copyMaterialSources(materialProcessing('炮姜')); assert.match(calls.at(-1).data, /#page=/)
 page.copyProcessingOverview(); assert.ok(calls.at(-1).data.includes(PROCESSING_REFERENCE.url))
 page.applyRoute({ reading: 'dryness-20160927' })
 assert.equal(page.processingGlossaryExpanded, false); assert.equal(page.extraProcessingName, '')
 assert.equal(page.followupProcessingExpanded, false); assert.equal(page.expandedFollowupKey, '')
 assert.equal(JSON.stringify(byId('fullness-20250307')), original)
 assert.match(PROCESSING_INTRO.zh, /洗、切也属于炮制/)
 assert.match(PROCESSING_BOUNDARY.zh, /专业工序.*煎前处理另列/)
})

test('Every processing stage explains duration, completion and influencing conditions without invented fixed times', () => {
 const names=new Set(CASEBOOK_READINGS.flatMap(reading=>[...reading.prescription,...reading.separate||[]].map(item=>item.name.zh)))
 for(const reading of CASEBOOK_READINGS)for(const group of followupProcessing(reading))for(const profile of group.materials)names.add(profile.name)
 for(const name of names){
  const profile=materialProcessing(name),before=JSON.stringify(profile),timing=processingTiming(profile)
  assert.equal(timing.rows.length,profile.stages.length,name)
  assert.ok(timing.preview.length>0&&timing.preview.length<=2,name)
  for(const row of timing.rows){
   assert.equal(row.stage,profile.stages[row.index]);assert.equal(row.fixedMinutes,null)
   for(const text of [row.time,row.endpoint,row.conditions]){assert.ok(text.zh.length>5&&text.en.length>10,name);assert.doesNotMatch(text.en,/[\u4e00-\u9fff]/)}
  }
  assert.equal(JSON.stringify(profile),before,name)
 }
 const wood=processingTiming(materialProcessing('木香'))
 assert.deepEqual(wood.rows.map(row=>row.kind),['clean','moisten','cut','dry'])
 assert.deepEqual(wood.preview.map(row=>row.index),[1,3])
 assert.match(wood.preview[0].endpoint.zh,/中心仍干硬/)
 assert.match(wood.preview[1].endpoint.zh,/低温.*水分.*不等于/)
 assert.ok(wood.preview.every(row=>/未规定固定/.test(row.time.zh)))
 assert.equal(processingTiming(materialProcessing('炮姜')).preview.length,1)
 assert.ok(!processingTiming(materialProcessing('生姜')).rows.some(row=>row.kind==='dry'))
 assert.ok(processingTiming(materialProcessing('法夏')).rows.some(row=>row.kind==='professional'))
 assert.ok(processingTiming(materialProcessing('荞麦花粉')).rows.every(row=>row.kind==='unverified'))
 assert.equal(processingTiming(materialProcessing('沙参')).rows[0].kind,'confirm')
 assert.match(processingTiming(materialProcessing('红枣')).rows.at(-1).endpoint.zh,/保留枚数/)
 assert.match(processingTiming(materialProcessing('蒲黄')).rows[0].endpoint.zh,/揉散花粉结块/)
 assert.deepEqual(processingTiming(null),{rows:[],preview:[]})
 for(const method of PROCESSING_METHODS)assert.ok(method.timing.zh&&method.timing.en)
 const refs=processingReferenceText(materialProcessing('木香'))
 for(const source of PROCESSING_TIMING_REFERENCES)assert.ok(refs.includes(source.url))
})
