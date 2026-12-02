// Run only against isolated local previews. External requests are blocked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

test('Gathering hall: all 39 herbs, review, locks, reload, fixed navigation and bilingual layouts', { skip: process.env.WELLNESS_WORKSHOP_BROWSER_QA !== '1', timeout: 300000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4183/');
 assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(os.tmpdir(), 'wellness-clinic-gathering-browser');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const { CLINIC_HERBS, HERB_DRAWERS } = await import('../common/clinic-herbs.js');
 const { freshWorkshop, clinicQuestion, routeForHerb } = await import('../common/clinic-workshop.js');
 const browser = await chromium.launch({ channel: 'chrome', headless: true }); t.after(() => browser.close());
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
 await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.origin });
 const page = await context.newPage(); const errors = [], failures = [], warnings = [];
 page.on('pageerror', error => errors.push(error.message));
 page.on('console', message => { if (['warning', 'error'].includes(message.type())) warnings.push(message.text()) });
 page.on('response', response => { if (response.url().startsWith(base.origin) && response.status() >= 400) failures.push(response.status() + ' ' + new URL(response.url()).pathname) });
 await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.fulfill({ status: 204, body: '' }));
 await page.addInitScript(state => {
  if (!localStorage.getItem('qihe_zhiyang_locale')) localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: 'zh-CN' }));
  if (!localStorage.getItem('shunhe_clinic_workshop_v1')) localStorage.setItem('shunhe_clinic_workshop_v1', JSON.stringify({ type: 'object', data: state }));
 }, freshWorkshop());
 const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('shunhe_clinic_workshop_v1')).data);
 const click = async selector => {
  if (['.journey-entry', '.notebook-entry'].includes(selector) && !await page.locator(selector).count()) await page.locator('.guide-entry').click();
  await page.locator(selector).click();
 };
 const expectFeedbackVisible = async () => page.waitForFunction(() => {
  const feedback = document.querySelector('.answer-feedback')?.getBoundingClientRect();
  const next = document.querySelector('.continue-question')?.getBoundingClientRect();
  const nav = document.querySelector('.game-nav')?.getBoundingClientRect();
  return feedback && next && nav && feedback.top >= 44 && next.bottom + 8 <= nav.top;
 }, null, { timeout: 3000 });
 const shot = async name => {
  if (await page.locator('.answer-feedback').count()) await expectFeedbackVisible();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ': horizontal overflow');
  assert.equal(await page.locator('vite-error-overlay, nextjs-portal').count(), 0, name + ': framework overlay');
  const clipped = await page.locator('.workshop button').evaluateAll(nodes => nodes.filter(node => node.clientWidth > 0 && ((node.scrollWidth > node.clientWidth + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowX)) || (node.scrollHeight > node.clientHeight + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowY)))).map(node => node.textContent));
  assert.deepEqual(clipped, [], name + ': clipped controls');
  const nav = await page.locator('.game-nav').boundingBox(); assert.ok(nav.y >= 0 && nav.y + nav.height <= 794, name + ': game navigation visible above native tabs');
  await page.screenshot({ path: path.join(output, name + '.png'), fullPage: false });
 };
 await page.goto(new URL('#/pages/clinic/clinic', base).href); await page.waitForSelector('.category-drawer');
 assert.match(await page.title(), /知养/); assert.equal(await page.locator('.category-drawer').count(), 12); await shot('hall-fresh-390');
 assert.equal(await page.locator('.game-nav').evaluate(node => getComputedStyle(node).position), 'fixed');
 assert.equal(await page.locator('.scene-art').evaluate(node => getComputedStyle(node).display), 'block');
 for (const region of HERB_DRAWERS) {
  await click('.category-drawer[data-drawer="' + region.id + '"]');
  for (const herb of CLINIC_HERBS.filter(herb => herb.drawer === region.id)) {
   await click('.drawer-herb[data-dialog-herb="' + herb.id + '"]'); assert.match(await page.locator('.detail-status').innerText(), /待点亮/);
   assert.equal(await page.locator('.distribution-regions').innerText(), herb.distribution.regions.zh); assert.equal(await page.locator('.distribution-context').innerText(), herb.distribution.context.zh);
   await click('.distribution-source'); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), herb.distribution.url);
   await click('.back-to-drawer');
  }
  await click('.close-cabinet');
 }
 assert.equal((await saved()).collected.length, 0); assert.equal((await saved()).xp, 0); assert.equal((await saved()).read.length, 39);
 await click('.nav-gather'); assert.equal(await page.locator('.route-pin').count(), 5); await shot('map-390');
 await click('.route-pin[data-route="bamboo"]'); await shot('trail-390');
 await click('.encounter-card[data-encounter="baizhu"]'); await shot('question-390');
 let state = await saved(), q = clinicQuestion(state.run), wrong = q.options.find(option => option.id !== q.answer).id;
 await click('.answer-option[data-option="' + wrong + '"]'); await shot('wrong-390');
 assert.equal((await saved()).xp, 0); assert.equal((await saved()).collected.length, 0);
 await page.reload(); await click('.journey-entry'); await page.waitForSelector('.answer-feedback'); await expectFeedbackVisible(); assert.equal((await saved()).xp, 0); assert.equal(await page.locator('.answer-option:not([disabled])').count(), 0);
 await click('.continue-question');
 for (const herb of CLINIC_HERBS) {
  await click('.nav-gather'); await click('.route-pin[data-route="' + routeForHerb(herb.id).id + '"]');
  await click('.encounter-card[data-encounter="' + herb.id + '"]');
  state = await saved(); q = clinicQuestion(state.run);
  assert.equal(q.herb.id, herb.id); await click('.answer-option[data-option="' + q.answer + '"]');
  await expectFeedbackVisible();
  const paid = await saved(); assert.equal(paid.xp, paid.collected.length * 10);
  if (herb.id === 'baizhu') {
   await shot('collected-390'); await page.reload(); await click('.quiz-entry'); await page.waitForSelector('.answer-feedback'); await expectFeedbackVisible(); assert.equal((await saved()).xp, 10);
   await click('.review-source'); assert.match(await page.locator('.detail-status').innerText(), /已采集/); await click('.close-cabinet');
  }
  await click('.continue-question');
 }
 state = await saved(); assert.equal(state.collected.length, 39); assert.equal(state.xp, 390); assert.equal(state.correct, 39);
 await click('.nav-atlas'); assert.equal(await page.locator('.specimen-locked').count(), 0); await shot('atlas-complete-390');
 await page.locator('.atlas-search input').fill('Dang Shen'); assert.equal(await page.locator('.specimen').count(), 1);
 await click('.specimen'); assert.match(await page.locator('.detail-status').innerText(), /已采集/); await click('.back-to-drawer'); await click('.close-cabinet');
 assert.equal(await page.locator('.atlas-search input').inputValue(), 'Dang Shen');
 await click('.nav-hall'); await click('.quiz-entry');
 for (let i = 0; i < 5; i++) {
  state = await saved(); q = clinicQuestion(state.run);
  const option = i === 1 ? q.options.find(option => option.id !== q.answer).id : q.answer;
  await click('.answer-option[data-option="' + option + '"]');
  if (i === 0) { const xp = (await saved()).xp; await click('.nav-hall'); await click('.journey-entry'); assert.equal((await saved()).xp, xp); }
  await click('.continue-question');
 }
 assert.equal((await saved()).xp, 430); assert.equal((await saved()).collected.length, 39); assert.match(await page.locator('.summary-score').innerText(), /4\/5/); await shot('review-summary-390');
 await click('.another-review'); state = await saved(); q = clinicQuestion(state.run); await click('.answer-option[data-option="' + q.answer + '"]');
 const earned = (await saved()).xp; await click('.pause-quiz'); await click('.end-round'); await page.locator('.uni-modal__btn_primary').click(); assert.equal((await saved()).run, null); assert.equal((await saved()).xp, earned);
 await click('.player-info'); assert.equal(await page.locator('.level-stage').count(), 5); await shot('levels-390'); await click('.close-cabinet');
 await click('.rules-entry'); await shot('rules-390'); await click('.close-cabinet');
 await click('.nav-hall'); await click('.category-drawer[data-drawer="qi"]'); await page.locator('.uni-tabbar__item').nth(1).click(); await page.locator('.uni-tabbar__item').nth(2).click(); assert.equal(await page.locator('.cabinet-overlay').count(), 0);
 // Check the complete English catalog independently of the translated layout samples.
 await page.evaluate(() => localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: 'en-US' })));
 await page.reload(); await page.waitForSelector('.category-drawer');
 for (const region of HERB_DRAWERS) {
  await click('.category-drawer[data-drawer="' + region.id + '"]');
  for (const herb of CLINIC_HERBS.filter(herb => herb.drawer === region.id)) {
   await click('.drawer-herb[data-dialog-herb="' + herb.id + '"]');
   assert.equal(await page.locator('.distribution-regions').innerText(), herb.distribution.regions.en);
   assert.equal(await page.locator('.distribution-context').innerText(), herb.distribution.context.en);
   await click('.back-to-drawer');
  }
  await click('.close-cabinet');
 }
 // Revisit locked and mixed states on every supported viewport/locale, without importing user data.
 for (const locale of ['zh-CN', 'en-US']) for (const width of [320, 390, 1280]) {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(({ locale, state }) => { localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: locale })); localStorage.setItem('shunhe_clinic_workshop_v1', JSON.stringify({ type: 'object', data: state })); }, { locale, state: { ...freshWorkshop(), legacyXp: 119, xp: 119, collected: ['baizhu'], read: ['dangshen'] } });
  await page.reload(); await page.waitForSelector('.category-drawer');
  const motifs = ['consult', 'study', 'hall', 'shop', 'profile'];
  for (let selected = 0; selected < 5; selected++) {
   await page.locator('.uni-tabbar__item').nth(selected).click();
   await page.waitForFunction(() => [...document.querySelectorAll('.uni-tabbar__icon img')].every(img => img.complete && img.naturalWidth === 81));
   const sources = await page.locator('.uni-tabbar__icon img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')));
   assert.deepEqual(sources, motifs.map((motif, index) => '/static/tabbar/' + motif + (index === selected ? '-active.png' : '-normal.png')));
  }
  await page.locator('.uni-tabbar__item').nth(2).click(); await page.waitForSelector('.category-drawer'); await shot('hall-' + locale + '-' + width);
  await click('.nav-gather'); await shot('map-' + locale + '-' + width); await click('.route-pin[data-route="pine"]'); await shot('route-' + locale + '-' + width);
  await click('.encounter-card[data-encounter="chenpi"]'); state = await saved(); q = clinicQuestion(state.run); await shot('question-' + locale + '-' + width);
  await click('.answer-option[data-option="' + q.answer + '"]'); assert.match(await page.locator('.player-name').innerText(), /Lv\.2/); await shot('reward-' + locale + '-' + width); await click('.continue-question');
  await click('.nav-atlas'); assert.equal(await page.locator('.specimen-locked').count(), 37); await shot('atlas-' + locale + '-' + width);
  await page.locator('.atlas-search input').fill('Dang Shen'); await click('.specimen'); await shot('detail-' + locale + '-' + width); await click('.seek-herb'); assert.equal(await page.locator('.encounter-target').count(), 1);
  await click('.nav-hall'); await click('.category-drawer[data-drawer="rest"]'); await shot('drawer-' + locale + '-' + width); await click('.close-cabinet');
  await click('.rules-entry'); await shot('rules-' + locale + '-' + width); await click('.close-cabinet');
 }
 assert.deepEqual(errors, []); assert.deepEqual(failures, []); assert.deepEqual(warnings, []);
 fs.writeFileSync(path.join(output, 'browser-checks.json'), JSON.stringify({ page: await page.url(), title: await page.title(), allHerbs: 39, routes: 5, categories: 12, locales: ['zh-CN', 'en-US'], widths: [320, 390, 1280], errors, failures, warnings, browser: 'Browser plugin not available; installed Playwright and Chrome' }, null, 2));
});
