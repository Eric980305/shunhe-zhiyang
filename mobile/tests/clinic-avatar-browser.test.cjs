// Opt-in rendered checks use synthetic owners and intercept every API request.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Hall avatars follow all 45 profiles/ranks, earned levels and automatic birth edits', { skip: process.env.WELLNESS_AVATAR_BROWSER_QA !== '1', timeout: 240000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4196/');
 assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(require('node:os').tmpdir(), 'wellness-avatar-browser');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const { freshWorkshop, startReview, clinicQuestion } = await import('../common/clinic-workshop.js');
 const browser = await chromium.launch({ channel: 'chrome', headless: true }); t.after(() => browser.close());
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
 const page = await context.newPage(), errors = [], unexpected = [], writes = [];
 page.on('pageerror', error => errors.push(error.message));
 let user = { id: 'avatar-fixture', username: 'fixture', saveConsultations: true, hasAvatar: false };
 const qi = { version: 'dahan-six-qi-v1', timezone: 'Asia/Shanghai', boundaryDay: false, candidates: [{ year: 2026, ganzhi: '丙午', annualMovement: '水运', movementStrength: '太过', governingQi: '少阴君火', earthQi: '阳明燥金', phase: '二之气', mainQi: '少阴君火', guestQi: '厥阴风木', startDate: '2026-03-20', endDate: '2026-05-21' }] };
 const makeBirth = (date, gender) => { const [year, month, day] = date.split('-').map(Number); return { input: { calendar: 'solar', year, month, day, isLeapMonth: false, gender }, solarDate: date, lunarDate: '固定换算样例', yunqi: qi }; };
 let savedBirth = null, failBirth = false;
 await page.route('**/*', async route => {
  const url = new URL(route.request().url()), method = route.request().method();
  if (!url.pathname.includes('/api/v1/')) return url.origin === base.origin ? route.continue() : route.fulfill({ status: 204, body: '' });
  const endpoint = url.pathname.split('/api/v1')[1]; let response = {}, status = 200;
  if (endpoint === '/auth/me') response = { user };
  else if (endpoint === '/auth/logout') { user = null; response = {}; }
  else if (endpoint === '/auth/birth-profile' && method === 'GET') { status = failBirth ? 503 : 200; response = { birthProfile: savedBirth, currentYunqi: qi }; }
  else if (endpoint === '/auth/birth-profile/preview' || (endpoint === '/auth/birth-profile' && method === 'PUT')) {
   const input = route.request().postDataJSON();
   const birth = makeBirth([input.year, String(input.month).padStart(2, '0'), String(input.day).padStart(2, '0')].join('-'), input.gender || 'unspecified');
   writes.push({ method, endpoint, input }); if (method === 'PUT') savedBirth = birth;
   response = { birthProfile: birth, ...(method === 'PUT' ? { currentYunqi: qi } : {}) };
  } else if (endpoint === '/auth/birth-profile' && method === 'PATCH') {
   const input = route.request().postDataJSON(); writes.push({ method, endpoint, input });
   savedBirth = { ...savedBirth, input: { ...savedBirth.input, gender: input.gender } }; response = { birthProfile: savedBirth, gender: input.gender, currentYunqi: qi };
  } else if (endpoint === '/auth/birth-profile' && method === 'DELETE') { savedBirth = null; response = { birthProfile: null, currentYunqi: qi }; }
  else { unexpected.push(method + ' ' + endpoint); status = 404; }
  return route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(response) });
 });
 await page.addInitScript(() => {
  if (!localStorage.getItem('wellness_session')) localStorage.setItem('wellness_session', JSON.stringify({ type: 'string', data: 'synthetic-avatar-session' }));
  if (!localStorage.getItem('qihe_zhiyang_locale')) localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: 'zh-CN' }));
 });
 const clinicUrl = base.href + '#/pages/clinic/clinic';
 await page.goto(clinicUrl); await page.waitForSelector('.avatar-sheet');
 const saveKey = 'shunhe_clinic_workshop_v1';
 const storage = () => page.evaluate(key => localStorage.getItem(key), saveKey);
 const expectPortrait = async (row, column) => {
  await page.waitForFunction(({ row, column }) => { const node = document.querySelector('.avatar-sheet'); const img = node?.querySelector('img'); return img?.complete && img.naturalWidth > 0 && node.style.left === `${-100 * column}%` && node.style.top === `${-100 * row}%`; }, { row, column });
  assert.ok(await page.locator('.avatar').evaluate(node => {
   const image = node.querySelector('img');
   return image.naturalWidth / 5 >= node.clientWidth * devicePixelRatio && image.naturalHeight / 9 >= node.clientHeight * devicePixelRatio;
  }), 'Every selected portrait must remain sharp at phone DPR 3');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
 };
 const storeGame = async xp => { const state = startReview({ ...freshWorkshop(), legacyXp: xp, xp }); await page.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify({ type: 'object', data: state })), { key: saveKey, state }); return state; };
 const portraits = [{ row: 0, date: null, gender: 'unspecified' }, ...[['2018-05-19', 1], ['1998-05-19', 3], ['1980-05-19', 5], ['1950-05-19', 7]].flatMap(([date, row]) => ['male', 'female'].map((gender, index) => ({ date, gender, row: row + index })))];
 for (const profile of portraits) for (const [column, xp] of [0, 120, 300, 600, 1000].entries()) {
  savedBirth = profile.date ? makeBirth(profile.date, profile.gender) : null;
  await storeGame(xp); const before = await storage(); await page.reload(); await expectPortrait(profile.row, column);
  assert.equal(await storage(), before, 'Portrait loads preserve exact pending-game bytes');
  if (column === 4) await page.screenshot({ path: path.join(output, `master-row-${profile.row}.png`) });
 }
 savedBirth = makeBirth('1998-05-19', 'male'); const initial = await storeGame(110); await page.reload(); await expectPortrait(3, 0);
 await page.locator('.quiz-entry').click(); await page.locator(`.answer-option[data-option="${clinicQuestion(initial.run).answer}"]`).click(); await expectPortrait(3, 1);
 const earned = await storage(); assert.equal(JSON.parse(earned).data.xp, 120);
 await page.locator('.uni-tabbar__item').nth(4).click(); await page.locator('.menu-row').filter({ hasText: '性别与出生信息' }).click();
 await page.locator('.gender-options .selected').filter({ hasText: '男' }).waitFor();
 await page.locator('.gender-options uni-button').filter({ hasText: '女' }).click();
 await page.locator('.birth-save-state').filter({ hasText: '已自动保存' }).waitFor();
 assert.equal(writes.filter(write => write.method === 'PATCH').length, 1);
 assert.equal(savedBirth.input.gender, 'female'); await page.goBack(); await page.locator('.uni-tabbar__item').nth(2).click(); await expectPortrait(4, 1); assert.equal(await storage(), earned);
 // A failed optional read keeps play available; clearing birth data returns the neutral row.
 savedBirth = null; await page.reload(); await expectPortrait(0, 1);
 failBirth = true; await page.reload(); await expectPortrait(0, 1); failBirth = false;
 for (const [locale, width] of [['zh-CN', 320], ['zh-CN', 390], ['en-US', 1280]]) {
  savedBirth = makeBirth('1950-05-19', 'female'); await storeGame(1000);
  await page.evaluate(locale => localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: locale })), locale);
  await page.setViewportSize({ width, height: 900 }); await page.reload(); await expectPortrait(8, 4);
  await page.screenshot({ path: path.join(output, `hall-${locale}-${width}.png`) });
  await page.locator('.uni-tabbar__item').nth(4).click(); await page.locator('.menu-row').filter({ hasText: locale === 'zh-CN' ? '性别与出生信息' : 'Gender & birth information' }).click();
  await page.locator('.gender-options .selected').waitFor(); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(output, `birth-${locale}-${width}.png`), fullPage: true }); await page.goBack(); await page.locator('.uni-tabbar__item').nth(2).click(); await expectPortrait(8, 4);
 }
 await page.locator('.uni-tabbar__item').nth(4).click(); await page.locator('.signout-button').click(); await page.locator('.account-form').waitFor();
 await page.locator('.uni-tabbar__item').nth(2).click(); await expectPortrait(0, 4);
 const privateStorage = await page.evaluate(() => Object.keys(localStorage).filter(key => !key.includes('locale')).map(key => localStorage.getItem(key)).join(''));
 assert.doesNotMatch(privateStorage, /1998-05-19|1950-05-19|solarDate|ageBand|"gender"/);
 assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
 fs.writeFileSync(path.join(output, 'browser-checks.json'), JSON.stringify({ portraits: 45, devicePixelRatio: 3, denseScreenPixels: true, realLevelCrossing: true, automaticGenderEdit: true, pendingSavePreserved: true, clearedOnSignOut: true, failureFallback: true, localOnlyPortraits: true, layouts: [320, 390, 1280], errors, unexpected }, null, 2));
});
