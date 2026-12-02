import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { garden } from '../../tools/garden/tests/garden-fixture.mjs'

const root = new URL('../../', import.meta.url)
const version = JSON.parse(readFileSync(new URL('tools/garden/release.json', root))).version
const compiled = new URL('.build/mobile/' + version + '/mp-weixin/common/garden-access.js', root)
function access({ user = null, restoring = false, restore = 'empty', language = 'zh-CN', route = '' } = {}, built = false) {
  const calls = [], accountState = { user, restoring }, timers = new Map()
  let clock = 0, sequence = 0, tabArrival = null
  const advance = ms => { const end = clock + ms; while (true) { const due = [...timers].filter(([, t]) => t.at <= end).sort((a,b) => a[1].at - b[1].at)[0]; if (!due) break; clock = due[1].at; timers.delete(due[0]); due[1].cb() } clock = end }
  const context = {
    exports: {}, accountState, reactive: state => state,
    getCurrentPages: () => route ? [{ route }] : [],
    setTimeout: (cb, delay) => { const id = ++sequence; timers.set(id, { cb, at: clock + delay }); return id }, clearTimeout: id => timers.delete(id),
    restoreSession: async () => { calls.push('restore'); if (restore === 'fail') throw Error('Offline'); if (restore === 'success') accountState.user = { id: 'restored-owner' } },
    tr: (zh, en) => language === 'en-US' ? en : zh,
    uni: { showToast: o => calls.push(['toast', o.title]), switchTab: o => { calls.push(['tab', o.url]); tabArrival = o.success }, navigateTo: o => calls.push(['navigate', o.url]) }
  }
  if (built) {
    context.require = name => name === './vendor.js' ? { index: context.uni, reactive: context.reactive } : name === './api.js' ? { accountState, restoreSession: context.restoreSession } : { tr: context.tr }
    runInNewContext(readFileSync(compiled, 'utf8'), context)
  } else {
    const source = readFileSync(new URL('mobile/common/garden-access.js', root), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
    runInNewContext(source + '\nObject.assign(exports,{openOwnGarden,guardGardenAccess,gardenAccessNotice})', context)
  }
  return { ...context.exports, calls, accountState, advance, arrive: () => tabArrival?.() }
}
for (const built of [false, true]) {
  const label = built ? 'Compiled garden access: ' : 'Source garden access: '
  test(label + 'anonymous and failed restores prompt sign-in without navigating to the game', async () => {
    for (const restore of ['empty', 'fail']) for (const language of ['zh-CN', 'en-US']) {
      const a = access({ restore, language }, built)
      assert.equal(await a.openOwnGarden(), false)
      assert.equal(a.calls.filter(x => x[0] === 'navigate').length, 0)
      assert.equal(a.calls.at(-1)[1], '/pages/profile/profile')
      assert.equal(a.gardenAccessNotice.message, language === 'en-US' ? 'Sign in to enter your herb garden' : '登录后可进入本草药园')
    }
  })
  test(label + 'valid and restored accounts enter once while repeated taps coalesce', async () => {
    for (const options of [{ user: { id: 'owner' } }, { restore: 'success' }, { user: { id: 'owner' }, restoring: true, restore: 'success' }]) {
      const a = access(options, built), first = a.openOwnGarden(), second = a.openOwnGarden()
      assert.equal(first, second)
      assert.equal(await first, true)
      assert.equal(a.calls.filter(x => x[0] === 'navigate').length, 1)
      assert.equal(a.calls.at(-1)[1], '/pages/herb-garden/garden')
      assert.equal(a.calls.some(x => x[0] === 'toast'), false)
    }
  })
  test(label + 'feedback stays readable, fades, resets on repeated taps and avoids a redundant tab switch', async () => {
    const a = access({ route: 'pages/profile/profile' }, built)
    await a.openOwnGarden()
    assert.equal(a.calls.some(x => x[0] === 'tab'), false)
    assert.equal(a.gardenAccessNotice.visible, true)
    a.advance(2399); assert.equal(a.gardenAccessNotice.fading, false)
    a.advance(1); assert.equal(a.gardenAccessNotice.fading, true)
    a.advance(399); assert.equal(a.gardenAccessNotice.visible, true)
    await a.openOwnGarden(); assert.equal(a.gardenAccessNotice.fading, false)
    a.advance(1); assert.equal(a.gardenAccessNotice.visible, true, 'An earlier fade cannot erase a repeated notice')
    a.advance(2799); assert.equal(a.gardenAccessNotice.visible, false)
  })
  test(label + 'cross-tab feedback receives its full readable hold after navigation arrives', () => {
    const a = access({ route: 'pages/library/library' }, built)
    assert.equal(a.guardGardenAccess(), false)
    a.advance(2300); a.arrive(); a.advance(2399)
    assert.equal(a.gardenAccessNotice.visible, true)
    assert.equal(a.gardenAccessNotice.fading, false)
    a.advance(1); assert.equal(a.gardenAccessNotice.fading, true)
    a.advance(400); assert.equal(a.gardenAccessNotice.visible, false)
  })
  test(label + 'synchronous direct-page guard refuses a missing user', () => {
    const a = access({}, built)
    assert.equal(a.guardGardenAccess(), false)
    a.accountState.user = { id: 'owner' }
    assert.equal(a.guardGardenAccess(), true)
    assert.equal(a.calls.filter(x => x[0] === 'tab').length, 1)
  })
}

test('Direct unauthenticated garden routes never read local saves, start artwork/timers or overwrite guest data', async () => {
  const saved = { untouched: true }, storage = new Map([['wellness_herb_garden_v1_guest', saved]])
  for (const restoreFails of [false, true]) {
    const f = garden(undefined, { user: null, storage, booted: false, restoreSession: async () => { if (restoreFails) throw Error('Offline') } })
    let reads = 0, images = 0
    f.state.loadLocal = () => { reads++ }
    f.state.loadArtwork = () => { images++ }
    f.definition.onLoad.call(f.state)
    await f.definition.onShow.call(f.state)
    f.definition.onHide.call(f.state)
    assert.equal(reads, 0); assert.equal(images, 0)
    assert.equal(f.state.timer, null)
    assert.equal(f.state.visible, false)
    assert.equal(f.navigation.at(-1), '/pages/profile/profile')
    assert.equal(storage.get('wellness_herb_garden_v1_guest'), saved)
  }
})

test('Garden route waits for restored identity before booting; later returns reuse artwork', async () => {
  const effects = []
  const f = garden(undefined, { user: null, booted: false, restoreSession: async () => { effects.push('restore'); f.account.user = { id: 'owner' } } })
  f.state.loadLocal = () => effects.push('local')
  f.state.loadArtwork = () => effects.push('artwork')
  f.state.loadGame = async () => effects.push('data')
  f.definition.onLoad.call(f.state)
  assert.deepEqual(effects, [])
  await f.definition.onShow.call(f.state)
  assert.deepEqual(effects.slice(0, 3), ['restore', 'artwork', 'data'])
  f.definition.onHide.call(f.state)
  await f.definition.onShow.call(f.state)
  assert.equal(effects.filter(x => x === 'artwork').length, 1)
  f.definition.onHide.call(f.state)
})

test('Session loss cannot reload an anonymous garden or save another identity under guest/current keys', async () => {
  const f = garden()
  f.account.user = null
  let reads = 0
  f.state.loadLocal = () => { reads++ }
  await f.state.loadGame()
  assert.equal(reads, 0)
  assert.equal(f.state.visible, false)
  assert.equal(f.navigation.at(-1), '/pages/profile/profile')
  f.state.saveLocal()
  assert.equal(f.storage.size, 0)
  f.account.user = { id: 'different-owner' }
  f.state.saveLocal()
  assert.equal(f.storage.size, 0)
})
