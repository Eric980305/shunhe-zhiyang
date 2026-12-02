import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { auditWechatMedia } from '../scripts/check-wechat-media.mjs'
import { pathToFileURL } from 'node:url'

const root = process.env.GARDEN_RENDER_BUILD ? pathToFileURL(process.env.GARDEN_RENDER_BUILD.replace(/\/$/,'')+'/') : new URL('../unpackage/dist/build/mp-weixin/', import.meta.url)
const file = new URL('components/ClinicWorkshop.js', root)
const hasBuild = existsSync(file)
function workshop(locale = 'zh-CN', stored, unavailable = false, random = () => 0.5) {
 let definition, saved = stored, copied
 const navigation = []
 const localeState = { current: locale }
 const query = { in() { return this }, select() { return this }, boundingClientRect() { return this }, selectViewport() { return this }, scrollOffset() { return this }, exec(callback) { callback([{ top: 500 }, { scrollTop: 0 }]) } }
 const vendor = {
  sr: value => value, _export_sfc: (component, properties) => Object.assign(component, Object.fromEntries(properties)),
  e: (...branches) => Object.assign({}, ...branches), t: value => String(value ?? ''), n: value => value,
  f: (items, render) => Array.from(items, render), o: handler => handler, p: props => props, s: value => value,
  index: { getStorageSync() { if (unavailable) throw Error('Unavailable'); return saved }, setStorageSync(key, value) { assert.equal(key, 'shunhe_clinic_workshop_v1'); if (unavailable) throw Error('Unavailable'); saved = JSON.parse(JSON.stringify(value)) }, showModal(options) { options.success({ confirm: true }) }, pageScrollTo() {}, createSelectorQuery() { return query }, showToast() {}, navigateTo(options) { navigation.push(options.url) }, setClipboardData(options) { copied = options.data; options.success() } }
 }
 // Resolve the same compiled relative dependencies as the Mini Program runtime.
 const modules = new Map([
  [new URL('common/vendor.js', root).href, vendor],
  [new URL('common/api.js', root).href, { accountState: { user: null } }],
  [new URL('common/i18n.js', root).href, { localeState, tr: (zh, en) => localeState.current === 'en-US' ? en : zh }],
  [new URL('common/garden-access.js', root).href, { openOwnGarden: () => vendor.index.navigateTo({ url: '/pages/herb-garden/garden' }) }]
 ])
 function load(url) {
  if (modules.has(url.href)) return modules.get(url.href)
  const exports = {}; modules.set(url.href, exports)
  runInNewContext(readFileSync(url, 'utf8'), { exports, Math: Object.assign(Object.create(Math), { random }), require: name => load(new URL(name, url)) })
  return exports
 }
 const herbs = load(new URL('common/clinic-herbs.js', root)), game = load(new URL('common/clinic-workshop.js', root)), journey = load(new URL('common/clinic-journey.js', root))
 runInNewContext(readFileSync(file, 'utf8'), { require: name => load(new URL(name, file)), wx: { createComponent(component) { definition = component } } })
 const page = definition.data()
 page.$nextTick = callback => callback(); page.$refs = {}
 for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 definition.mounted.call(page)
 return { page, game, herbs, journey, navigation, saved: () => saved, copied: () => copied, render: () => JSON.stringify(definition.render.call(page, page, [], {}, {}, page, page)) }
}

test('Compiled five-question learning collects a first herb, opens its cabinet, and resumes the remaining round', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const c = workshop(locale), page = c.page
  page.beginReview(); const first = page.question
  assert.equal(new Set(page.run.questions.map(id => id.split(':')[0])).size, 5)
  assert.match(c.render(), locale === 'zh-CN' ? /未收集的答对就点亮/ : /Correct answers collect new herbs/)
  page.answer(first.answer, page.run.serial, page.run.index)
  assert.equal(page.progress.collected[0], first.herb.id)
  assert.match(c.render(), locale === 'zh-CN' ? /已收集，去药柜看看/ : /Collected · view in cabinet/)
  page.bringHome(); assert.equal(page.screen, 'hall'); assert.equal(page.selectedHerb.id, first.herb.id)
  assert.match(c.render(), locale === 'zh-CN' ? /继续本轮学习/ : /Continue this round/)
  assert.equal(page.encounterState(first.herb.id).action, locale === 'zh-CN' ? '查看介绍' : 'Read introduction')
  const question = JSON.stringify(page.questionAt(page.run, 1))
  page.returnToReview(); assert.equal(page.screen, 'quiz'); assert.equal(JSON.stringify(page.question), question)
  assert.equal(page.progress.xp, 10); assert.equal(c.saved().collected.length, 1)
 }
})

test('Compiled learning alternates new and collected herbs after a completed first round and keeps cabinet continuation', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const c = workshop(locale), page = c.page
  page.beginReview()
  for (let index = 0; index < 5; index++) {
   page.answer(page.question.answer, page.run.serial, page.run.index)
   page.advance(page.run.serial, page.run.index)
  }
  const known = new Set(page.progress.collected)
  page.beginReview()
  assert.deepEqual(Array.from(page.run.questions, id => known.has(id.split(':')[0])), [false, true, false, true, false])
  const question = JSON.stringify(page.questionAt(page.run, 1))
  page.answer(page.question.answer, page.run.serial, page.run.index)
  page.bringHome(); page.returnToReview()
  assert.equal(JSON.stringify(page.question), question)
  assert.equal(known.has(page.question.herb.id), true)
  const count = page.progress.collected.length, xp = page.progress.xp
  page.answer(page.question.answer, page.run.serial, page.run.index)
  assert.equal(page.progress.collected.length, count); assert.equal(page.progress.xp, xp + 10)
  assert.match(c.render(), locale === 'zh-CN' ? /已收集，去药柜看看/ : /Collected · view in cabinet/)
  const restored = workshop(locale, c.saved()).page
  restored.beginReview(); assert.equal(JSON.stringify(restored.question), question); assert.equal(restored.answered, true)
 }
})

test('Compiled wrong review retries use new angles and preserve pending choices and revision after reload', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const c = workshop(locale), page = c.page
  page.beginReview(); const first = page.question, serial = page.run.serial
  page.answer(first.options.find(item => item.id !== first.answer).id, serial, 0)
  assert.match(c.render(), locale === 'zh-CN' ? /换题再试/ : /Try a new question/)
  page.retryReview(serial, 0, 0)
  assert.equal(page.run.revision, 1); assert.equal(page.answered, false)
  assert.notEqual(page.question.prompt.zh, first.prompt.zh); assert.equal(page.question.herb.id, first.herb.id)
  const pending = JSON.stringify(page.question), restored = workshop(locale, c.saved()).page
  restored.openPlayerActivity(); assert.equal(JSON.stringify(restored.question), pending)
  restored.answer(restored.question.answer, serial, 0, 0); assert.equal(restored.progress.xp, 0)
  restored.answer(restored.question.answer, serial, 0, 1); assert.equal(restored.progress.xp, 10)
  assert.equal(restored.progress.collected.length, 1)
 }
})

test('Compiled old correct review offers explicit collection without replaying its XP', { skip: !hasBuild }, () => {
 const old = { version: 3, legacyXp: 0, xp: 10, correct: 1, collected: [], read: [], serial: 1,
  run: { serial: 1, mode: 'review', questions: ['baizhu:recognize', 'baizhu:category', 'huangqi:recognize', 'huangqi:category', 'gancao:recognize'], index: 0, answers: ['baizhu'] } }
 const c = workshop('zh-CN', old), page = c.page
 page.openPlayerActivity(); assert.equal(page.progress.collected.length, 0)
 assert.match(c.render(), /点亮，去药柜看看/)
 page.bringHome(); assert.equal(page.progress.xp, 10); assert.equal(page.progress.collected[0], 'baizhu')
 assert.equal(page.selectedHerb.id, 'baizhu'); assert.equal(page.run.index, 1)
})

test('Compiled introduction keeps a usable Continue answering entry after a wrong collected herb loses the trail cue', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render } = workshop(locale)
  page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
  page.practiceHerb('baizhu'); const wrong = page.question
  page.answer(wrong.options.find(item => item.id !== 'baizhu').id, page.run.serial, 0); page.retryEncounter()
  page.beginEncounter('gancao'); page.pauseQuiz(); page.beginEncounter('baizhu')
  assert.equal(page.selectedHerb.id, 'baizhu')
  assert.ok(render().includes(locale === 'zh-CN' ? '继续答题' : 'Continue answering'))
  page.continueHerb('baizhu')
  assert.equal(page.screen, 'quiz'); assert.equal(page.question.answer, 'baizhu')
  assert.notEqual(page.question.prompt.zh, wrong.prompt.zh)
  const resumed = JSON.stringify(page.question)
  page.pauseQuiz(); page.readHerb('baizhu'); page.continueHerb('baizhu')
  assert.equal(JSON.stringify(page.question), resumed)
  assert.equal(page.progress.xp, 10)
 }
})

test('Compiled route has one continuation cue and two collection states, independent of saved tasks', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render, saved } = workshop(locale)
  page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
  page.practiceHerb('baizhu'); page.answer(page.question.options.find(item => item.id !== 'baizhu').id, page.run.serial, 0); page.retryEncounter()
  page.beginEncounter('gancao'); page.pauseQuiz()
  assert.equal((render().match(locale === 'zh-CN' ? /:"继续答题"/g : /:"Continue"/g) || []).length, 1)
  assert.equal(page.encounterState('baizhu').current, false)
  assert.equal(page.encounterState('baizhu').collected, true)
  assert.equal(page.encounterState('gancao').current, true)
  assert.equal(page.encounterState('gancao').collected, false)
  assert.doesNotMatch(render(), /题目已保留|再认一认|Question saved|Revisit this herb/)
  const restored = workshop(locale, saved()).page
  restored.openRoute('bamboo')
  assert.equal(restored.encounterState('gancao').current, true)
  restored.beginEncounter('baizhu'); assert.equal(restored.selectedHerb.id, 'baizhu')
  assert.equal(restored.progress.xp, 10)
 }
})

test('Compiled herb-detail action enters the hall drawer with peer cards, without reopening the introduction', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render } = workshop(locale)
  page.go('atlas'); page.readHerb('baizhu'); page.showHerbDrawer('baizhu')
  assert.equal(page.screen, 'hall'); assert.equal(page.dialogRegion.id, 'qi')
  assert.equal(page.selectedHerbId, ''); assert.equal(page.drawerScrollTarget, '')
  assert.ok(render().includes(locale === 'zh-CN' ? '认识本草' : 'Meet the medicinal materials'))
  assert.ok(render().includes(page.words(page.herbs.find(herb => herb.id === 'huangqi').name)))
  assert.doesNotMatch(render(), /本草药柜|Herb cabinet/)
  page.readHerb('dangshen'); page.showHerbDrawer('dangshen')
  assert.equal(page.drawerScrollTarget, 'drawer-herb-dangshen')
  assert.equal(page.cabinetArrivalId, 'dangshen')
  assert.equal(page.progress.xp, 0); assert.equal(page.progress.collected.length, 0)
 }
})

test('Fresh WeChat uses every answer position and resumes the saved shuffled choices in both languages', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, render } = workshop(locale), positions = [0, 0, 0, 0], patterns = []
  for (let round = 0; round < 16; round++) {
   page.beginReview(); let pattern = ''
   for (let index = 0; index < 5; index++) {
    const question = page.question, position = question.options.findIndex(option => option.id === question.answer)
    positions[position]++; pattern += 'ABCD'[position]
    const before = JSON.stringify(question.options)
    for (const option of question.options) assert.ok(render().includes(page.words(option.name)))
    page.answer(question.answer, page.run.serial, index); assert.equal(page.answerCorrect, true)
    if (index === 0) {
     const resumed = workshop(locale, saved()).page
     assert.equal(resumed.answered, true); assert.equal(resumed.answerCorrect, true)
     assert.equal(JSON.stringify(resumed.question.options), before)
    }
    page.advance(page.run.serial, index)
   }
   patterns.push(pattern)
  }
  assert.ok(positions.every(count => count >= 8), 'Compiled answer distribution: ' + positions)
  assert.ok(new Set(patterns).size >= 8); assert.equal(page.progress.correct, 80)
  assert.equal(page.progress.xp, 800); assert.equal(page.progress.collected.length, 42)
 }
})

test('Fresh WeChat avatar covers all 45 portraits without changing a saved pending round', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, render } = workshop(locale)
  page.beginReview(); const before = JSON.stringify(saved())
  for (const appearance of [null, ...['child', 'youth', 'middle', 'older'].flatMap(ageBand => ['male', 'female'].map(gender => ({ ageBand, gender })))]) {
   page.appearance = appearance
   for (const [index, xp] of [0, 120, 300, 600, 1000].entries()) {
    page.progress.xp = xp
    assert.equal(page.avatar.column, index); assert.equal(page.avatar.row === 0, appearance === null)
    assert.ok(render().includes('/static/clinic/avatars.jpg'))
    if (index === 4) assert.match(page.avatarLabel, locale === 'zh-CN' ? /中医大师/ : /medicine master/)
   }
  }
  assert.equal(JSON.stringify(saved()), before)
 }
})

test('Fresh WeChat connects all six stories to their herb, homecoming and notebook without a second reward', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, journey, saved, render } = workshop(locale)
  page.openGuide()
  assert.match(render(), locale === 'zh-CN' ? /手记 0\/6/ : /Notebook 0\/6/)
  for (const chapter of journey.CLINIC_CHAPTERS) {
   page.journey.completed.push(chapter.id)
   assert.equal(page.activeOuting.stage, 'gather'); page.followGuide(); assert.equal(page.targetHerbId, chapter.herb)
   page.beginEncounter(chapter.herb); page.hintOpen = true; assert.doesNotThrow(render)
   page.answer(page.question.answer, page.run.serial, page.run.index); assert.doesNotThrow(render)
   const xp = page.progress.xp; page.go('hall'); page.followGuide()
   assert.equal(page.selectedHerb.id, chapter.herb); assert.equal(page.cabinetArrivalId, chapter.herb); assert.equal(page.homecomingComplete, true)
   page.bringHome(); assert.equal(saved().xp, xp); page.closeCabinet(); page.openNotebook()
   assert.ok(render().includes(page.words(chapter.stamp))); page.closeCabinet()
  }
  assert.equal(page.outingsDone, 6); assert.equal(saved().xp, 60); assert.ok(page.remainingHerb)
  page.followGuide(); assert.equal(page.targetHerbId, page.remainingHerb.id); assert.doesNotThrow(render)
 }
})

test('Actual WeChat notebook follows the story while player controls retain a pending review', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, navigation, render } = workshop(locale)
  page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.go('hall')
  const before = JSON.stringify(saved()), serial = page.run.serial
  assert.equal(page.panel, '')
  assert.ok(!render().includes(page.guideAction), 'Guide action stays outside the initial hall viewport')
  page.openGuide(); assert.equal(page.panel, 'guide'); assert.ok(render().includes(page.guideAction))
  page.openNotebook(); assert.equal(page.panel, 'notebook'); assert.doesNotThrow(render)
  assert.equal(page.closeOverlay(), true); assert.equal(page.closeOverlay(), false)
  page.openGuide(); page.followGuide(); assert.equal(navigation.at(-1), '/pages/journey/journey?chapter=door'); assert.equal(page.panel, '')
  assert.equal(page.screen, 'hall')
  page.openPlayerActivity(); assert.equal(page.screen, 'quiz')
  assert.equal(page.run.serial, serial); assert.equal(page.answered, true)
  assert.equal(JSON.stringify(saved()), before)
 }
})

test('Actual WeChat hall opens the casebook without changing an answered pending round', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, navigation, render } = workshop(locale)
  page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.go('hall')
  const before = JSON.stringify(saved()); assert.match(render(), locale === 'zh-CN' ? /医案簿/ : /Casebook/)
  page.openCasebook(); assert.equal(navigation.at(-1), '/pages/casebook/casebook')
  page.openSeasonal(); assert.equal(navigation.at(-1), '/pages/seasonal/seasonal')
  assert.equal(JSON.stringify(saved()), before); assert.equal(page.answered, true); assert.doesNotThrow(render)
 }
})

test('Fresh WeChat packages the gathering game within the project media and main-package budgets', () => {
 if (process.env.WELLNESS_MP_BUILD_QA === '1') assert.ok(hasBuild, 'Compile WeChat before required QA')
 if (!hasBuild) return
 const component = readFileSync(new URL('components/ClinicWorkshop.wxml', root), 'utf8')
 assert.match(component, /category-drawer/); assert.match(component, /nav-gather/); assert.doesNotMatch(component, /focus-button|start-order|cancel-order/)
 for (const name of ['apothecary.jpg', 'visitor-musician.png', 'visitor-scholar.png']) assert.equal(existsSync(new URL('static/clinic/' + name, root)), false)
 const audit = auditWechatMedia(root.pathname); assert.deepEqual(audit.oversized, []); assert.equal(audit.mediaExceeded, false); assert.ok(audit.mainBytes < 2 * 1024 * 1024); assert.ok(audit.subpackages.every(pkg => pkg.bytes < 2 * 1024 * 1024)); assert.ok(audit.totalBytes < 20 * 1024 * 1024)
 const clinicMedia = audit.media.filter(image => /^pages\/herb-garden\/static\/clinic\/(interior-v1\.jpg|physician-v1\.png|visitors-v1\.png)$/.test(image.path))
 const clinicBytes = clinicMedia.reduce((sum, image) => sum + image.bytes, 0)
 assert.equal(clinicMedia.length, 0, 'The exact clinic images are preloaded and cached outside the WeChat package')
 assert.equal(clinicBytes, 0)
 assert.ok(audit.mediaBytes < 200000, 'Every image and audio file counts toward the same aggregate media budget')
 const hd = readFileSync(new URL('../assets/clinic-avatars-hd.jpg', import.meta.url))
 assert.ok(audit.media.every(image => !readFileSync(new URL(image.path, root)).equals(hd)), 'HD atlas is delivered outside the WeChat code package')
 assert.match(readFileSync(new URL('common/clinic-avatar-image.js', root), 'utf8'), /https:\/\/health\.linkwise\.site\/app-assets\/clinic\/avatars-/)
})

test('Actual WeChat renderer opens all drawers and 42 details without collecting through reading in both languages', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render, copied } = workshop(locale)
  assert.match(render(), locale === 'zh-CN' ? /寻百草/ : /Gather herbs/)
  assert.equal(page.regions.length, 12)
  for (const region of page.regions) {
   page.openDrawer(region.id); assert.ok(render().includes(page.words(region.name)))
   const drawerRender = render()
   for (const herb of region.herbs) assert.ok(drawerRender.includes(JSON.stringify(page.sprite(herb)).slice(1, -1)), 'Missing drawer image for ' + herb.id)
   for (const herb of region.herbs) {
    page.readHerb(herb.id); page.detailMoreOpen = true; assert.ok(render().includes(page.words(herb.question))); assert.ok(render().includes(page.words(herb.distribution.regions))); assert.ok(render().includes(page.words(herb.distribution.context))); page.copySource(herb.distribution); assert.equal(copied(), herb.distribution.url)
    page.copySource(herb); assert.ok(copied().includes(herb.url))
    page.selectedHerbId = ''; assert.ok(render().includes(page.words(region.name)))
   }
   page.closeCabinet(); assert.equal(page.dialogRegion, null)
  }
  assert.equal(page.progress.read.length, 42); assert.equal(page.progress.collected.length, 0); assert.equal(page.progress.xp, 0)
  page.panel = 'levels'; assert.ok(render().includes('1000'))
  page.panel = 'rules'; assert.match(render(), locale === 'zh-CN' ? /阅读不代替采集/ : /Reading a locked entry does not collect it/)
 }
})

test('Actual WeChat renderer completes every gathering encounter with persistent, duplicate-safe rewards', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, herbs, render, saved } = workshop(locale)
  for (const herb of herbs.CLINIC_HERBS) {
   page.seekHerb(herb.id); assert.equal(page.screen, 'route'); assert.equal(page.routeIntroOpen, false)
   assert.ok(!render().includes(page.words(page.routeNameStory)))
   page.routeIntroOpen = true; assert.ok(render().includes(page.words(page.routeNameStory)))
   assert.ok(!render().includes(locale === 'zh-CN' ? '开始这一味的辨认' : 'Identify the selected material'))
   page.beginEncounter(herb.id); assert.equal(page.routeIntroOpen, false); assert.ok(render().includes(page.words(page.question.prompt)))
   const serial = page.run.serial, index = page.run.index
   page.answer(page.question.answer, serial, index); assert.match(render(), locale === 'zh-CN' ? /答对了/ : /Correct!/)
   const xp = page.progress.xp; page.answer(page.question.answer, serial, index); assert.equal(page.progress.xp, xp)
   page.advance(serial, index); assert.equal(page.screen, 'route'); assert.doesNotThrow(render)
  }
  assert.equal(page.progress.collected.length, 42); assert.equal(saved().xp, 420)
  for (const region of page.regions) {
   page.openDrawer(region.id); const drawerRender = render()
   for (const herb of region.herbs) assert.ok(drawerRender.includes(JSON.stringify(page.sprite(herb)).slice(1, -1)), 'Collected image missing for ' + herb.id)
   page.closeCabinet()
  }
  page.go('atlas'); assert.ok(render().includes(locale === 'zh-CN' ? '已采集' : 'Collected'))
 }
})

test('Actual WeChat review, wrong answers, navigation, reload and unavailable storage preserve the reward boundary', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const first = workshop(locale); const page = first.page
  page.beginEncounter('baizhu'); page.answer(page.question.options.find(option => option.id !== page.question.answer).id, page.run.serial, 0)
  assert.match(first.render(), locale === 'zh-CN' ? /本题不加分、不采集/ : /No XP or collection/)
  assert.equal(page.progress.xp, 0); assert.equal(page.progress.collected.length, 0)
  page.leaveRun(); page.beginReview()
  for (let i = 0; i < 5; i++) {
   page.answer(page.question.answer, page.run.serial, i); assert.doesNotThrow(first.render)
   const resumed = workshop(locale, first.saved()); assert.equal(resumed.page.progress.xp, (i + 1) * 10)
   assert.match(resumed.render(), locale === 'zh-CN' ? /继续学习/ : /Continue learning/); resumed.page.openPlayerActivity(); assert.match(resumed.render(), locale === 'zh-CN' ? /答对了/ : /Correct!/)
   resumed.page.answer(resumed.page.question.answer, resumed.page.run.serial, i); assert.equal(resumed.page.progress.xp, (i + 1) * 10)
   page.advance(page.run.serial, i)
  }
  assert.equal(page.screen, 'summary'); assert.equal(page.roundCorrect, 5); assert.equal(page.progress.collected.length, 5); assert.doesNotThrow(first.render)
  page.beginReview(); page.go('hall'); assert.match(first.render(), locale === 'zh-CN' ? /继续学习/ : /Continue learning/)
  page.leaveRun(); assert.equal(page.progress.xp, 50); assert.equal(page.run, null)
 }
 const failed = workshop('en-US', null, true); failed.page.beginEncounter('fuling'); failed.page.answer(failed.page.question.answer, failed.page.run.serial, 0)
 assert.match(failed.render(), /cannot save progress/); assert.equal(failed.page.progress.xp, 10)
 const migrated = workshop('zh-CN', { version: 2, xp: 149, discovered: ['dangshen'], mastered: ['baizhu:bran'] }); assert.equal(migrated.page.progress.xp, 149); assert.equal(migrated.page.isCollected('dangshen'), false); assert.equal(migrated.page.isCollected('baizhu'), true)
})


test('Actual WeChat pause and activity selectors resume the chosen herb or review with exact saved choices', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, render } = workshop(locale)
  page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.advance(page.run.serial, 0)
  const review = JSON.stringify(page.run)
  page.practiceHerb('baizhu'); const first = JSON.stringify(page.run), choices = JSON.stringify(page.question.options)
  assert.equal(page.question.herb.id, 'baizhu'); assert.doesNotThrow(render)
  page.pauseQuiz(); assert.equal(page.screen, 'route'); assert.equal(page.routeId, 'bamboo')
  assert.match(render(), locale === 'zh-CN' ? /继续答题/ : /Continue/)
  page.beginEncounter('suanzaoren'); assert.equal(page.question.herb.id, 'suanzaoren')
  page.answer(page.question.answer, page.run.serial, 0); const answered = JSON.stringify(page.run), xp = page.progress.xp
  page.pauseQuiz(); assert.equal(page.routeId, 'pine'); assert.doesNotThrow(render)
  const resumed = workshop(locale, saved()).page
  resumed.practiceHerb('baizhu'); assert.equal(JSON.stringify(resumed.run), first); assert.equal(JSON.stringify(resumed.question.options), choices)
  resumed.openPlayerActivity(); assert.equal(JSON.stringify(resumed.run), review)
  resumed.pauseQuiz(); assert.equal(resumed.screen, 'hall'); assert.ok(resumed.reviewRun)
  resumed.beginEncounter('suanzaoren'); assert.equal(resumed.run, null); assert.equal(JSON.stringify(resumed.herbActivity('suanzaoren')), answered); assert.equal(resumed.selectedHerb.id, 'suanzaoren')
  assert.equal(resumed.progress.xp, xp)
 }
})


test('Actual WeChat keeps study End beside its count and never ends the selected herb', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, render } = workshop(locale)
  assert.match(render(), locale === 'zh-CN' ? /开始学习/ : /Start learning/)
  page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.pauseQuiz()
  assert.match(render(), locale === 'zh-CN' ? /继续学习/ : /Continue learning/)
  assert.match(render(), locale === 'zh-CN' ? /已答1\/5题/ : /Answered 1\/5/)
  assert.match(render(), locale === 'zh-CN' ? /结束本轮学习/ : /End this learning round/)
  page.practiceHerb('baizhu'); const herb = JSON.stringify(page.run), choices = JSON.stringify(page.question.options)
  page.hintOpen = true; assert.match(render(), locale === 'zh-CN' ? /答题提示/ : /Question hint/)
  page.endReview(); assert.equal(page.reviewRun, null); assert.equal(JSON.stringify(page.run), herb)
  assert.equal(JSON.stringify(page.question.options), choices); assert.equal(page.progress.xp, 10)
  const resumed = workshop(locale, saved()).page
  resumed.practiceHerb('baizhu'); assert.equal(JSON.stringify(resumed.run), herb)
  resumed.openPlayerActivity(); assert.match(resumed.playerActionTitle, locale === 'zh-CN' ? /继续学习/ : /Continue learning/)
  resumed.pauseQuiz(); assert.equal(resumed.screen, 'hall'); assert.ok(resumed.reviewRun)
 }
})


test('Actual WeChat detail shows the selected herb illustration before advanced material and resets disclosure', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, render } = workshop(locale)
  page.beginReview(); const run = JSON.stringify(page.run), xp = page.progress.xp
  page.readHerb('shanzha'); const herb = page.selectedHerb
  assert.equal(page.detailMoreOpen, false)
  const basic = render()
  assert.ok(basic.includes('/static/clinic/herbs-atlas.jpg'))
  assert.ok(basic.includes(JSON.stringify(page.sprite(herb)).slice(1, -1)))
  assert.ok(basic.includes(page.words(herb.caution)))
  assert.ok(basic.includes(page.words(herb.distribution.context)))
  // Compiled text bindings may be hoisted; DOM visibility is verified in the browser fixture.
  page.detailMoreOpen = true; assert.ok(render().includes(page.words(herb.question)))
  assert.ok(render().includes(page.words(herb.distribution.regions)))
  page.readHerb('huangqi'); assert.equal(page.detailMoreOpen, false)
  assert.equal(JSON.stringify(page.run), run); assert.equal(page.progress.xp, xp)
 }
})

test('Compiled trail retry highlights a missed herb and changes its clue, while correct entries read their cabinet introduction', { skip: !hasBuild }, () => {
 for (const locale of ['zh-CN', 'en-US']) {
  const { page, saved, render } = workshop(locale)
  assert.ok(!render().includes(locale === 'zh-CN' ? '我的本草药园' : 'My herb garden'))
  page.go('map'); assert.ok(render().includes(locale === 'zh-CN' ? '我的本草药园' : 'My herb garden'))
  page.beginReview(); const review = JSON.stringify(page.run)
  page.beginEncounter('gancao'); const old = page.question
  page.answer(old.options.find(item => item.id !== old.answer).id, page.run.serial, 0)
  page.retryEncounter(); assert.equal(page.screen, 'route'); assert.equal(page.targetHerbId, 'gancao'); assert.equal(page.needsPractice('gancao'), true)
  assert.match(render(), locale === 'zh-CN' ? /继续答题/ : /Continue/)
  assert.ok(!render().includes(locale === 'zh-CN' ? '开始这一味的辨认' : 'Identify the selected material'))
  page.beginEncounter('gancao'); const fresh = page.question
  assert.notEqual(fresh.prompt.zh, old.prompt.zh); assert.notEqual(fresh.prompt.en, old.prompt.en); assert.equal(fresh.answer, 'gancao')
  assert.ok(render().includes(page.words(fresh.prompt)))
  const resumed = workshop(locale, saved()).page; resumed.beginEncounter('gancao')
  assert.equal(JSON.stringify(resumed.question), JSON.stringify(fresh))
  page.answer(fresh.answer, page.run.serial, 0); page.bringHome()
  assert.equal(page.screen, 'hall'); assert.equal(page.selectedHerb.id, 'gancao'); assert.equal(page.dialogRegion.id, 'qi')
  assert.ok(render().includes(page.words(page.selectedHerb.caution)))
  assert.ok(!render().includes(locale === 'zh-CN' ? '去山野再温习' : 'Review on its trail'))
  assert.equal(JSON.stringify(page.reviewRun), review); assert.equal(page.progress.xp, 10)
  page.closeCabinet(); page.openRoute('bamboo'); page.beginEncounter('gancao')
  assert.equal(page.screen, 'route'); assert.equal(page.selectedHerb.id, 'gancao'); assert.equal(page.progress.xp, 10)
 }
})
