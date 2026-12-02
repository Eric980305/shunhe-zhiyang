import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, access } from 'node:fs/promises'
import { CLINIC_HERBS, HERB_DRAWERS, CLINIC_CASES } from '../common/clinic-herbs.js'
import { freshWorkshop, restoreWorkshop, workshopLevel, CLINIC_LEVELS, GATHERING_ROUTES, HERB_CLUES, routeHerbs, routeForHerb, clinicQuestion, startGathering, startReview, workshopAction } from '../common/clinic-workshop.js'

const act = (state, type, fields = {}) => workshopAction(state, { type, serial: state.run?.serial, index: state.run?.index, ...fields })
const answer = state => act(state, 'answer', { option: clinicQuestion(state.run).answer })
const reload = state => restoreWorkshop(JSON.parse(JSON.stringify(state)))

test('Review choices use all four answer positions instead of the repeated AACAA key', () => {
 let state = freshWorkshop(); const positions = [0, 0, 0, 0], patterns = []
 for (let round = 0; round < 16; round++) {
  state = startReview(state, () => 0.5); let pattern = ''
  for (let index = 0; index < 5; index++) {
   const question = clinicQuestion(state.run), position = question.options.findIndex(option => option.id === question.answer)
   positions[position]++; pattern += 'ABCD'[position]
   state = act(answer(state), 'advance')
  }
  patterns.push(pattern)
 }
 assert.ok(positions.every(count => count >= 8), 'Each position must occur across the deterministic 80-question sample: ' + positions)
 assert.ok(new Set(patterns).size >= 8, 'Successive rounds must not expose a fixed answer-letter key')
})

test('Each new activity saves its own choice seed and reload preserves options and committed answers', () => {
 for (const start of [(state, random) => startReview(state, random), (state, random) => startGathering(state, 'baizhu', random)]) {
  const first = start(freshWorkshop(), () => 0.125), second = start(freshWorkshop(), () => 0.875)
  assert.equal(first.run.choiceVersion, 2); assert.equal(first.run.choiceSeed, 536870912)
  assert.equal(second.run.choiceSeed, 3758096384)
  const choices = state => state.run.questions.map((id, index) => clinicQuestion(state.run, index).options.map(option => option.id))
  assert.notDeepEqual(choices(first), choices(second), 'Fresh runs must use their own persisted entropy')
  assert.deepEqual(reload(first), first); assert.deepEqual(choices(reload(first)), choices(first))
  const committed = answer(first)
  assert.deepEqual(reload(committed), committed); assert.deepEqual(choices(reload(committed)), choices(first))
  const resumed = reload(committed); assert.equal(answer(resumed), resumed)
 }
})

test('Unfinished legacy rounds retain their original option order while unsupported shuffle data is rejected', () => {
 const legacy = { version: 3, legacyXp: 0, xp: 10, correct: 1, collected: [], read: [], serial: 1,
  run: { serial: 1, mode: 'review', questions: ['baizhu:recognize', 'baizhu:category', 'huangqi:recognize', 'huangqi:category', 'gancao:recognize'], index: 1, answers: ['baizhu'] } }
 const expected = [['baizhu', 'baishao', 'chenpi', 'maiya'], ['qi', 'wind', 'phlegm', 'heat'], ['danggui', 'fuling', 'huangqi', 'chenpi'], ['qi', 'blood', 'flow', 'phlegm'], ['gancao', 'jineijin', 'lianzi', 'danshen']]
 assert.deepEqual(reload(legacy), { ...legacy, pausedRuns: [], gatherHistory: {}, gatherFocus: '', studyQuestions: { baizhu: 'baizhu:recognize' } })
 assert.deepEqual(legacy.run.questions.map((id, index) => clinicQuestion(reload(legacy).run, index).options.map(option => option.id)), expected)
 const modern = answer(startReview(freshWorkshop(), () => 0.5))
 for (const fields of [{ choiceVersion: 3 }, { choiceSeed: -1 }, { choiceSeed: 2 ** 32 }, { choiceSeed: 0.5 }, { choiceVersion: undefined }, { choiceSeed: undefined }]) {
  const broken = { ...modern, run: { ...modern.run, ...fields } }
  const restored = reload(broken)
  assert.equal(restored.run, null); assert.equal(restored.xp, 10)
 }
})

test('All 42 sourced herbs have bilingual recognition clues, one reachable route, and four unique choices', async () => {
 assert.equal(CLINIC_HERBS.length, 42); assert.equal(HERB_DRAWERS.length, 12); assert.equal(GATHERING_ROUTES.length, 5)
 assert.equal(Object.keys(HERB_CLUES).length, 42)
 const routed = GATHERING_ROUTES.flatMap(route => routeHerbs(route.id).map(herb => herb.id))
 assert.equal(routed.length, 42); assert.equal(new Set(routed).size, 42)
 for (const herb of CLINIC_HERBS) {
  assert.ok(Number.isInteger(herb.sprite) && herb.sprite >= 0 && herb.sprite < 42, 'Each herb has a stable artwork identity')
  assert.ok(routeForHerb(herb.id)); assert.match(herb.url, /^https:\/\//)
  for (const copy of [herb.name, herb.question, herb.nature, herb.caution, HERB_CLUES[herb.id]]) { assert.ok(copy.zh.trim()); assert.ok(copy.en.trim()); assert.doesNotMatch(copy.en, /[\u4e00-\u9fff]/) }
  const state = startGathering(freshWorkshop(), herb.id), question = clinicQuestion(state.run)
  assert.equal(question.options.length, 4); assert.equal(new Set(question.options.map(option => option.id)).size, 4)
  assert.ok(question.options.some(option => option.id === question.answer)); assert.deepEqual(clinicQuestion(reload(state).run), question)
  assert.ok(question.explanation.zh.length > 20); assert.ok(question.explanation.en.length > 30)
 }
 assert.equal(new Set(CLINIC_HERBS.map(herb => herb.sprite)).size, 42, 'Every herb has its own illustration')
 for (const file of ['hall.jpg', 'gathering-map.jpg', 'herbs-atlas.jpg', 'visitor-apprentice.png']) await access(new URL('../static/clinic/' + file, import.meta.url))
})

test('All herbs are collectible; reading never collects; a committed answer pays exactly once across reloads', () => {
 let state = freshWorkshop()
 for (const herb of CLINIC_HERBS) state = act(state, 'read', { herbId: herb.id })
 assert.equal(state.read.length, 42); assert.equal(state.collected.length, 0); assert.equal(state.xp, 0)
 for (const herb of CLINIC_HERBS) {
  state = startGathering(state, herb.id)
  assert.equal(startGathering(state, herb.id), state)
  const xp = state.xp
  state = answer(reload(state)); assert.equal(state.xp, xp + 10); assert.ok(state.collected.includes(herb.id))
  assert.equal(answer(state), state)
  state = reload(state); assert.equal(answer(state), state)
  state = act(state, 'advance'); assert.deepEqual(reload(state), state)
 }
 assert.equal(state.collected.length, 42); assert.equal(state.correct, 42); assert.equal(state.xp, 420)
 state = answer(startGathering(state, 'baizhu')); assert.equal(state.collected.length, 42); assert.equal(state.xp, 430)
})

test('Wrong and invalid answers never collect or pay, reveal once, and permit a new encounter', () => {
 let state = startGathering(freshWorkshop(), 'baizhu')
 for (const option of [null, 'unknown', '__proto__', 0]) assert.equal(act(state, 'answer', { option }), state)
 assert.equal(act(state, 'advance'), state)
 const question = clinicQuestion(state.run), wrong = question.options.find(option => option.id !== question.answer).id
 state = act(state, 'answer', { option: wrong }); assert.equal(state.correct, 0); assert.equal(state.xp, 0); assert.equal(state.collected.length, 0)
 assert.equal(answer(state), state); assert.deepEqual(reload(state), state)
 state = act(state, 'advance'); state = answer(startGathering(state, 'baizhu'))
 assert.equal(state.xp, 10); assert.deepEqual(state.collected, ['baizhu'])
})

test('Five-question learning covers new angles, grants per-question XP and collects each new herb once', () => {
 let state = freshWorkshop(), seen = new Set(), last = {}
 for (let round = 0; round < 16; round++) {
  state = startReview(state); assert.equal(state.run.questions.length, 5)
  for (let i = 0; i < 5; i++) {
   const question = clinicQuestion(state.run); seen.add(question.herb.id)
   assert.notEqual(question.id, last[question.herb.id]); last[question.herb.id] = question.id
   assert.equal(new Set(question.options.map(option => option.id)).size, 4)
   state = answer(state); const paid = state.xp
   state = reload(state); assert.equal(answer(state), state); assert.equal(state.xp, paid)
   state = act(state, 'advance')
  }
 }
 assert.equal(seen.size, 42); assert.equal(state.correct, 80); assert.equal(state.xp, 800); assert.equal(state.collected.length, 42)
 assert.equal(clinicQuestion(state.run), null)
})

test('Stale serial/index handlers, ending rounds and navigation cannot replay or replace rewards', () => {
 let state = startReview(freshWorkshop()), old = { serial: state.run.serial, index: 0 }
 state = act(answer(state), 'advance')
 for (const type of ['answer', 'advance', 'leave']) assert.equal(workshopAction(state, { type, ...old, option: clinicQuestion(state.run).answer }), state)
 state = act(state, 'leave'); assert.equal(state.run, null); assert.equal(state.xp, 10)
 state = startGathering(state, 'fuling')
 assert.equal(workshopAction(state, { type: 'leave', ...old }), state)
 state = act(state, 'leave'); assert.equal(state.collected.length, 1); assert.equal(reload(state).xp, 10)
 for (const action of [null, {}, { type: 'read', herbId: '__proto__' }, { type: 'answer', serial: 999, index: 0 }]) assert.equal(workshopAction(state, action), state)
 assert.equal(startGathering(state, 'invalid'), state)
})

test('Legacy XP and completed forms migrate separately from reading-only discoveries', () => {
 const state = restoreWorkshop({ version: 2, xp: 349, discovered: CLINIC_HERBS.map(herb => herb.id), mastered: ['baizhu:bran', 'huangqi:honey', 'bad:raw'], run: { serial: 1 } })
 assert.equal(state.version, 3); assert.equal(state.legacyXp, 349); assert.equal(state.xp, 349); assert.equal(state.correct, 0)
 assert.deepEqual(state.collected, ['baizhu', 'huangqi']); assert.equal(state.read.length, 42); assert.equal(state.run, null)
 assert.deepEqual(reload(state), state)
 const v1 = restoreWorkshop({ version: 1, discovered: ['bohe'], mastered: ['bohe:raw'], best: { [CLINIC_CASES[0].legacy]: 100 } })
 assert.ok(v1.legacyXp >= 20); assert.deepEqual(v1.collected, ['bohe']); assert.deepEqual(v1.read, ['bohe'])
})

test('Malformed saves are bounded and reject invalid answer prefixes without losing valid earned history', () => {
 for (const input of [null, '', [], { version: 99 }, { version: 3, correct: Infinity, collected: ['bad'], serial: -1 }, { version: 2, xp: NaN }]) {
  const state = restoreWorkshop(input); assert.equal(state.xp, 0); assert.equal(state.run, null)
 }
 const valid = answer(startGathering(freshWorkshop(), 'baizhu'))
 for (const mutate of [s => s.run.index = 2, s => s.run.answers.push('baizhu'), s => s.run.answers[0] = 'invalid', s => s.run.questions[0] = 'bad:recognize', s => s.run.serial++, s => s.correct = 0, s => s.collected = []]) {
  const broken = structuredClone(valid); mutate(broken)
  const restored = reload(broken); assert.equal(restored.run, null); assert.equal(restored.xp, broken.correct * 10)
 }
 const forgedXp = reload({ ...valid, xp: 99999 }); assert.equal(forgedXp.xp, 10)
 assert.equal(restoreWorkshop({ ...valid, read: ['bad', 'baizhu', 'baizhu'] }).read.length, 1)
})

test('Title thresholds derive from the same XP values displayed by the UI', () => {
 for (let i = 0; i < CLINIC_LEVELS.length; i++) {
  const level = workshopLevel({ xp: CLINIC_LEVELS[i].xp }); assert.equal(level.index, i + 1); assert.equal(level.current, CLINIC_LEVELS[i]); assert.ok(level.percent >= 0 && level.percent <= 100)
 }
 assert.equal(workshopLevel({ xp: 119 }).index, 1); assert.equal(workshopLevel({ xp: 120 }).index, 2)
})

async function component(stored, unavailable = false, confirm = true) {
 const source = await readFile(new URL('../components/ClinicWorkshop.vue', import.meta.url), 'utf8')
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
  .replaceAll(/'\.\.\/common\/([^']+)'/g, (_, path) => JSON.stringify(new URL('../common/' + path, import.meta.url).href))
 const query = { in() { return this }, select(selector) { assert.ok(selector === '.answer-feedback' || /^#encounter-[a-z]+$/.test(selector)); return this }, boundingClientRect() { return this }, selectViewport() { return this }, scrollOffset() { return this }, exec(callback) { callback([{ top: 500 }, { scrollTop: 0 }]) } }
 globalThis.__clinicHarness = { uni: { getStorageSync() { if (unavailable) throw Error('Unavailable'); return saved }, setStorageSync(key, value) { assert.equal(key, 'shunhe_clinic_workshop_v1'); if (unavailable) throw Error('Unavailable'); saved = structuredClone(value) }, showModal(options) { if (typeof confirm === 'function') confirm(options); else options.success({ confirm }) }, pageScrollTo(options) { calls.push({ scroll: options }) }, createSelectorQuery() { calls.push({ selectorQuery: true }); return query }, navigateTo(options) { calls.push({ navigate: options.url }) }, setClipboardData(options) { calls.push(options); options.success() }, showToast() {} } }
 const module = await import('data:text/javascript;base64,' + Buffer.from('const {uni}=globalThis.__clinicHarness;const platformStudyStorage=uni;\n' + script + '\nexport const locale=v=>localeState.current=v;\n//' + Math.random()).toString('base64'))
 delete globalThis.__clinicHarness
 const page = module.default.data()
 page.$nextTick = callback => callback()
 for (const [name, method] of Object.entries(module.default.methods)) page[name] = method.bind(page)
 for (const [name, getter] of Object.entries(module.default.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
 module.default.mounted.call(page)
 return { page, module, calls, saved: () => saved }
}

test('Actual component supports category/detail/back, targeted gathering, collection and source copying', async () => {
 const { page, saved, calls } = await component()
 for (const region of page.regions) {
  page.openDrawer(region.id); assert.equal(page.progress.collected.length, 0)
  for (const herb of region.herbs) { page.readHerb(herb.id); assert.equal(page.selectedHerb, herb); page.selectedHerbId = ''; assert.equal(page.dialogRegion.id, region.id) }
  page.closeCabinet(); assert.equal(page.dialogRegion, null)
 }
 assert.equal(page.progress.read.length, 42); assert.equal(page.progress.xp, 0)
 page.readHerb('dangshen'); page.copySource(page.selectedHerb); assert.match(calls[0].data, /^https:\/\//)
 page.seekHerb('dangshen'); assert.equal(page.screen, 'route'); assert.equal(page.targetHerbId, 'dangshen'); assert.equal(page.dialogRegion, null)
 page.beginEncounter('dangshen'); page.answer(page.question.answer, page.run.serial, page.run.index)
 assert.equal(page.answerCorrect, true); assert.ok(page.isCollected('dangshen')); assert.equal(saved().xp, 10)
 page.advance(page.run.serial, page.run.index); assert.equal(page.screen, 'route'); assert.equal(page.pending, false)
})

test('Actual component retains pending questions on navigation/reload and survives failed storage', async () => {
 const first = await component(undefined, false, false); const page = first.page
 page.beginReview(); const serial = page.run.serial
 page.panel = 'rules'; page.go('map'); assert.equal(page.panel, ''); assert.equal(page.run.serial, serial)
 page.beginEncounter('baizhu'); assert.equal(page.screen, 'quiz'); assert.equal(page.run.mode, 'gather'); assert.equal(page.reviewRun.serial, serial)
 page.openPlayerActivity(); assert.equal(page.screen, 'quiz')
 page.answer(page.question.answer, serial, 0); page.go('atlas'); page.filter = 'qi'; page.search = 'Bai Zhu'
 page.readHerb('baizhu'); page.closeCabinet(); assert.equal(page.filter, 'qi'); assert.equal(page.search, 'Bai Zhu'); assert.equal(page.atlasHerbs.length, 1)
 const resumed = await component(first.saved()); assert.equal(resumed.page.screen, 'hall'); assert.equal(resumed.page.pending, true); resumed.page.go('quiz'); assert.equal(resumed.page.answered, true)
 resumed.page.answer(resumed.page.question.answer, serial, 0); assert.equal(resumed.page.progress.xp, 10)
 resumed.page.leaveRun(); assert.equal(resumed.page.progress.xp, 10); assert.equal(resumed.page.run, null)
 const failed = await component(null, true); failed.page.beginEncounter('fuling'); failed.page.answer(failed.page.question.answer, failed.page.run.serial, 0)
 assert.equal(failed.page.saveFailed, true); assert.equal(failed.page.progress.xp, 10)
 for (const locale of ['zh-CN', 'en-US']) { failed.module.locale(locale); assert.ok(failed.page.words(failed.page.question.prompt)); assert.ok(failed.page.dialogTitle !== undefined) }
})

test('Bringing a herb home finishes its outing through existing reducers and cannot pay twice', async () => {
 const { page, saved } = await component()
 page.journey = { version: 1, chapter: 'door', step: 3, completed: ['door'] }
 assert.equal(page.activeOuting.stage, 'gather')
 page.beginEncounter('chenpi'); page.answer(page.question.answer, page.run.serial, page.run.index)
 assert.equal(page.activeOuting.stage, 'cabinet'); assert.equal(page.progress.xp, 10)
 page.bringHome()
 assert.equal(page.screen, 'hall'); assert.equal(page.dialogRegion.id, 'move'); assert.equal(page.selectedHerb.id, 'chenpi')
 assert.equal(page.outingsDone, 1)
 assert.equal(page.outingsDone, 1); assert.equal(page.activeOuting.chapter.id, 'balance')
 assert.equal(saved().run.index, 1); assert.equal(saved().xp, 10)
 page.bringHome(); assert.equal(saved().xp, 10)
})

test('A novice can retry a wrong encounter and cancel ending it without losing the pending question', async () => {
 const { page } = await component(undefined, false, false)
 page.beginEncounter('chenpi')
 page.answer(page.question.options.find(option => option.id !== page.question.answer).id, page.run.serial, page.run.index)
 const serial = page.run.serial
 page.retryEncounter(); assert.equal(page.screen, 'route'); assert.equal(page.run, null); page.beginEncounter('chenpi'); assert.notEqual(page.run.serial, serial); assert.equal(page.pending, true)
 assert.equal(page.answered, false); assert.equal(page.progress.xp, 0)
 page.hintOpen = true; page.go('hall'); assert.equal(page.hintOpen, false)
 const pending = page.run
 page.leaveRun(); assert.equal(page.run, pending)
 page.followGuide(); assert.equal(page.screen, 'quiz'); assert.equal(page.run, pending)
})

test('Homecoming waits for five visible seconds, fades, and never changes earned rewards', async t => {
 t.mock.timers.enable({ apis: ['setTimeout'] })
 const { page, module, saved } = await component()
 const syncNotice = () => module.default.watch.homecomingScope.call(page)
 page.beginEncounter('chenpi'); page.answer(page.question.answer, page.run.serial, 0); page.bringHome()
 const before = JSON.stringify(saved())
 assert.equal(page.homecomingVisible, false, 'The herb drawer covers the notification')
 syncNotice(); t.mock.timers.tick(6000)
 assert.equal(page.homecomingHerbId, 'chenpi'); assert.equal(page.homecomingFading, false)
 page.closeCabinet(); syncNotice(); assert.equal(page.homecomingVisible, true)
 t.mock.timers.tick(4999); assert.equal(page.homecomingFading, false)
 t.mock.timers.tick(1); assert.equal(page.homecomingFading, true)
 t.mock.timers.tick(300); assert.equal(page.homecomingHerbId, ''); assert.equal(page.homecomingVisible, false)
 assert.equal(JSON.stringify(saved()), before)
 module.default.beforeUnmount.call(page)
})

test('Replacing a notice, hiding the page and unmounting cancel earlier fade timers', async t => {
 t.mock.timers.enable({ apis: ['setTimeout'] })
 const { page, module } = await component()
 const syncNotice = () => module.default.watch.homecomingScope.call(page)
 page.announceHomecoming('chenpi'); syncNotice(); t.mock.timers.tick(4500)
 page.announceHomecoming('baizhu'); syncNotice(); t.mock.timers.tick(500)
 assert.equal(page.homecomingHerbId, 'baizhu'); assert.equal(page.homecomingFading, false)
 page.pause(); t.mock.timers.tick(10000)
 assert.equal(page.homecomingHerbId, 'baizhu'); assert.equal(page.homecomingVisible, false)
 page.refreshSeason(); syncNotice(); t.mock.timers.tick(4999)
 assert.equal(page.homecomingFading, false)
 t.mock.timers.tick(1); assert.equal(page.homecomingFading, true)
 module.default.beforeUnmount.call(page); t.mock.timers.tick(1000)
 assert.equal(page.homecomingHerbId, 'baizhu'); assert.equal(page.homecomingTimer, null); assert.equal(page.homecomingClearTimer, null)
})

test('Story navigation preserves review; gathering switches freely and review resumes its own answer', async () => {
 const { page, calls, saved } = await component(undefined, false, () => assert.fail('Switching needs no confirmation'))
 page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.go('hall')
 const before = JSON.stringify(saved()), review = page.run
 page.openNotebook(); assert.equal(page.panel, 'notebook'); assert.equal(page.screen, 'hall')
 page.followGuide(); assert.equal(calls.at(-1).navigate, '/pages/journey/journey?chapter=door')
 assert.equal(page.run, review); assert.equal(JSON.stringify(saved()), before)
 page.beginEncounter('baizhu'); assert.equal(page.question.herb.id, 'baizhu'); assert.equal(page.reviewRun, review)
 assert.equal(page.playerActionTitle, '继续学习')
 page.openPlayerActivity(); assert.equal(page.run, review); assert.equal(page.answered, true); assert.equal(page.progress.xp, 10)
})

test('Actual pause returns to the correct group; selected herb and its saved answer remain independent', async () => {
 const { page, saved } = await component()
 assert.equal(page.playerActionTitle, '开始学习')
 page.beginEncounter('baizhu'); const first = structuredClone(page.run)
 page.pauseQuiz(); assert.equal(page.screen, 'route'); assert.equal(page.routeId, 'bamboo'); assert.equal(page.pending, false)
 assert.deepEqual(page.herbActivity('baizhu'), first)
 page.beginEncounter('suanzaoren'); assert.equal(page.question.herb.id, 'suanzaoren')
 page.answer(page.question.answer, page.run.serial, 0); const second = structuredClone(page.run)
 page.pauseQuiz(); assert.equal(page.routeId, 'pine'); assert.equal(page.progress.xp, 10)
 page.beginEncounter('baizhu'); assert.deepEqual(page.run, first); assert.equal(page.answered, false)
 const restored = (await component(saved())).page
 const retained = structuredClone(restored.run); restored.beginEncounter('suanzaoren'); assert.deepEqual(restored.run, retained); assert.deepEqual(restored.herbActivity('suanzaoren'), second); assert.equal(restored.selectedHerb.id, 'suanzaoren')
 restored.answer('suanzaoren', second.serial, 0); assert.equal(restored.progress.xp, 10)
 restored.openPlayerActivity(); assert.equal(restored.run.mode, 'review'); assert.equal(restored.playerActionTitle, '继续学习')
 restored.pauseQuiz(); assert.equal(restored.screen, 'hall'); assert.ok(restored.reviewRun)
})

test('A late explicit end confirmation cannot discard a different selected herb', async () => {
 let decision
 const { page } = await component(undefined, false, modal => { decision = modal })
 page.beginReview(); page.leaveRun()
 page.beginEncounter('baizhu'); const pending = page.run
 decision.success({ confirm: true })
 assert.equal(page.run, pending); assert.equal(page.question.herb.id, 'baizhu'); assert.ok(page.reviewRun)
})

test('Correct/wrong answers keep the prompt position and never trigger page-scroll or feedback queries', async () => {
 const { page, calls } = await component()
 page.beginReview(); calls.length = 0
 page.rememberQuizScroll({ detail: { scrollTop: 24 } }); page.hintOpen = true
 page.answer(page.question.answer, page.run.serial, 0)
 assert.equal(page.quizScrollTop, 24); assert.equal(page.hintOpen, true); assert.equal(page.progress.xp, 10)
 assert.equal(calls.some(call => call.scroll || call.selectorQuery), false)
 page.advance(page.run.serial, 0)
 assert.equal(page.quizScrollTop, 0); assert.equal(page.hintOpen, false)
 assert.equal(calls.some(call => call.scroll || call.selectorQuery), false)
 page.rememberQuizScroll({ detail: { scrollTop: 12 } })
 const wrong = page.question.options.find(option => option.id !== page.question.answer).id
 page.answer(wrong, page.run.serial, 1)
 assert.equal(page.quizScrollTop, 12); assert.equal(page.progress.xp, 10)
 assert.equal(calls.some(call => call.scroll || call.selectorQuery), false)
 page.hintOpen = true; page.advance(page.run.serial, 0)
 assert.equal(page.quizScrollTop, 12); assert.equal(page.hintOpen, true, 'Stale actions leave the current question untouched')
})

test('Ending the active learning round preserves a paused answered herb and earned XP across reload', async () => {
 const { page, saved } = await component()
 page.beginEncounter('chenpi'); page.answer(page.question.answer, page.run.serial, 0)
 const herb = structuredClone(page.run)
 page.openPlayerActivity(); page.answer(page.question.answer, page.run.serial, 0)
 assert.equal(page.playerActionTitle, '继续学习'); assert.equal(page.reviewRun.answers.length, 1)
 page.endReview()
 assert.equal(page.reviewRun, null); assert.equal(page.run, null); assert.equal(page.screen, 'hall')
 assert.equal(page.playerActionTitle, '开始学习'); assert.equal(page.progress.xp, 20)
 assert.deepEqual(page.herbActivity('chenpi'), herb)
 const resumed = (await component(saved())).page
 resumed.beginEncounter('chenpi'); assert.equal(resumed.run, null); assert.deepEqual(resumed.herbActivity('chenpi'), herb); assert.equal(resumed.selectedHerb.id, 'chenpi'); assert.equal(resumed.progress.xp, 20)
})

test('Ending paused learning from the player strip leaves the active gathering question untouched', async () => {
 const { page, saved } = await component()
 page.beginReview(); page.answer(page.question.answer, page.run.serial, 0); page.advance(page.run.serial, 0)
 page.beginEncounter('gancao'); const herb = page.run
 page.go('route'); page.endReview()
 assert.equal(page.run, herb); assert.equal(page.screen, 'route'); assert.equal(page.reviewRun, null)
 assert.equal(page.progress.xp, 10); assert.equal(saved().pausedRuns.length, 0)
 page.beginEncounter('gancao'); assert.equal(page.run, herb)
})

test('Cancel and a late learning-end confirmation preserve a newer answer and every herb task', async () => {
 let decision
 const { page, saved } = await component(undefined, false, modal => { decision = modal })
 page.beginReview(); const initial = JSON.stringify(saved())
 page.endReview(); decision.success({ confirm: false }); assert.equal(JSON.stringify(saved()), initial)
 page.endReview(); page.answer(page.question.answer, page.run.serial, 0)
 decision.success({ confirm: true }); assert.ok(page.reviewRun); assert.equal(page.progress.xp, 10)
 page.endReview(); const finish = decision
 page.beginEncounter('suanzaoren'); const herb = page.run
 finish.success({ confirm: true })
 assert.equal(page.reviewRun, null); assert.equal(page.run, herb); assert.equal(page.question.herb.id, 'suanzaoren')
})

test('Collected herbs return to their exact cabinet and material introduction', async () => {
 const { page, saved } = await component()
 for (const herb of CLINIC_HERBS) {
  page.beginEncounter(herb.id); page.answer(page.question.answer, page.run.serial, 0)
  const xp = page.progress.xp; page.bringHome()
  assert.equal(page.screen, 'hall'); assert.equal(page.dialogRegion.id, herb.drawer)
  assert.equal(page.selectedHerb.id, herb.id, 'Go to cabinet shows the selected introduction')
  assert.equal(page.cabinetArrivalId, herb.id, 'The newly collected material is highlighted inside its drawer')
  page.readHerb(herb.id); assert.equal(page.selectedHerb.id, herb.id)
  page.bringHome(); assert.equal(saved().xp, xp); page.closeCabinet()
 }
})

test('Cabinet invitations introduce the learning route without revealing the hidden herb row', async () => {
 const { page } = await component(); page.beginReview(); const review = structuredClone(page.progress)
 const target = CLINIC_HERBS.find(herb => herb.name.zh === '地黄') || CLINIC_HERBS.find(herb => herb.drawer === 'blood')
 page.seekHerb(target.id); assert.equal(page.screen, 'route')
 assert.ok(page.routeNameStory?.zh, 'Explain the fictional route name and topic before the exercise')
 assert.deepEqual(page.routeStops.map(x => x.id), routeHerbs(page.routeId).map(x => x.id), 'Do not move the target into the first answer-revealing row')
 assert.deepEqual(page.progress, review, 'Choosing a route must not overwrite a review')
 page.backToGroups(); assert.equal(page.screen, 'map'); assert.equal(page.targetHerbId, ''); assert.deepEqual(page.progress, review)
 page.seekHerb(target.id); page.beginEncounter(target.id); assert.equal(page.screen, 'quiz'); assert.equal(page.question.herb.id, target.id)
})


test('Reading the casebook leaves every pending herb and review intact', async () => {
 const { page, calls } = await component(); page.beginReview(); page.go('hall'); const retained = structuredClone(page.progress)
 page.openCasebook(); assert.equal(calls.at(-1).navigate, '/pages/casebook/casebook')
 assert.deepEqual(page.progress, retained); assert.equal(page.screen, 'hall')
})
