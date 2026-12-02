import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { birthDraft, birthMonthLabel, birthDayLabel, validBirthEnvelope, validYunqi } from '../common/birth-context.js'

const qi = { version: 'dahan-six-qi-v1', timezone: 'Asia/Shanghai', boundaryDay: false, candidates: [{ year: 2026, ganzhi: '丙午', annualMovement: '水运', movementStrength: '太过', governingQi: '少阴君火', earthQi: '阳明燥金', phase: '二之气', mainQi: '少阴君火', guestQi: '厥阴风木', startDate: '2026-03-20', endDate: '2026-05-21' }] }
const input = { calendar: 'lunar', year: 2023, month: 2, day: 1, isLeapMonth: true }
const birth = { input, solarDate: '2023-03-22', lunarDate: '2023年闰二月初一', yunqi: qi }
const envelope = birthProfile => ({ birthProfile, currentYunqi: qi })
async function harness(file = 'birth/birth') {
 const requests = [], accountState = { user: { id: 'one', saveConsultations: true } }
 const birthInformation = (method = 'GET', data) => new Promise((resolve, reject) => requests.push({ method, data, resolve, reject }))
 globalThis.__birthHarness = { accountState, birthInformation, birthDraft, birthMonthLabel, birthDayLabel, requests, uni: { showModal(options) { options.success({ confirm: true }) } } }
 const script = (await readFile(new URL('../pages/' + file + '.vue', import.meta.url), 'utf8')).match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '')
 const prelude = `const {accountState,birthInformation,birthDraft,birthMonthLabel,birthDayLabel,uni}=globalThis.__birthHarness; const YunqiCard={}; const birthState={revision:0}; const tr=zh=>zh,syncPlatformLanguage=()=>{},restoreSession=async()=>{};\n`
 const module = await import('data:text/javascript;base64,' + Buffer.from(prelude + script + '\n//' + Math.random()).toString('base64'))
 const definition = module.default, page = definition.data()
 for (const [key, method] of Object.entries(definition.methods)) page[key] = method.bind(page)
 for (const [key, getter] of Object.entries(definition.computed)) Object.defineProperty(page, key, { get: () => getter.call(page) })
 page.visible = true
 return { definition, page, requests, accountState }
}

test('Calendar drafts and server response validation reject coercion and ambiguous unique claims', () => {
 assert.deepEqual(birthDraft('lunar', '2023', '2', '1', true), input)
 for (const args of [['lunar', '2023', '2', '31', false], ['solar', '1e3', '2', '1', false], ['solar', '1950', '0', '1', false]]) assert.equal(birthDraft(...args), null)
 assert.ok(validBirthEnvelope(envelope(birth)))
 assert.ok(validBirthEnvelope(envelope(null)))
 assert.equal(validBirthEnvelope({ birthProfile: null }, true), false)
 assert.equal(validYunqi({ ...qi, boundaryDay: true }), false)
 assert.equal(validYunqi({ ...qi, candidates: [{ ...qi.candidates[0], phase: 'bad' }] }), false)
 assert.equal(validBirthEnvelope(envelope({ ...birth, input: { ...input, year: '2023' } })), false)
 for (const gender of ['male', 'female', 'unspecified']) assert.ok(validBirthEnvelope(envelope({ ...birth, input: { ...input, gender } })))
 for (const gender of [null, '', 'other', true, 1]) assert.equal(validBirthEnvelope(envelope({ ...birth, input: { ...input, gender } })), false)
})

test('Only explicit male/female choices autosave independently of a birth date', async () => {
 const { page, requests } = await harness()
 const load = page.load(); requests.at(-1).resolve(envelope(null)); await load
 assert.equal(page.gender, 'unspecified'); assert.deepEqual(page.genderOptions.map(option => option.value), ['male', 'female'])
 assert.deepEqual(page.genderOptions.map(option => option.symbol), ['♂', '♀']); assert.equal(page.payload, null)
 await page.selectGender('unspecified'); assert.equal(requests.length, 1)
 const saving = page.selectGender('male'); assert.equal(requests.at(-1).method, 'PATCH'); assert.deepEqual(requests.at(-1).data, { gender: 'male' })
 assert.equal(page.editable, false); await page.selectGender('female'); assert.equal(requests.length, 2)
 requests.at(-1).resolve({ ...envelope(null), gender: 'male' }); await saving
 assert.equal(page.saved, null); assert.equal(page.savedGender, 'male'); assert.equal(page.hasSavedInformation, true); assert.match(page.notice, /自动保存/)
 assert.equal(page.payload, null); await page.selectGender('male'); assert.equal(requests.length, 2)
})

test('Committed complete date autosaves without preview or extra confirmation; blank picker defaults never save', async () => {
 const { page, requests } = await harness()
 const load = page.load(); requests.at(-1).resolve({ ...envelope(null), gender: 'female' }); await load
 assert.equal(page.gender, 'female'); assert.equal(page.payload, null)
 assert.equal(page.years[page.yearIndex], 1978); assert.equal(page.months[page.monthIndex], 5); assert.equal(page.days[page.dayIndex], 15)
 for (const field of ['year', 'month']) await page.pick(field, { detail: { value: page[field + 'Index'] } })
 assert.equal(requests.length, 1)
 const saving = page.pick('day', { detail: { value: page.dayIndex } })
 assert.equal(requests.at(-1).method, 'PUT')
 assert.deepEqual(requests.at(-1).data, { calendar: 'solar', year: 1978, month: 5, day: 15, isLeapMonth: false, gender: 'female' })
 requests.at(-1).resolve(envelope({ ...birth, input: requests.at(-1).data, solarDate: '1978-05-15' })); await saving
 assert.equal(page.saved.solarDate, '1978-05-15'); assert.match(page.notice, /自动保存/)
 assert.equal(requests.some(request => request.method === 'POST'), false); assert.equal(page.preview, undefined); assert.equal(page.save, undefined)
})

test('Lunar labels restore; changing calendar clears draft without reinterpreting the saved date', async () => {
 const { page, requests } = await harness()
 const load = page.load(); requests.at(-1).resolve(envelope(birth)); await load
 assert.equal(page.monthLabels[page.monthIndex], '二月'); assert.equal(page.dayLabels[page.dayIndex], '初一')
 assert.deepEqual([1, 2, 11, 12].map(month => birthMonthLabel('lunar', month)), ['正月', '二月', '冬月', '腊月'])
 assert.deepEqual([7, 10, 20, 21, 30].map(day => birthDayLabel('lunar', day)), ['初七', '初十', '二十', '廿一', '三十'])
 page.selectCalendar('solar'); assert.equal(page.year, ''); assert.equal(page.month, ''); assert.equal(page.day, ''); assert.equal(page.leap, false)
 assert.equal(page.saved.solarDate, '2023-03-22'); assert.equal(page.payload, null); assert.equal(requests.length, 1)
 page.selectCalendar('lunar'); await page.selectLeap({ detail: { value: true } }); assert.equal(requests.length, 1)
 await page.pick('year', { detail: { value: page.years.indexOf(2023) } }); await page.pick('month', { detail: { value: 1 } })
 const saving = page.pick('day', { detail: { value: 0 } }); assert.deepEqual(requests.at(-1).data, { ...input, gender: 'unspecified' })
 requests.at(-1).resolve(envelope(birth)); await saving; assert.equal(page.saved.solarDate, '2023-03-22')
})

test('Failed automatic writes preserve the saved information and support a retry', async () => {
 const { page, requests } = await harness()
 const load = page.load(); requests.at(-1).resolve(envelope(birth)); await load
 const changed = page.selectGender('female'); requests.at(-1).reject({ status: 503 }); await changed
 assert.match(page.error, /同步未完成/); assert.equal(page.savedGender, 'unspecified'); assert.equal(page.notice, ''); assert.equal(page.gender, 'female')
 const retry = page.autoSave(page.retryGenderOnly); assert.equal(requests.at(-1).method, 'PATCH')
 requests.at(-1).resolve({ ...envelope({ ...birth, input: { ...input, gender: 'female' } }), gender: 'female' }); await retry
 assert.equal(page.savedGender, 'female'); assert.equal(page.error, '')
 const badDate = page.pick('day', { detail: { value: 29 } }); requests.at(-1).reject({ status: 422 }); await badDate
 assert.match(page.error, /核对年月日/); assert.equal(page.saved.solarDate, '2023-03-22'); assert.equal(page.notice, '')
})

test('Gender-only deletion restores unknown; cancellation preserves the saved choice', async () => {
 const { page, requests } = await harness()
 const load = page.load(); requests.at(-1).resolve({ ...envelope(null), gender: 'female' }); await load
 globalThis.__birthHarness.uni.showModal = options => options.success({ confirm: false })
 await page.remove(); assert.equal(requests.length, 1); assert.equal(page.savedGender, 'female')
 globalThis.__birthHarness.uni.showModal = options => options.success({ confirm: true })
 const remove = page.remove(); await Promise.resolve(); assert.equal(requests.at(-1).method, 'DELETE')
 requests.at(-1).resolve({ ...envelope(null), gender: 'unspecified' }); await remove
 assert.equal(page.gender, 'unspecified'); assert.equal(page.hasSavedInformation, false); assert.equal(page.busy, false)
 assert.equal(page.year, ''); assert.equal(page.ready, true); assert.match(page.notice, /已删除/)
})

test('Late reads/writes cannot cross owner, hidden-view or consent boundaries', async () => {
 const { page, requests, accountState, definition } = await harness()
 const loading = page.load(); accountState.user = { id: 'two', saveConsultations: true }; requests[0].resolve(envelope(birth)); await loading
 assert.equal(page.saved, null)
 definition.watch.editScope.call(page); requests.at(-1).resolve(envelope(birth)); await Promise.resolve()
 assert.equal(page.saved.solarDate, '2023-03-22')
 const saving = page.selectGender('male'); definition.onHide.call(page); requests.at(-1).resolve({ ...envelope(birth), gender: 'male' }); await saving
 assert.equal(page.saved, null); assert.equal(page.year, ''); assert.equal(page.gender, 'unspecified')
 page.visible = true; const failed = page.load(); requests.at(-1).reject({ status: 404 }); await failed
 assert.equal(page.ready, false); assert.match(page.error, /尚未启用/)
 page.ready = true; accountState.user.saveConsultations = false
 const count = requests.length; await page.selectGender('female'); await page.pick('year', { detail: { value: 77 } }); await page.autoSave()
 assert.equal(requests.length, count)
})

test('Gregorian selection clamps month lengths and rejects invalid or duplicate commits', async () => {
 const { page, requests } = await harness(); page.ready = true
 Object.assign(page, { year: '1980', month: '1', day: '31' })
 const february = page.pick('month', { detail: { value: 1 } }); assert.equal(page.day, '29'); requests.at(-1).resolve(envelope(birth)); await february
 Object.assign(page, { year: '1980', month: '2', day: '29' })
 const year = page.pick('year', { detail: { value: page.years.indexOf(1978) } }); assert.equal(page.day, '28'); requests.at(-1).resolve(envelope(birth)); await year
 const before = JSON.stringify(page.payload), count = requests.length
 for (const value of [-1, 9999, 1.5, 'bad']) await page.pick('year', { detail: { value } })
 await page.pick('year', { detail: { value: page.yearIndex } }); assert.equal(JSON.stringify(page.payload), before); assert.equal(requests.length, count)
 page.busy = true; await page.pick('month', { detail: { value: 6 } }); assert.equal(page.month, '2')
})


test('Read-only Yunqi uses the latest response, refreshes on changes and clears private dates on hide', async () => {
 const { page, requests, definition, accountState } = await harness('yunqi/yunqi')
 const first = page.load(); definition.watch.birthRevision.call(page)
 requests[1].resolve(envelope(birth)); await Promise.resolve(); assert.equal(page.birth.solarDate, '2023-03-22')
 requests[0].resolve(envelope(null)); await first; assert.equal(page.birth.solarDate, '2023-03-22')
 const late = page.load(); definition.onHide.call(page); requests.at(-1).resolve(envelope(birth)); await late
 assert.equal(page.birth, null); assert.equal(page.ready, false)
 page.visible = true; const other = page.load(); accountState.user = { id: 'two', saveConsultations: true }; requests.at(-1).resolve(envelope(birth)); await other
 assert.equal(page.birth, null)
 definition.watch.scope.call(page); requests.at(-1).resolve(envelope(null)); await Promise.resolve(); assert.equal(page.ready, true); assert.equal(page.birth, null)
 const failed = page.load(); requests.at(-1).reject({ status: 503 }); await failed; assert.match(page.error, /暂时无法读取/)
})
