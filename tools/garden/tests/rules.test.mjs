import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CROPS, RECIPES, itemFor } from '../../../mobile/pages/herb-garden/catalog.js'
import { freshGarden, localAction, refreshGarden, jobReady } from '../../../mobile/pages/herb-garden/model.js'
const now = 1800000000000

test('harvesting is time gated, single use, and credits actual remaining yield', () => {
 const original = freshGarden(now)
 assert.throws(() => localAction(original, { type: 'harvest', plot: 0 }, now), /未成熟/)
 assert.equal(original.items.bohe, undefined)
 original.plots[0].harvestLeft = 4
 const { state } = localAction(original, { type: 'harvest', plot: 0 }, now + 8000)
 assert.equal(state.items.raw_bohe, 4)
 assert.equal(state.xp, 4)
 assert.throws(() => localAction(state, { type: 'harvest', plot: 0 }, now + 8000))
})
test('one-click planting consumes real seeds and respects locked land', () => {
 const { state } = localAction(freshGarden(now), { type: 'plant_all' }, now)
 assert.equal(state.plots.filter(p => p.crop).length, 3)
 assert.equal(state.seeds.bohe, 6)
 assert.equal(state.seeds.zisuye, 2)
 assert.deepEqual(state.plots.slice(0,3).map(p=>p.crop), ['bohe','zisuye','zisuye'])
 assert.throws(() => localAction(state, { type: 'plant', item: 'renshen', plot: 10 }, now))
})
test('30-unit production allows partial collection and never double claims', () => {
 let s = freshGarden(now); s.items.raw_bohe = 30
 s = localAction(s, { type: 'produce', item: 'bohe', count: 30 }, now).state
 assert.equal(s.items.raw_bohe, 0); assert.equal(s.coins, 220)
 assert.equal(jobReady(s.jobs[0], now + 13000), 1)
 s = localAction(s, { type: 'collect_all' }, now + 13000).state
 assert.equal(s.items.bohe, 1)
 assert.throws(() => localAction(s, { type: 'collect_all' }, now + 13000))
 s = localAction(s, { type: 'collect_all' }, now + 390000).state
 assert.equal(s.items.bohe, 30); assert.equal(s.jobs.length, 0)
})
test('reserves protect sales, patient rewards are base price plus explicit bonus', () => {
 let s = freshGarden(now); s.items.bohe = 10
 s = localAction(s, { type: 'reserve', item: 'bohe', count: 8 }, now).state
 assert.throws(() => localAction(s, { type: 'sell', item: 'bohe', count: 3 }, now))
 s = localAction(s, { type: 'sell', item: 'bohe', count: 2 }, now).state
 assert.equal(s.items.bohe, 8)
 const old = s.coins
 s = localAction(s, { type: 'order', slot: 0 }, now).state
 assert.equal(s.coins - old, 3 * itemFor('bohe').price + 18)
 assert.equal(s.fulfilled, 1)
})
test('energy regenerates by elapsed intervals, caps, and cannot accrue on a backward clock', () => {
 const s = freshGarden(now); s.energy = 80
 assert.equal(refreshGarden(s, now - 100000).energy, 80)
 assert.equal(refreshGarden(s, now + 390000).energy, 82)
 assert.equal(refreshGarden(s, now + 999999999).energy, 120)
})
test('level upgrade grants each unlock exactly at its level', () => {
 const s = freshGarden(now); s.xp = 20
 const upgraded = localAction(s, { type: 'upgrade' }, now).state
 assert.equal(upgraded.level, 2); assert.equal(upgraded.seeds.juhua, 3)
 assert.throws(() => localAction(upgraded, { type: 'upgrade' }, now), /历练/)
})
test('recipes are complete and processing adds value beyond inputs and the fee', () => {
 for (const r of RECIPES) {
  assert.ok(Object.keys(r.ingredients).every(id => itemFor(id)))
  assert.ok(r.price > Object.entries(r.ingredients).reduce((sum, [id,n]) => sum + itemFor(id).price * n, 2), r.id)
 }
 assert.equal(CROPS.length, 80)
 assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../server/catalog.json', import.meta.url))).recipes, RECIPES)
})
test('local play cannot fabricate multiplayer theft or paid ad rewards', () => {
 for (const type of ['steal', 'ad_reward']) assert.throws(() => localAction(freshGarden(now), { type }, now), /联网/)
})
