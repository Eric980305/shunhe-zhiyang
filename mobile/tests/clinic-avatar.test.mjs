import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { clinicAge, clinicAppearance, clinicAvatar } from '../common/clinic-avatar.js'
import { CLINIC_LEVELS, freshWorkshop, workshopLevel } from '../common/clinic-workshop.js'

const now = new Date('2026-11-11T04:00:00Z')
const birth = (solarDate, gender = 'male') => ({ solarDate, input: { gender, calendar: 'lunar', year: 1998, month: 4, day: 24 } })

test('Completed UTC+8 birthdays match all four nonoverlapping age bands', () => {
 assert.equal(clinicAge('1998-05-19', now), 28)
 for (const [date, expected] of [['2026-11-11', 'child'], ['2011-11-12', 'child'], ['2011-11-11', 'youth'], ['1996-11-12', 'youth'], ['1996-11-11', 'middle'], ['1970-11-12', 'middle'], ['1970-11-11', 'older']]) {
  assert.equal(clinicAppearance(birth(date), now).ageBand, expected, date)
 }
 assert.equal(clinicAge('2011-11-11', new Date('2026-11-10T15:59:59Z')), 14)
 assert.equal(clinicAge('2011-11-11', new Date('2026-11-10T16:00:00Z')), 15)
 assert.equal(clinicAge('2000-02-29', new Date('2026-02-28T04:00:00Z')), 25)
 assert.equal(clinicAge('2000-02-29', new Date('2026-03-01T04:00:00Z')), 26)
 assert.equal(clinicAppearance(birth('1998-05-19', 'female'), now).ageBand, 'youth', 'Use normalized solarDate for lunar input')
})

test('Unknown gender, missing birth information and invalid dates use neutral artwork', () => {
 for (const value of [null, undefined, '2026-11-12', '2027-01-01', '2026-02-29', '1998-13-01', '1998-00-00', '1899-12-31', '1998-5-19', 'bad']) assert.equal(clinicAge(value, now), null)
 for (const gender of [undefined, null, '', 'unspecified', 'other', 0]) assert.equal(clinicAppearance({ solarDate: '1998-05-19', input: { gender } }, now), null)
 assert.equal(clinicAppearance(null, now), null)
 assert.equal(clinicAge('1998-05-19', new Date('bad')), null)
 for (const profile of [null, {}, { ageBand: 'unknown', gender: 'female' }, { ageBand: 'youth', gender: 'unknown' }]) assert.equal(clinicAvatar(profile, 5).row, 0)
})

test('Every existing level selects a distinct column for all eight demographic profiles and neutral fallback', async () => {
 const rows = new Set()
 for (const ageBand of ['child', 'youth', 'middle', 'older']) for (const gender of ['male', 'female']) {
  const appearance = { ageBand, gender }, row = clinicAvatar(appearance, 1).row
  rows.add(row)
  for (let index = 0; index < CLINIC_LEVELS.length; index++) {
   const level = workshopLevel({ ...freshWorkshop(), xp: CLINIC_LEVELS[index].xp }).index
   const avatar = clinicAvatar(appearance, level)
   assert.equal(avatar.row, row); assert.equal(avatar.column, index)
   assert.deepEqual(avatar.style, { left: `${-100 * index}%`, top: `${-100 * row}%` })
   assert.equal(clinicAvatar(null, level).column, index)
  }
 }
 assert.equal(rows.size, 8)
 assert.equal(clinicAvatar(null, 0).column, 0); assert.equal(clinicAvatar(null, 99).column, 4)
 const jpeg = await readFile(new URL('../static/clinic/avatars.jpg', import.meta.url))
 assert.equal(jpeg.subarray(0, 3).toString('hex'), 'ffd8ff')
})

test('HD portrait cells contain enough native pixels for a three-times-density phone', async () => {
 const jpeg = await readFile(new URL('../assets/clinic-avatars-hd.jpg', import.meta.url))
 const frame = jpeg.indexOf(Buffer.from([0xff, 0xc0]))
 assert.ok(frame > 0, 'Keep baseline JPEG for native upload/decoding')
 const width = jpeg.readUInt16BE(frame + 7), height = jpeg.readUInt16BE(frame + 5)
 assert.equal(width % 5, 0); assert.equal(height % 9, 0)
 assert.ok(width / 5 >= 42 * 3 && height / 9 >= 48 * 3, 'Every cell must cover the 42×48px frame at DPR 3')
})

async function harness(user = { id: 'one', saveConsultations: true }) {
 const requests = [], accountState = { user }, calls = []
 globalThis.__avatarHarness = { accountState, clinicAppearance, restoreSession: async () => {}, birthInformation: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) }
 const source = (await readFile(new URL('../pages/clinic/clinic.vue', import.meta.url), 'utf8')).match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
 const prelude = 'const {accountState,clinicAppearance,restoreSession,birthInformation}=globalThis.__avatarHarness;const ClinicWorkshop={};const birthState={revision:0};\n'
 const definition = (await import('data:text/javascript;base64,' + Buffer.from(prelude + source + '\n//' + Math.random()).toString('base64'))).default
 const page = { ...definition.data(), $refs: { workshop: { refreshSeason() { calls.push('refresh') }, pause() { calls.push('pause') } } } }
 for (const [key, value] of Object.entries(definition.methods)) page[key] = value.bind(page)
 for (const [key, value] of Object.entries(definition.computed)) Object.defineProperty(page, key, { get: () => value.call(page) })
 return { definition, page, accountState, requests, calls }
}

test('Clinic opens immediately offline, loads only for a consenting owner and never stores a birth envelope', async () => {
 const guest = await harness(null); await guest.definition.onShow.call(guest.page)
 assert.equal(guest.requests.length, 0); assert.deepEqual(guest.calls, ['refresh']); assert.equal(guest.page.activeAppearance, null)
 guest.accountState.user = { id: 'no-consent', saveConsultations: false }; await guest.page.loadAppearance(); assert.equal(guest.requests.length, 0)
 const { definition, page, requests, calls } = await harness()
 const opening = definition.onShow.call(page); assert.deepEqual(calls, ['refresh']); assert.equal(page.activeAppearance, null)
 await Promise.resolve(); assert.equal(requests.length, 1)
 await page.loadAppearance(); assert.equal(requests.length, 1, 'Coalesce overlapping restoration and owner watchers')
 requests[0].resolve({ birthProfile: birth('1998-05-19', 'female') }); await opening
 assert.deepEqual(page.activeAppearance, { ageBand: 'youth', gender: 'female' })
 assert.equal(JSON.stringify(page).includes('1998'), false)
 definition.onHide.call(page); assert.equal(page.activeAppearance, null); assert.equal(page.avatarOwner, '')
 const failed = definition.onShow.call(page); await Promise.resolve(); requests.at(-1).reject(Error('Offline')); await failed
 assert.equal(page.activeAppearance, null)
})

test('Late birth responses cannot cross account changes, hidden views, deletion or revoked consent', async () => {
 const { definition, page, requests, accountState } = await harness()
 page.visible = true; const first = page.loadAppearance()
 accountState.user = { id: 'two', saveConsultations: true }; definition.watch.appearanceScope.call(page)
 requests[0].resolve({ birthProfile: birth('1998-05-19') }); await first
 assert.equal(page.activeAppearance, null)
 requests[1].resolve({ birthProfile: birth('1950-06-01', 'female') }); await Promise.resolve()
 assert.deepEqual(page.activeAppearance, { ageBand: 'older', gender: 'female' })
 accountState.user.saveConsultations = false
 assert.equal(page.activeAppearance, null, 'Computed boundary hides the old owner before a watcher runs')
 definition.watch.appearanceScope.call(page); assert.equal(page.appearance, null)
 accountState.user.saveConsultations = true; definition.watch.appearanceScope.call(page)
 definition.onHide.call(page); requests.at(-1).resolve({ birthProfile: birth('1950-06-01') }); await Promise.resolve()
 assert.equal(page.appearance, null)
 const reopening = definition.onShow.call(page); await Promise.resolve(); requests.at(-1).resolve({ birthProfile: null }); await reopening
 assert.equal(page.activeAppearance, null, 'Deleted profile falls back on next visit')
 accountState.user = null; definition.watch.appearanceScope.call(page); assert.equal(page.appearance, null)
})


test('Committed birth revisions refresh an already visible hall without editing game state', async () => {
 const { page, definition, requests } = await harness(); page.visible = true
 const initial = page.loadAppearance(); requests[0].resolve({ birthProfile: birth('1998-05-19', 'male') }); await initial
 assert.equal(page.activeAppearance.gender, 'male')
 definition.watch.birthRevision.call(page); assert.equal(page.activeAppearance, null)
 requests[1].resolve({ birthProfile: birth('1998-05-19', 'female') }); await Promise.resolve()
 assert.equal(page.activeAppearance.gender, 'female')
 definition.onHide.call(page); const count = requests.length; definition.watch.birthRevision.call(page); assert.equal(requests.length, count)
})
