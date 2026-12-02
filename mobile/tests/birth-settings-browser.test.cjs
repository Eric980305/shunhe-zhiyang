// Every API response uses a synthetic owner; never access real account information.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Gender and birth settings autosave and update Profile, Yunqi and the hall without extra confirmation', { skip: process.env.WELLNESS_BIRTH_BROWSER_QA !== '1', timeout: 180000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4196/');
 assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(require('node:os').tmpdir(), 'wellness-birth-settings');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const browser = await chromium.launch({ channel: 'chrome', headless: true });
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
 const page = await context.newPage(), errors = [], unexpected = [], writes = [];
 t.after(async () => { await page.screenshot({ path: path.join(output, 'last-state.png'), fullPage: true }); await browser.close(); });
 page.on('pageerror', error => errors.push(error.message));
 const { freshWorkshop, startReview } = await import('../common/clinic-workshop.js');
 const game = JSON.stringify({ type: 'object', data: startReview({ ...freshWorkshop(), legacyXp: 120, xp: 120 }) });
 const saveKey = 'shunhe_clinic_workshop_v1';
 let user = { id: 'birth-fixture', username: 'fixture', nickname: '清风小鹿', saveConsultations: true, hasAvatar: false }, gender = 'unspecified', birth = null, failWrite = false, holdWrite = false, release;
 const qi = { version: 'dahan-six-qi-v1', timezone: 'Asia/Shanghai', boundaryDay: false, candidates: [{ year: 2026, ganzhi: '丙午', annualMovement: '水运', movementStrength: '太过', governingQi: '少阴君火', earthQi: '阳明燥金', phase: '二之气', mainQi: '少阴君火', guestQi: '厥阴风木', startDate: '2026-03-20', endDate: '2026-05-21' }] };
 const makeBirth = input => ({ input, solarDate: input.calendar === 'lunar' ? (input.isLeapMonth ? '2023-03-22' : '2023-02-20') : [input.year, String(input.month).padStart(2, '0'), String(input.day).padStart(2, '0')].join('-'), lunarDate: input.calendar === 'lunar' && input.isLeapMonth ? '2023年闰二月初一' : '固定换算测试样例', yunqi: qi });
 await page.route('**/*', async route => {
  const url = new URL(route.request().url()), method = route.request().method();
  if (!url.pathname.includes('/api/v1/')) return url.origin === base.origin ? route.continue() : route.fulfill({ status: 204, body: '' });
  const endpoint = url.pathname.split('/api/v1')[1]; let response, status = 200;
  if (endpoint === '/auth/me') response = { user };
  else if (endpoint === '/auth/logout') { user = null; response = {}; }
  else if (endpoint === '/auth/birth-profile') {
   if (method !== 'GET') {
    const input = method === 'DELETE' ? null : route.request().postDataJSON(); writes.push({ method, input });
    if (holdWrite) { await new Promise(resolve => { release = resolve; }); holdWrite = false; }
    if (failWrite) status = 503;
    else if (method === 'DELETE') { birth = null; gender = 'unspecified'; }
    else if (method === 'PATCH') { gender = input.gender; if (birth) birth = { ...birth, input: { ...birth.input, gender } }; }
    else if (method === 'PUT') { gender = input.gender; birth = makeBirth(input); }
    else { unexpected.push(method + ' ' + endpoint); status = 405; }
   }
   response = { birthProfile: birth, gender, currentYunqi: qi };
  } else { unexpected.push(method + ' ' + endpoint); response = {}; status = 404; }
  await route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(response) });
 });
 await page.addInitScript(({ game, saveKey }) => {
  localStorage.setItem('wellness_session', JSON.stringify({ type: 'string', data: 'synthetic-birth-session' }));
  if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, game);
  if (!localStorage.getItem('qihe_zhiyang_locale')) localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: 'zh-CN' }));
 }, { game, saveKey });
 const profile = () => page.locator('.uni-tabbar__item').nth(4).click();
 const settings = () => page.locator('.menu-row').filter({ hasText: /性别与出生信息|Gender & birth information/ }).click();
 const yunqi = () => page.locator('.menu-row').filter({ hasText: /五运六气|Five Movements & Six Qi/ }).click();
 const synced = () => page.locator('.birth-save-state').filter({ hasText: /已自动保存|Saved automatically/ }).waitFor();
 const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
 const symbol = async (text, color) => { await page.waitForFunction(text => document.querySelector('.account-gender')?.textContent === text, text); assert.equal(await page.locator('.account-gender').evaluate(node => getComputedStyle(node).color), color); };
 const pickDefault = async index => { await page.locator('.birth-select').nth(index).click(); await page.getByText('完成', { exact: true }).last().click(); };
 await page.goto(base.href + '#/pages/profile/profile'); await page.locator('.menu-row').filter({ hasText: '性别与出生信息' }).waitFor();
 assert.equal(await page.locator('.account-gender').count(), 0); assert.equal(await page.locator('.menu-row').filter({ hasText: '五运六气' }).count(), 1);
 await settings(); await page.locator('.gender-unknown').waitFor();
 assert.equal(await page.locator('.gender-options uni-button').count(), 2);
 assert.equal(await page.locator('.gender-symbol.male').evaluate(node => getComputedStyle(node).color), 'rgb(22, 116, 188)');
 assert.equal(await page.locator('.gender-symbol.female').evaluate(node => getComputedStyle(node).color), 'rgb(199, 53, 78)');
 await page.screenshot({ path: path.join(output, 'settings-unknown.png'), fullPage: true });
 await page.locator('.birth-select').first().click(); await page.getByText('取消', { exact: true }).last().click();
 assert.equal(writes.length, 0); assert.match(await page.locator('.birth-select').first().innerText(), /选择/);
 holdWrite = true; await page.locator('.gender-options uni-button').filter({ hasText: '女' }).click();
 await page.waitForFunction(() => document.querySelector('.birth-save-state')?.textContent.includes('正在同步'));
 assert.ok(await page.locator('.gender-options uni-button').first().getAttribute('disabled') !== null);
 await page.locator('.gender-options uni-button').first().evaluate(node => node.click());
 assert.equal(writes.length, 1); release(); await synced(); assert.equal(gender, 'female'); assert.equal(birth, null);
 await page.goBack(); await symbol('♀', 'rgb(199, 53, 78)');
 await settings(); await page.locator('.gender-options uni-button').filter({ hasText: '男' }).click(); await synced();
 await page.goBack(); await symbol('♂', 'rgb(22, 116, 188)');
 await yunqi(); await page.getByText('尚未设置完整生日', { exact: true }).waitFor();
 await page.locator('.yunqi-action').click(); await page.locator('.gender-options .selected').waitFor();
 const beforeDate = writes.length; await pickDefault(0); await pickDefault(1); assert.equal(writes.length, beforeDate);
 await pickDefault(2); await synced(); assert.equal(birth.solarDate, '1978-05-15'); assert.equal(birth.input.gender, 'male');
 assert.equal(writes.filter(write => write.method === 'PUT').length, 1);
 assert.equal(await page.locator('.birth-primary').count(), 0);
 await page.locator('.birth-result .birth-secondary').click(); await page.locator('.yunqi-dates').filter({ hasText: '1978-05-15' }).waitFor(); await page.locator('.yunqi-card').waitFor();
 await page.goBack();
 birth = makeBirth({ calendar: 'lunar', year: 2023, month: 2, day: 1, isLeapMonth: false, gender });
 await page.reload(); await page.locator('.leap-row').waitFor(); await page.locator('.leap-row uni-switch').click(); await synced();
 assert.equal(birth.solarDate, '2023-03-22'); assert.equal(birth.input.isLeapMonth, true);
 await page.locator('.birth-result').filter({ hasText: '2023年闰二月初一' }).waitFor();
 failWrite = true; await page.locator('.gender-options uni-button').filter({ hasText: '女' }).click(); await page.locator('.birth-error').waitFor();
 assert.equal(gender, 'male'); assert.doesNotMatch(await page.locator('.birth-save-state').innerText(), /已自动保存/);
 failWrite = false; await page.locator('.birth-secondary').filter({ hasText: '重试同步' }).click(); await synced(); assert.equal(gender, 'female');
 await page.locator('.birth-delete').click(); await page.getByText('取消', { exact: true }).last().click(); assert.ok(birth);
 await page.locator('.birth-delete').click(); await page.getByText('删除', { exact: true }).last().click(); await page.locator('.gender-unknown').waitFor();
 assert.equal(birth, null); assert.equal(gender, 'unspecified');
 // Start the tab directly after the nested settings/display flow.
 await page.goto(base.href + '?case=after-delete#/pages/profile/profile', { waitUntil: 'domcontentloaded' }); await page.locator('.menu-row').filter({ hasText: '性别与出生信息' }).waitFor();
 assert.equal(await page.locator('.account-gender').count(), 0);
 for (const [locale, width] of [['zh-CN', 320], ['zh-CN', 390], ['en-US', 320], ['en-US', 390], ['en-US', 1280]]) {
  gender = 'female'; birth = makeBirth({ calendar: 'lunar', year: 2023, month: 2, day: 1, isLeapMonth: true, gender });
  await page.evaluate(locale => localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: locale })), locale);
  await page.setViewportSize({ width, height: 900 }); await page.reload(); await symbol('♀', 'rgb(199, 53, 78)');
  await noOverflow(); await page.screenshot({ path: path.join(output, `profile-${locale}-${width}.png`), fullPage: true });
  await settings(); await page.locator('.birth-result').waitFor(); await noOverflow();
  await page.screenshot({ path: path.join(output, `settings-${locale}-${width}.png`), fullPage: true }); await page.goBack();
  await yunqi(); await page.locator('.yunqi-card').waitFor(); await noOverflow();
  await page.screenshot({ path: path.join(output, `yunqi-${locale}-${width}.png`), fullPage: true }); await page.goBack();
 }
 await page.locator('.uni-tabbar__item').nth(2).click();
 await page.waitForFunction(() => document.querySelector('.avatar-sheet')?.style.top === '-200%');
 assert.equal(await page.evaluate(key => localStorage.getItem(key), saveKey), game);
 await profile(); await page.locator('.signout-button').click(); await page.locator('.account-form').waitFor(); assert.equal(await page.locator('.account-gender').count(), 0);
 const stored = await page.evaluate(() => Object.keys(localStorage).filter(key => !key.includes('locale')).map(key => localStorage.getItem(key)).join(''));
 assert.doesNotMatch(stored, /solarDate|birthProfile|ageBand|"gender"|1978-05-15|2023-03-22/);
 assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
 fs.writeFileSync(path.join(output, 'browser-checks.json'), JSON.stringify({ independentGender: true, unknownNotSelectable: true, bothSymbolsAndColors: true, committedDateAutoSave: true, cancelledDateNotSaved: true, lunarLeapMonth: true, serializedWrites: true, retryAndDelete: true, profileYunqiHallUpdated: true, pendingGameUnchanged: true, noPrivateDeviceCache: true, layouts: [320, 390, 1280], errors, unexpected }, null, 2));
});
