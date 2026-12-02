import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const root = new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const file = new URL('pages/casebook/casebook.js', root)
const hasBuild = existsSync(file)

function casebook(locale = 'zh-CN', failClipboard = false, options = {}, stackDepth = 2, returnState = null) {
 let definition, copied
 const navigation = [], localeState = { current: locale }
 const vendor = {
  s: value => value, sr: value => value, _export_sfc: (page, properties) => Object.assign(page, Object.fromEntries(properties)),
  e: (...branches) => Object.assign({}, ...branches), t: value => String(value ?? ''),
  f: (items, render) => Array.from(items, render), o: handler => handler, p: props => props, n: value => value,
  index: { pageScrollTo(options) { navigation.push({ type: 'scroll', ...options }) }, navigateTo(options) { navigation.push({ type: 'push', ...options }) }, redirectTo(options) { navigation.push({ type: 'replace', ...options }) }, navigateBack(options) { navigation.push({ type: 'back', ...options }) }, switchTab(options) { navigation.push({ type: 'hall', ...options }) }, showToast() {}, setClipboardData(options) { copied = options.data; (failClipboard ? options.fail : options.success)() } }
 }
 const herbs = {}, book = {}, decoction = {}, processing = {}, caseFormulas = {}, formulas = {}, journey = {}, readingContext = {}
 const gardenHerbs = {}; runInNewContext(readFileSync(new URL('common/clinic-garden-herbs.js', root), 'utf8'), { exports: gardenHerbs })
 for (const [name, exports] of [['clinic-reading-context', readingContext], ['clinic-case-formulas', caseFormulas], ['clinic-formulas', formulas], ['clinic-journey', journey], ['clinic-herbs', herbs], ['clinic-casebook', book], ['clinic-material-processing', processing]]) runInNewContext(readFileSync(new URL('common/' + name + '.js', root), 'utf8'), { exports, require(name) { assert.equal(name, './clinic-garden-herbs.js'); return gardenHerbs } })
 runInNewContext(readFileSync(new URL('common/clinic-decoction.js', root), 'utf8'), { exports: decoction })
 if (returnState) Object.assign(readingContext.clinicReadingContext, returnState)
 const modules = { '../../common/clinic-reading-context.js': readingContext, '../../common/clinic-case-formulas.js': caseFormulas, '../../common/clinic-formulas.js': formulas, '../../common/clinic-journey.js': journey, '../../common/clinic-material-processing.js': processing, '../../common/clinic-decoction.js': decoction, '../../common/vendor.js': vendor, '../../common/clinic-herbs.js': herbs, '../../common/clinic-casebook.js': book, '../../common/i18n.js': { localeState, tr: (zh, en) => localeState.current === 'en-US' ? en : zh, syncPlatformLanguage() {} } }
 runInNewContext(readFileSync(file, 'utf8'), { getCurrentPages: () => Array.from({ length: stackDepth }, () => ({})), require(name) { assert.ok(name in modules, 'Unexpected dependency: ' + name); return modules[name] }, wx: { createPage(page) { definition = page } } })
 const page = definition.data(); page.$nextTick = callback => callback(); page.$refs = {}
 for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 definition.onLoad.call(page, options)
 return { page, book, processing, navigation, definition, readingContext: readingContext.clinicReadingContext, copied: () => copied, render: () => JSON.stringify(definition.render.call(page, page, [], {}, {}, page, page)) }
}

test('Compiled return restores the exact formula, its expanded reading and the original clinical case position', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const first = casebook(locale), reading = first.book.CASEBOOK_READINGS[0]
  const original = casebook(locale, false, { reading: reading.id })
  original.page.formulaContextExpanded = true
  original.definition.onPageScroll.call(original.page, { scrollTop: 940 })
  const parent = original.page.captureReadingReturn()
  const formula = casebook(locale, false, { view: 'formulas', formula: 'sijunzi' }, 2, { parent })
  formula.page.receiveFormulaView({ selectedId: 'sijunzi', ingredientsOpen: true, moreOpen: true, showAll: false })
  formula.definition.onPageScroll.call(formula.page, { scrollTop: 580 })
  const snapshot = formula.page.captureReadingReturn()
  const returned = casebook(locale, false, { view: 'formulas', formula: 'sijunzi' }, 2, { restore: snapshot })
  returned.definition.onShow.call(returned.page)
  assert.equal(returned.navigation.filter(item => item.type === 'scroll').length, 0)
  returned.page.formulaReadingReady({ selectedId: 'sijunzi', ...returned.page.returnFormulaView })
  returned.definition.onReady.call(returned.page)
  assert.equal(returned.page.formulaLessonId, 'sijunzi')
  assert.equal(returned.page.formulaReadingView.ingredientsOpen, true)
  assert.equal(returned.navigation.at(-1).scrollTop, 580)
  returned.page.back(); assert.match(returned.navigation.at(-1).url, new RegExp('reading=' + reading.id))
  const restored = casebook(locale, false, { reading: reading.id }, 2, { restore: returned.readingContext.restore })
  restored.definition.onReady.call(restored.page)
  assert.equal(restored.page.reading.id, reading.id); assert.equal(restored.page.formulaContextExpanded, true)
  assert.equal(restored.navigation.at(-1).scrollTop, 940)
  assert.ok(restored.render().includes(restored.page.words(reading.title)))
 }
})

test('Fresh WeChat includes native casebook pages and a plain-text prescription table outside the five tabs', () => {
 if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(hasBuild, 'Compile casebook before required QA')
 if (!hasBuild) return
 const app = JSON.parse(readFileSync(new URL('app.json', root), 'utf8'))
 assert.ok(app.pages.includes('pages/casebook/casebook'))
 assert.equal(app.tabBar.list.length, 5); assert.ok(!app.tabBar.list.some(tab => tab.pagePath === 'pages/casebook/casebook'))
 const markup = readFileSync(new URL('pages/casebook/casebook.wxml', root), 'utf8')
 assert.match(markup, /prescription-row/); assert.match(markup, /casebook-copy-source/); assert.doesNotMatch(markup, /web-view|rich-text/)
})

test('Emitted renderer displays all eight patients, amounts, units, processing and follow-ups in both languages', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const overview = casebook(locale)
  assert.match(overview.render(), locale === 'zh-CN' ? /体质与证候不同/ : /Constitution differs from an encounter pattern/)
  assert.equal(overview.book.CASEBOOK_READINGS.length, 8)
  for (const reading of overview.book.CASEBOOK_READINGS) {
   const { page, render, copied } = casebook(locale, false, { reading: reading.id, pattern: reading.patternIds[0] })
   assert.ok(render().includes(page.words(reading.title)))
   for (const section of page.sections) assert.ok(render().includes(section.text))
   for (const item of reading.prescription) { assert.ok(render().includes(page.words(item.name))); assert.ok(render().includes(page.amountText(item))) }
   assert.ok(render().includes(page.words(page.decoction.timingNote)))
   for (const material of page.decoction.materials) {
    assert.ok(render().includes(page.words(page.processingMaterials[material.index].summary)))
    if (material.method !== 'unmarked' || material.confirm) assert.ok(render().includes(page.words(material.summary)))
    page.togglePreparation(material.index); assert.ok(render().includes(page.words(material.preparation)))
    page.togglePreparation(material.index)
   }
   assert.ok(render().includes(page.words(reading.administration)))
   for (const visit of reading.followups) assert.ok(render().includes(page.words(visit.text)))
   for (const herb of page.relatedHerbs) { page.toggleHerb(herb.id); assert.ok(render().includes(page.words(herb.nature))); page.copyHerbSource(); assert.ok(copied().includes(herb.url)) }
   for (const herb of page.relatedHerbs) { page.toggleHerb(herb.id); assert.ok(render().includes(page.words(herb.distribution.regions))); assert.ok(render().includes(page.words(herb.distribution.context))); page.copyDistributionSource(); assert.equal(copied(), herb.distribution.url); page.toggleHerb(herb.id) }
   page.sourceExpanded = true; assert.ok(render().includes(reading.source.url)); page.copyReference(); assert.ok(copied().includes(reading.source.date))
  }
 }
})

test('Emitted page uses native stack transitions and folds background behind actual patients', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { book } = casebook(locale)
  for (const pattern of book.CASEBOOK_PATTERNS) {
   const rootPage = casebook(locale); rootPage.page.selectPattern(pattern.id)
   assert.equal(rootPage.navigation.at(-1).type, 'push'); assert.equal(rootPage.page.isListing, false)
   const { page, render, copied, navigation } = casebook(locale, false, { pattern: pattern.id })
   assert.equal(page.guideExpanded, false); assert.ok(render().includes(page.words(page.readings[0].title)))
   page.guideExpanded = true; for (const section of page.guideSections) assert.ok(render().includes(section.text))
   page.copyGuideSources(); assert.ok(copied().includes(pattern.references[0].url))
   page.openReading(page.readings[0].id); assert.equal(navigation.at(-1).type, 'push'); assert.equal(page.reading, null)
   page.back(); assert.equal(navigation.at(-1).type, 'back')
  }
 }
})

test('Compiled WeChat renders all eight distinct constitution portraits and retains honest empty-state navigation', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const overview = casebook(locale)
  assert.equal(overview.book.CASEBOOK_CONSTITUTIONS.length, 8)
  for (const item of overview.book.CASEBOOK_CONSTITUTIONS) {
   assert.match(item.image, /^\/static\/clinic\/constitutions\/[a-z-]+\.jpg$/)
   const image = readFileSync(new URL(item.image.slice(1), root))
   assert.equal(image.subarray(0, 3).toString('hex'), 'ffd8ff', 'Phone preview requires uploaded JPEG bytes, not only a simulator-visible URL')
   assert.ok(overview.render().includes(item.image)); assert.ok(overview.render().includes(overview.page.words(item.portraitAlt)))
   overview.page.selectConstitution(item.id)
   assert.ok(overview.navigation.at(-1).url.includes('constitution=' + item.id))
   const list = casebook(locale, false, { constitution: item.id })
   assert.ok(list.render().includes(item.image)); assert.ok(list.render().includes(list.page.words(item.note)))
   list.page.guideExpanded = true; list.page.copyGuideSources(); assert.ok(list.copied().includes(item.references[0].url))
   if (item.id === 'special') {
    assert.equal(list.page.readings.length, 0)
    assert.match(list.render(), locale === 'zh-CN' ? /暂未收录可对应的医案/ : /No related case is included yet/)
    list.page.selectTopic('all'); assert.equal(list.navigation.at(-1).type, 'replace')
   } else {
    list.page.openReading(list.page.readings[0].id)
    assert.ok(list.navigation.at(-1).url.includes('constitution=' + item.id))
   }
  }
 }
 const markup = readFileSync(new URL('pages/casebook/casebook.wxml', root), 'utf8')
 assert.match(markup, /constitution-portrait/); assert.match(markup, /aspectFit/)
})

test('Emitted casebook shows only this initial set with sourced timing, bagging and separate administration', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const detail = casebook(locale, false, { reading: 'fullness-20250307' })
  const output = detail.render()
  assert.ok(output.includes(detail.page.words(detail.page.decoction.timingNote)))
  for (const step of detail.page.decoction.steps) {
   assert.ok(output.includes(detail.page.words(step.time)))
   assert.ok(output.includes(detail.page.words(step.summary)))
  }
  assert.ok(!output.includes(locale === 'zh-CN' ? '蜜炙甘草' : 'Honey processing'))
  detail.page.flowDetailsExpanded = true
  for (const step of detail.page.decoction.steps) assert.ok(detail.render().includes(detail.page.words(step.body)))
  detail.page.copyDecoctionSources(); assert.ok(detail.copied().includes(detail.page.reading.source.url))
  const pain = casebook(locale, false, { reading: 'dysmenorrhea-20230715' })
  assert.equal(pain.page.decoction.bag.length, 2)
  assert.ok(pain.render().includes(pain.page.words(pain.page.decoction.steps[0].summary)))
  const later = casebook(locale, false, { reading: 'diarrhea-202205' })
  assert.ok(!later.page.decoction.materials.some(item => item.drug.name.zh.includes('淮山')))
 }
})

test('Emitted page preserves mixed units, separate powder, search recovery and direct-entry fallback', { skip: !hasBuild }, () => {
 const mixed = casebook('en-US', false, { reading: 'insomnia-20130823' })
 assert.match(mixed.render(), /2 slices/); assert.match(mixed.render(), /3 fruits/); assert.equal(mixed.page.proportions.parts.filter(value => value === null).length, 2)
 const powder = casebook('zh-CN', false, { reading: 'dryness-20160927' })
 assert.match(powder.render(), /另服 · 不入汤剂配比/); assert.match(powder.render(), /每次3g，每日1次/)
 assert.equal(powder.page.proportions.gramsPerPart, 5)
 const { page, render, navigation } = casebook('en-US', true, { pattern: 'qi-stagnation', query: 'no-such-case' })
 const chinese = casebook('zh-CN', false, { topic: 'all', query: '%E8%96%84%E8%8D%B7' }); assert.equal(chinese.page.query, '薄荷'); assert.equal(chinese.page.readings.length, 1)
 const literal = casebook('zh-CN', false, { topic: 'all', query: encodeURIComponent('100%30 & 薄荷') }); assert.equal(literal.page.query, '100%30 & 薄荷')
 assert.match(render(), /No matching cases/); page.selectTopic('all'); assert.equal(navigation.at(-1).type, 'replace')
 page.clearQuery(); assert.equal(page.readings.length, 1); page.guideExpanded = true; page.copyGuideSources(); assert.match(render(), /Could not copy/)
 page.applyRoute({ reading: 'dysmenorrhea-20230715' }); page.back(); navigation.at(-1).fail(); assert.match(navigation.at(-1).url, /topic=gynecology/)
 page.applyRoute({ reading: '__proto__', pattern: 'bad', topic: 'bad' }); assert.equal(page.reading, null); assert.equal(page.isListing, false); assert.doesNotThrow(render)
 const direct = casebook('zh-CN', false, { reading: 'fullness-20250307' }, 1)
 direct.page.back(); assert.equal(direct.navigation.at(-1).type, 'replace'); assert.match(direct.navigation.at(-1).url, /topic=digestive/)
 direct.page.applyRoute({ topic: 'digestive' }); direct.page.back(); assert.equal(direct.navigation.at(-1).url, '/pages/casebook/casebook')
 direct.page.applyRoute({}); direct.page.back(); assert.equal(direct.navigation.at(-1).type, 'hall')
})

test('Compiled processing card renders production steps and case-specific alternatives in both locales', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const context = casebook(locale, false, { reading: 'fullness-20250307' })
  const names = new Set(context.book.CASEBOOK_READINGS.flatMap(reading => [...reading.prescription,...(reading.separate || [])].map(item => item.name.zh)))
  for (const reading of context.book.CASEBOOK_READINGS) for (const group of context.processing.followupProcessing(reading)) for (const profile of group.materials) names.add(profile.name)
  let component
  const vendor = { _export_sfc: (value, props) => Object.assign(value,Object.fromEntries(props)), e: (...items) => Object.assign({},...items), t: value => String(value ?? ''), f: (items, render) => Array.from(items,render), o: handler => handler, n: value => value }
  runInNewContext(readFileSync(new URL('components/MaterialProcessing.js',root),'utf8'), { require(name) { if(name==='../common/vendor.js')return vendor; if(name==='../common/clinic-material-processing.js')return context.processing; assert.equal(name,'../common/i18n.js');return { localeState:{current:locale},tr:(zh,en)=>locale==='en-US'?en:zh } }, wx:{createComponent(value){component=value}} })
  for (const name of names) {
   const profile=context.processing.materialProcessing(name), page={...(component.data?component.data():{}),profile,$emit(){}}
   for (const [key,method] of Object.entries(component.methods))page[key]=method.bind(page)
   for (const [key,get] of Object.entries(component.computed))Object.defineProperty(page,key,{get:()=>get.call(page)})
   const output=JSON.stringify(component.render.call(page,page,[],page,{},page,page))
   assert.ok(output.includes(page.words(profile.detail)),name)
   for(const step of profile.stages)assert.ok(output.includes(page.words(step)),name)
   for(const variant of profile.variants||[])assert.ok(output.includes(page.words(variant.body)),name)
   if(profile.notice)assert.ok(output.includes(page.words(profile.notice)),name)
   assert.ok(output.includes(page.words(profile.sources[0].title)),name)
   for(const row of page.timingInfo.preview){assert.ok(output.includes(page.words(row.time)),name);assert.ok(output.includes(page.words(row.endpoint)),name)}
   page.timingExpanded=true
   const expanded=JSON.stringify(component.render.call(page,page,[],page,{},page,page))
   for(const row of page.timingInfo.rows){assert.ok(expanded.includes(page.words(row.time)),name);assert.ok(expanded.includes(page.words(row.endpoint)),name);assert.ok(expanded.includes(page.words(row.conditions)),name)}
  }
  assert.equal(names.size,77)
 }
})

test('Compiled reader exposes processing glossary, separate powder and correctly phased follow-up forms', { skip: !hasBuild }, () => {
 for(const locale of ['zh-CN','en-US']) {
  const {page,render,copied}=casebook(locale,false,{reading:'insomnia-20180308'})
  page.processingGlossaryExpanded=true
  for(const method of page.processingMethods){page.selectedProcessingMethodId=method.id;assert.ok(render().includes(page.words(method.body)))}
  assert.equal(page.followupProcessingExpanded,false);page.followupProcessingExpanded=true
  page.expandedFollowupKey='1:醋北柴胡'
  const profile=page.processingFor('醋北柴胡');assert.ok(render().includes(page.words(profile.detail)))
  page.copyMaterialSources(profile);assert.ok(copied().includes(profile.sources[0].url))
  page.applyRoute({reading:'dryness-20160927'});assert.equal(page.expandedFollowupKey,'');assert.equal(page.followupProcessingExpanded,false)
  page.extraProcessingName='三七粉';assert.ok(render().includes(page.words(page.processingFor('三七粉').detail)))
 }
})


test('Compiled reader distinguishes set counts from treatment course and keeps material details compact by default', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render } = casebook(locale, false, { reading: 'insomnia-20180308' })
  assert.equal(page.decoction.course.days, 6); assert.equal(page.expandedPreparationIndex, -1)
  assert.equal(page.flowDetailsExpanded, false)
  assert.ok(render().includes(locale === 'zh-CN' ? '可服6天' : 'providing 6 days'))
  page.doseHelpExpanded = true; assert.ok(render().includes(page.words(page.doseGuide.example)))
  page.ratioExpanded = true; assert.ok(render().includes(locale === 'zh-CN' ? '配比份数' : 'Parts'))
  page.togglePreparation(5); assert.ok(render().includes(page.words(page.decoction.materials[5].preparation)))
  page.applyRoute({ reading: 'eczema-20111110' }); assert.equal(page.decoction.course.days, null)
  assert.ok(render().includes(locale === 'zh-CN' ? '不补写疗程' : 'no treatment course is invented'))
 }
 const markup = readFileSync(new URL('pages/casebook/casebook.wxml', root), 'utf8')
 assert.match(markup, /decoction-step/); assert.doesNotMatch(markup, /processing-tabs|processing-scene/)
})

test('Compiled cases place their own named formula before processing and expand the materials-to-decoction connection', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { book } = casebook(locale)
  for (const reading of book.CASEBOOK_READINGS) {
   const { page, render } = casebook(locale, false, { reading: reading.id })
   assert.equal(page.formulaContextExpanded, false)
   assert.equal(page.formulaContext.name, page.reading.formula)
   assert.ok(render().includes(page.words(reading.formula)))
   page.formulaContextExpanded = true
   for (const step of page.formulaContext.steps) {
    assert.ok(render().includes(page.words(step.title))); assert.ok(render().includes(page.words(step.body)))
   }
   assert.equal(page.formulaContext.ingredientCount, reading.prescription.length)
   assert.ok(render().includes(page.words(reading.compatibility)))
  }
 }
})

test('Formula basics live inside the casebook, support exact deep links and return to cases without relabeling case prescriptions', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const overview = casebook(locale)
  overview.page.openFormulaLibrary(); assert.equal(overview.navigation.at(-1).url, '/pages/casebook/casebook?view=formulas')
  for (const id of ['sijunzi', 'siwu', 'baohe', 'suanzaoren', 'erchen', 'guizhi']) {
   const linked = casebook(locale, false, { view: 'formulas', formula: id }, 1)
   assert.equal(linked.page.formulaMode, true); assert.equal(linked.page.formulaLessonId, id)
   assert.ok(linked.render().includes(id)); linked.page.back()
   assert.equal(linked.navigation.at(-1).type, 'replace'); assert.equal(linked.navigation.at(-1).url, '/pages/casebook/casebook')
  }
  const invalid = casebook(locale, false, { view: 'formulas', formula: 'not-a-formula' })
  assert.equal(invalid.page.formulaLessonId, '')
 }
})
