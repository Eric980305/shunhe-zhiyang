// Run against an isolated local preview; never call external services or use real accounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

test('An apprentice can finish six connected outings, recover interruptions and explore freely', { skip: process.env.WELLNESS_EXPLORATION_BROWSER_QA !== '1', timeout: 240000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://localhost:5173/');
 assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(os.tmpdir(), 'wellness-exploration-browser');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const { CLINIC_CHAPTERS, freshJourney } = await import('../common/clinic-journey.js');
 const { freshWorkshop, clinicQuestion, routeForHerb } = await import('../common/clinic-workshop.js');
 const browser = await chromium.launch({ channel: 'chrome', headless: true }); t.after(() => browser.close());
 const context = await browser.newContext({ viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true });
 const page = await context.newPage(), errors = [], failures = [];
 page.on('pageerror', error => errors.push(error.message));
 page.on('response', response => { if (response.url().startsWith(base.origin) && response.status() >= 400) failures.push(response.status() + ' ' + new URL(response.url()).pathname) });
 await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.fulfill({ status: 204, body: '' }));
 await page.addInitScript(({ journey, workshop }) => {
  for (const [key, type, data] of [['qihe_zhiyang_locale', 'string', 'zh-CN'], ['shunhe_clinic_journey_v1', 'object', journey], ['shunhe_clinic_workshop_v1', 'object', workshop]]) if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ type, data }));
  localStorage.setItem('shunhe_reading_size_v1', JSON.stringify({ type: 'number', data: 30 }));
 }, { journey: freshJourney(), workshop: freshWorkshop() });
 const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem('shunhe_clinic_' + key + '_v1')).data, key);
 const click = async selector => {
  if (['.journey-entry', '.notebook-entry'].includes(selector) && !await page.locator(selector).count()) await page.locator('.guide-entry').click();
  await page.locator(selector).click();
 };
 const shot = async name => {
  await page.waitForFunction(() => [...document.querySelectorAll('.scene-art,.avatar')].every(node => { const img = node.querySelector('img'); return img && img.complete && img.naturalWidth > 0 }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ': overflow');
  assert.equal(await page.locator('vite-error-overlay,.reading-settings,.reading-large').count(), 0, name + ': obsolete preference or build error');
  const clipped = await page.locator('.workshop button,.journey-page button').evaluateAll(nodes => nodes.filter(node => node.clientWidth && ((node.scrollWidth > node.clientWidth + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowX)) || (node.scrollHeight > node.clientHeight + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowY)))).map(node => node.textContent));
  assert.deepEqual(clipped, [], name + ': clipped controls');
  const small = await page.locator('.journey-entry,.notebook-entry,.outing-open,.outing-replay,.mentor-hint,.bring-home,.pause-quiz,.discovery-card').evaluateAll(nodes => nodes.filter(node => node.clientWidth && node.getBoundingClientRect().height < 44).map(node => node.textContent));
  assert.deepEqual(small, [], name + ': touch targets');
  if (await page.locator('.game-nav').count()) {
   const nav = await page.locator('.game-nav').boundingBox();
   assert.ok(nav.y >= 0 && nav.y + nav.height <= 850, name + ': fixed navigation');
  }
  await page.screenshot({ path: path.join(output, name + '.png'), fullPage: false });
 };
 t.after(async () => { if (!page.isClosed()) await page.screenshot({ path: path.join(output, 'last-state.png') }).catch(() => {}) });
 await page.goto(new URL('#/pages/clinic/clinic', base).href); await page.waitForSelector('.guide-entry');
 assert.equal(await page.locator('.exploration-guide').count(), 0); await click('.guide-entry');
 assert.equal(await page.locator('.category-drawer').count(), 12); assert.equal(await page.locator('.guide-steps > uni-text').count(), 3); await shot('hall-first-390');
 await click('.journey-entry'); await page.waitForSelector('.scene-question');
 let chapter = CLINIC_CHAPTERS[0];
 await click('.scene-option[data-choice="' + chapter.scenes[0].answer + '"]'); await click('.scene-card .journey-primary');
 assert.equal((await saved('journey')).step, 1);
 await click('.journey-back'); await click('.journey-entry'); await page.waitForSelector('.scene-question'); assert.equal((await saved('journey')).step, 1);
 await page.reload(); await page.waitForSelector('.scene-question'); assert.equal((await saved('journey')).step, 1);
 await click('.scene-option[data-choice="' + ((chapter.scenes[1].answer + 1) % 3) + '"]'); assert.match(await page.locator('.feedback-label').innerText(), /重新选择/);
 for (let outing = 0; outing < CLINIC_CHAPTERS.length; outing++) {
  chapter = CLINIC_CHAPTERS[outing];
  let state = await saved('journey'); assert.equal(state.chapter, chapter.id);
  for (let step = state.step; step < chapter.scenes.length; step++) {
   await click('.scene-option[data-choice="' + chapter.scenes[step].answer + '"]');
   await page.waitForFunction(() => document.querySelector('.scene-feedback')?.getBoundingClientRect().top >= 43);
   await click('.scene-card .journey-primary');
  }
  await page.waitForSelector('.journey-fieldwork-action');
  if (!outing) await shot('story-result-390');
  await click('.journey-fieldwork-action'); await page.waitForSelector('.encounter-target');
  assert.equal(await page.locator('.encounter-card').first().getAttribute('data-encounter'), chapter.herb);
  assert.ok((await page.locator('.encounter-card').first().innerText()).length > 20); if (!outing) await shot('target-trail-390');
  await click('.encounter-card[data-encounter="' + chapter.herb + '"]'); await page.waitForSelector('.mentor-hint');
  let workshop = await saved('workshop'), question = clinicQuestion(workshop.run);
  if (!outing) {
   await click('.mentor-hint'); await page.waitForSelector('.hint-copy'); await shot('mentor-hint-390'); assert.equal((await saved('workshop')).xp, 0);
   const serial = workshop.run.serial;
   await click('.answer-option[data-option="' + question.options.find(option => option.id !== question.answer).id + '"]'); await click('.bring-home');
   workshop = await saved('workshop'); assert.ok(workshop.run.serial > serial); assert.equal(workshop.xp, 0); assert.equal(clinicQuestion(workshop.run).herb.id, chapter.herb);
   await click('.pause-quiz'); await page.reload(); await page.waitForSelector('.guide-entry'); await click('.guide-entry'); await click('.journey-entry'); await page.waitForSelector('.answer-option');
   assert.equal((await saved('workshop')).run.serial, workshop.run.serial); question = clinicQuestion(workshop.run);
  }
  await click('.answer-option[data-option="' + question.answer + '"]');
  assert.equal((await saved('workshop')).xp, (outing + 1) * 10);
  if (!outing) {
   await page.reload(); await page.waitForSelector('.guide-entry'); await click('.guide-entry'); assert.match(await page.locator('.journey-entry').innerText(), /带回药柜/); await click('.journey-entry');
  } else await click('.bring-home');
  await page.waitForSelector('.detail-status'); assert.match(await page.locator('.detail-status').innerText(), /已采集/);
  workshop = await saved('workshop'); assert.equal(workshop.xp, (outing + 1) * 10); assert.ok(workshop.read.includes(chapter.herb)); assert.equal(workshop.run.index, 1);
  await click('.close-cabinet'); if (!outing) await shot('homecoming-390');
  await click('.notebook-entry'); assert.equal(await page.locator('.outing-card').count(), 6); assert.equal(await page.locator('.outing-stamp').count(), outing + 1);
  if (!outing) { assert.ok((await page.locator('[data-outing="door"] .outing-concepts').innerText()).includes(chapter.scenes[0].concept.zh)); await shot('notebook-first-390') }
  await click('.close-cabinet');
  if (outing < CLINIC_CHAPTERS.length - 1) { await click('.journey-entry'); await page.waitForSelector('.scene-question') }
 }
 assert.equal((await saved('journey')).completed.length, 6); assert.equal((await saved('workshop')).collected.length, 6);
 await click('.notebook-entry'); assert.equal(await page.locator('.outing-stamp').count(), 6); await shot('notebook-complete-390');
 await page.locator('.outing-replay').first().click(); await page.waitForSelector('.chapter-result'); assert.equal((await saved('journey')).completed.length, 6);
 await page.locator('.chapter-result .journey-secondary').last().click(); await page.waitForSelector('.scene-question'); assert.equal((await saved('journey')).completed.length, 6);
 await click('.journey-back'); await click('.guide-entry'); assert.match(await page.locator('.journey-entry').innerText(), /再认识一味/); await shot('hall-six-outings-390');
 await click('.journey-entry'); await page.waitForSelector('.encounter-target'); assert.equal(await page.locator('.encounter-target').count(), 1);
 await click('.nav-hall'); await click('.quiz-entry'); let workshop = await saved('workshop'), question = clinicQuestion(workshop.run);
 await click('.answer-option[data-option="' + question.answer + '"]'); const earned = (await saved('workshop')).xp;
 await click('.pause-quiz'); await click('.end-round'); await page.locator('.uni-modal__btn_default').click(); assert.ok((await saved('workshop')).run);
 await click('.end-round'); await page.locator('.uni-modal__btn_primary').click(); assert.equal((await saved('workshop')).run, null); assert.equal((await saved('workshop')).xp, earned);
 // Representative narrow/desktop and bilingual states, including obsolete device preferences.
 for (const locale of ['zh-CN', 'en-US']) for (const width of [320, 390, 1280]) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(({ locale, journey, workshop }) => {
   localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: locale }));
   localStorage.setItem('shunhe_clinic_journey_v1', JSON.stringify({ type: 'object', data: journey }));
   localStorage.setItem('shunhe_clinic_workshop_v1', JSON.stringify({ type: 'object', data: workshop }));
  }, { locale, journey: freshJourney(), workshop: freshWorkshop() });
  await page.reload(); await page.waitForSelector('.guide-entry'); await click('.guide-entry'); await shot('hall-' + locale + '-' + width);
  await click('.notebook-entry'); await shot('notebook-' + locale + '-' + width); await click('.close-cabinet');
  await click('.nav-gather'); assert.equal(await page.locator('.route-pin').count(), 5); await click('.route-pin[data-route="' + routeForHerb('chenpi').id + '"]'); await shot('trail-' + locale + '-' + width);
  await click('.encounter-card[data-encounter="chenpi"]'); await click('.mentor-hint'); await shot('hint-' + locale + '-' + width);
  workshop = await saved('workshop'); question = clinicQuestion(workshop.run); await click('.answer-option[data-option="' + question.answer + '"]'); await shot('answer-' + locale + '-' + width);
  await click('.bring-home'); await click('.close-cabinet'); await click('.journey-entry'); await page.waitForSelector('.scene-question'); await shot('story-' + locale + '-' + width);
  await click('.scene-option[data-choice="' + CLINIC_CHAPTERS[0].scenes[0].answer + '"]'); await shot('story-feedback-' + locale + '-' + width); await click('.journey-back');
  await page.locator('.uni-tabbar__item').nth(4).click(); assert.equal(await page.locator('.reading-settings,.settings-entry,.reading-large').count(), 0);
  await page.locator('.uni-tabbar__item').nth(2).click();
 }
 assert.deepEqual(errors, []); assert.deepEqual(failures, []);
 fs.writeFileSync(path.join(output, 'browser-checks.json'), JSON.stringify({ outings: 6, scenes: 18, recovery: true, freeHint: true, wrongRetry: true, rewardsExactlyOnce: true, roundConfirmation: true, locales: ['zh-CN', 'en-US'], widths: [320, 390, 1280], errors, failures }, null, 2));
});
