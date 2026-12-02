import assert from 'node:assert/strict'
import test from 'node:test'
import * as game from '../common/clinic-workshop.js'
import { workshopComponent } from './helpers/clinic-workshop.mjs'

const wrong = page => page.answer(page.question.options.find(item => item.id !== page.question.answer).id, page.run.serial, 0)

test('Only the latest interrupted herb is highlighted; the other unfinished question remains resumable', async () => {
 const { page, saved } = await workshopComponent()
 page.openRoute('bamboo'); page.beginEncounter('baizhu')
 const first = structuredClone(page.question)
 page.pauseQuiz()
 assert.equal(page.encounterState('baizhu').current, true)
 assert.equal(page.encounterState('baizhu').status, '待收集')
 assert.equal(page.encounterState('baizhu').action, '继续答题')
 page.beginEncounter('gancao'); page.pauseQuiz()
 assert.equal(page.encounterState('baizhu').current, false)
 assert.equal(page.encounterState('baizhu').action, '开始答题')
 assert.equal(page.encounterState('gancao').current, true)
 const restored = (await workshopComponent(saved())).page
 assert.equal(restored.encounterState('gancao').current, true)
 restored.beginEncounter('baizhu')
 assert.deepEqual(restored.question, first)
 restored.pauseQuiz()
 assert.equal(restored.encounterState('gancao').current, false)
 assert.equal(restored.encounterState('baizhu').current, true)
 assert.equal(restored.progress.xp, 0)
})

test('A wrong uncollected herb keeps its yellow collection state and retries a different question', async () => {
 const { page } = await workshopComponent()
 page.beginEncounter('gancao'); const original = page.question
 wrong(page); page.retryEncounter()
 assert.deepEqual(page.encounterState('gancao'), { current: true, collected: false, status: '待收集', action: '继续答题' })
 page.beginEncounter('gancao')
 assert.equal(page.answered, false); assert.equal(page.question.answer, 'gancao')
 assert.notEqual(page.question.prompt.zh, original.prompt.zh)
 page.answer('gancao', page.run.serial, 0); page.bringHome()
 assert.deepEqual(page.encounterState('gancao'), { current: false, collected: true, status: '已收集', action: '查看介绍' })
 assert.equal(page.progress.xp, 10)
})

test('Collected practice keeps its green state; another interrupted herb replaces its cue and reading never reopens the old task', async () => {
 const { page } = await workshopComponent()
 page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
 page.practiceHerb('baizhu'); const practice = structuredClone(page.question)
 wrong(page); page.retryEncounter()
 assert.equal(page.encounterState('baizhu').collected, true)
 assert.equal(page.encounterState('baizhu').current, true)
 page.beginEncounter('gancao'); page.pauseQuiz()
 assert.deepEqual(page.encounterState('baizhu'), { current: false, collected: true, status: '已收集', action: '查看介绍' })
 page.beginEncounter('baizhu')
 assert.equal(page.selectedHerb.id, 'baizhu'); assert.notEqual(page.screen, 'quiz')
 page.practiceHerb('baizhu')
 assert.notEqual(page.question.prompt.zh, practice.prompt.zh)
 assert.equal(page.progress.xp, 10); assert.deepEqual(page.progress.collected, ['baizhu'])
})

test('The herb-detail action goes from the trail or atlas into the real hall category drawer, with peers visible', async () => {
 const { page } = await workshopComponent()
 page.beginEncounter('baizhu'); page.answer('baizhu', page.run.serial, 0); page.bringHome()
 page.closeCabinet(); page.go('route'); page.readHerb('baizhu')
 const before = structuredClone(page.progress)
 page.showHerbDrawer('baizhu')
 assert.equal(page.screen, 'hall'); assert.equal(page.selectedHerbId, '')
 assert.equal(page.dialogRegion.id, 'qi'); assert.equal(page.dialogTitle, '补气健脾')
 assert.equal(page.cabinetArrivalId, 'baizhu')
 assert.equal(page.drawerScrollTarget, '', 'First-row herbs keep the drawer heading visible')
 assert.ok(page.dialogRegion.herbs.some(herb => herb.id === 'huangqi'))
 assert.deepEqual(page.progress, before, 'Opening the category drawer is read-only')
 page.closeCabinet(); page.go('atlas'); page.readHerb('gancao'); page.showHerbDrawer('gancao')
 assert.equal(page.screen, 'hall'); assert.equal(page.selectedHerbId, '')
 assert.equal(page.cabinetArrivalId, 'gancao'); assert.equal(page.isCollected('gancao'), false)
 assert.equal(page.drawerScrollTarget, 'drawer-herb-gancao')
 assert.equal(page.drawerScrollId, 'drawer-herb-gancao', 'Apply the lower target after the scroll view mounts')
 assert.equal(page.progress.xp, 10)
})

test('A delayed drawer-scroll callback cannot scroll a closed or different drawer', async () => {
 const { page } = await workshopComponent()
 const ticks = []; page.$nextTick = callback => ticks.push(callback)
 page.go('route'); page.readHerb('dangshen'); page.showHerbDrawer('dangshen')
 assert.equal(page.drawerScrollId, '')
 ticks.shift()()
 page.openDrawer('blood')
 ticks.shift()()
 assert.equal(page.dialogRegion.id, 'blood'); assert.equal(page.drawerScrollId, '')
 page.readHerb('gancao'); page.showHerbDrawer('gancao')
 ticks.shift()(); page.closeCabinet(); ticks.shift()()
 assert.equal(page.drawerScrollId, ''); assert.equal(page.dialogDrawerId, '')
})

test('Old multitask saves infer only one cue without rerolling pending questions or losing a review', () => {
 let old = game.startGathering(game.freshWorkshop(), 'baizhu', () => 0.2)
 const first = structuredClone(old.run)
 old = game.startGathering(old, 'gancao', () => 0.4)
 const second = structuredClone(old.run)
 old = game.pauseWorkshop(old); old = game.startReview(old, () => 0.6)
 const review = structuredClone(old.run)
 delete old.gatherFocus
 const restored = game.restoreWorkshop(old)
 assert.equal(restored.gatherFocus, 'gancao')
 assert.deepEqual(game.pendingWorkshopRun(restored, 'gather', 'baizhu'), first)
 assert.deepEqual(game.pendingWorkshopRun(restored, 'gather', 'gancao'), second)
 assert.deepEqual(restored.run, review)
 assert.equal(game.restoreWorkshop({ ...old, gatherFocus: 'unknown-herb' }).gatherFocus, '')
 assert.equal(game.restoreWorkshop({ ...old, gatherFocus: '' }).gatherFocus, '')
})

test('Leaving the quiz through navigation or lifecycle moves the cue; a stale answer cannot move it or pay', async () => {
 const { page, saved } = await workshopComponent()
 page.beginEncounter('baizhu'); const serial = page.run.serial
 page.go('hall'); assert.equal(page.progress.gatherFocus, 'baizhu')
 page.beginEncounter('gancao'); page.pause()
 assert.equal(page.progress.gatherFocus, 'gancao')
 const before = saved()
 page.answer('baizhu', serial, 0)
 assert.deepEqual(saved(), before)
 page.answer('gancao', page.run.serial, 0); page.bringHome()
 assert.equal(page.progress.gatherFocus, '')
 const restored = (await workshopComponent(saved())).page
 assert.equal(restored.progress.gatherFocus, '', 'A finished herb must not revive an older pause cue')
 assert.equal(restored.progress.xp, 10); assert.deepEqual(restored.progress.collected, ['gancao'])
})
