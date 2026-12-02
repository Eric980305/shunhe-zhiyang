// Opt-in browser QA; isolated guest saves and no external reading requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Illustrated constitution casebook: portraits, patients, doses, Back history and bilingual layouts', { skip: process.env.WELLNESS_CASEBOOK_BROWSER_QA !== '1', timeout: 240000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4195/');
 assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(os.tmpdir(), 'wellness-concrete-casebook-browser');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const { CASEBOOK_READINGS, CASEBOOK_TOPICS, CASEBOOK_CONSTITUTIONS, findCasebookReadings, casebookProportions } = await import('../common/clinic-casebook.js');
 const { SEASONAL_FOOD } = await import('../common/seasonal-food.js');
 const { freshWorkshop, startReview, clinicQuestion, workshopAction } = await import('../common/clinic-workshop.js');
 let initial = startReview(freshWorkshop());
 initial = workshopAction(initial, { type: 'answer', serial: initial.run.serial, index: 0, option: clinicQuestion(initial.run).answer });
 const browser = await chromium.launch({ channel: 'chrome', headless: true }); t.after(() => browser.close());
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
 await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.origin });
 const page = await context.newPage(); const errors = [], failures = [], warnings = [], external = []; let frameworkStatistics = 0;
 page.on('pageerror', error => errors.push(error.message));
 page.on('console', message => { if (['warning', 'error'].includes(message.type())) warnings.push(message.text()) });
 page.on('response', response => { if (response.url().startsWith(base.origin) && response.status() >= 400) failures.push(response.status() + ' ' + new URL(response.url()).pathname) });
 await context.route('**/*', route => {
  const target = new URL(route.request().url());
  if (target.origin === base.origin) return route.continue();
  // Existing compiler statistics are isolated from reading dependencies and blocked.
  if (target.hostname === 'tongji-collector.dcloud.net.cn' && target.pathname === '/WebTrack.gif') frameworkStatistics++;
  else external.push(target.origin + target.pathname);
  return route.fulfill({ status: 204, body: '' });
 });
 await page.addInitScript(state => {
  if (!localStorage.getItem('qihe_zhiyang_locale')) localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: 'zh-CN' }));
  if (!localStorage.getItem('shunhe_clinic_workshop_v1')) localStorage.setItem('shunhe_clinic_workshop_v1', JSON.stringify({ type: 'object', data: state }));
 }, initial);
 const click = async selector => {
  if (['.journey-entry', '.notebook-entry'].includes(selector) && !await page.locator(selector).count()) await page.locator('.guide-entry').click();
  await page.locator(selector).click();
 };
 const saved = () => page.evaluate(() => localStorage.getItem('shunhe_clinic_workshop_v1'));
 const text = (value, locale) => locale === 'zh-CN' ? value.zh : value.en;
 const screenshot = async name => {
  await page.locator('uni-toast').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ': horizontal overflow');
  assert.equal(await page.locator('vite-error-overlay, nextjs-portal').count(), 0, name + ': framework overlay');
  const clipped = await page.locator('.casebook-page button, .prescription-row, .seasonal-page button, .season-entry, .mentor-note button').evaluateAll(nodes => nodes.filter(node => node.clientWidth && ((node.scrollWidth > node.clientWidth + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowX)) || (node.scrollHeight > node.clientHeight + 2 && ['hidden', 'clip'].includes(getComputedStyle(node).overflowY)))).map(node => node.textContent));
  assert.deepEqual(clipped, [], name + ': clipped controls');
  await page.screenshot({ path: path.join(output, name + '.png'), fullPage: name.startsWith('constitutions-') });
 };
 const portraitsLoaded = () => page.waitForFunction(() => { const images = Array.from(document.querySelectorAll('.constitution-portrait img')); return images.length === 8 && images.every(image => image.complete && image.naturalWidth === 288) });
 const openBook = async () => { await click('.casebook-entry'); await page.locator('.casebook-constitution').first().waitFor(); assert.equal(await page.locator('.casebook-constitution').count(), 8); await portraitsLoaded() };
 const backToOverview = async () => { await click('.casebook-back'); await page.locator('.reading-tabs').waitFor() };
 await page.goto(new URL('#/pages/clinic/clinic', base).href); await page.locator('.casebook-entry').waitFor();
 const before = await saved();
 for (const locale of ['zh-CN', 'en-US']) {
  if (locale === 'en-US') await click('.language-button');
  await openBook(); assert.equal(await page.title(), locale === 'zh-CN' ? '医案簿' : 'Casebook');
  await screenshot('constitutions-' + locale + '-390');
  for (const [index, constitution] of CASEBOOK_CONSTITUTIONS.entries()) {
   await click('[data-constitution="' + constitution.id + '"]'); await page.locator('.casebook-constitution-detail').waitFor();
   const related = findCasebookReadings('', 'all', 'all', constitution.id);
   assert.equal(await page.locator('.casebook-reading').count(), related.length);
   assert.equal(await page.locator('.constitution-detail-portrait').getAttribute('aria-label'), text(constitution.portraitAlt, locale));
   assert.equal(await page.locator('.casebook-guide-toggle').getAttribute('aria-expanded'), 'false');
   await click('.casebook-guide-toggle'); assert.equal(await page.locator('.pattern-guide .casebook-paragraph').count(), 2);
   await click('.casebook-copy-guide'); assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes(constitution.references[0].url));
   if (constitution.id === 'special') {
    assert.ok((await page.locator('.casebook-empty').innerText()).includes(locale === 'zh-CN' ? '暂未收录' : 'No related case'));
    await page.evaluate(() => scrollTo(0, 0)); await screenshot('special-empty-' + locale + '-390');
    await click('.casebook-reset'); await page.locator('.casebook-reading').last().waitFor(); assert.equal(await page.locator('.casebook-reading').count(), 8);
    await page.goBack(); await page.locator('.casebook-constitution').first().waitFor(); continue;
   }
   const selected = constitution.id === 'qi-deficiency' ? related.filter(reading => ['dizziness-20181120', 'eczema-20111110'].includes(reading.id)) : related.slice(0, 1);
   for (const reading of selected) {
   await click('[data-reading="' + reading.id + '"]'); await page.locator('.casebook-prescription').waitFor();
   assert.ok(page.url().includes('reading=' + reading.id));
   assert.ok(page.url().includes('constitution=' + constitution.id));
   assert.equal(await page.locator('.casebook-title').innerText(), text(reading.title, locale));
   assert.equal(await page.locator('.casebook-detail .casebook-paragraph').count(), 5);
   const ratio = casebookProportions(reading);
   assert.equal(await page.locator('[data-drug]').count(), reading.prescription.length);
   for (const [i, item] of reading.prescription.entries()) {
    const row = page.locator('[data-drug]').nth(i);
    assert.equal(await row.locator('.prescription-name').innerText(), text(item.name, locale));
    assert.equal(await row.locator('.prescription-amount').innerText(), item.amount + (item.unit === 'g' ? 'g' : item.unit === 'slice' ? (locale === 'zh-CN' ? '片' : ' slices') : (locale === 'zh-CN' ? '枚' : ' fruits')));
    assert.equal(await row.locator('.prescription-parts').innerText(), ratio.parts[i] === null ? '—' : String(ratio.parts[i]));
   }
   assert.equal(await page.locator('.casebook-visit').count(), reading.followups.length);
   if (reading.separate) assert.ok((await page.locator('.casebook-separate').innerText()).includes(text(reading.separate[0].instruction, locale)));
   for (const herbId of reading.herbIds) {
    await click('[data-case-herb="' + herbId + '"]'); assert.ok(await page.locator('.casebook-herb-detail').isVisible());
    assert.ok((await page.locator('.distribution-regions').innerText()).length > 20); await click('.casebook-herb-detail .distribution-source'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^https:\/\//);
    await click('.casebook-herb-detail .casebook-source-action:not(.distribution-source)'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^https:\/\//);
    await click('[data-case-herb="' + herbId + '"]');
   }
   await click('.casebook-source-toggle'); assert.ok((await page.locator('.casebook-source-text').innerText()).includes(reading.source.url));
   await click('.casebook-copy-source'); assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes(reading.source.url));
   if (index === 0) {
    await page.evaluate(() => window.scrollTo(0, 0)); await screenshot('patient-' + locale + '-390');
    await page.evaluate(() => scrollBy(0, document.querySelector('.casebook-prescription').getBoundingClientRect().top - 60)); await screenshot('prescription-' + locale + '-390');
    await page.locator('.casebook-course').scrollIntoViewIfNeeded(); await screenshot('followup-' + locale + '-390');
   }
   if (index % 2) await click('.casebook-back'); else await page.goBack();
   await page.locator('.casebook-reading').first().waitFor(); assert.ok(!page.url().includes('reading='));
   assert.equal(await page.locator('.casebook-guide-toggle').getAttribute('aria-expanded'), 'true');
   }
   await page.goBack(); await page.locator('.casebook-constitution').first().waitFor();
  }
  await click('.browse-diseases'); assert.equal(await page.locator('.casebook-category').count(), 6);
  for (const topic of CASEBOOK_TOPICS) {
   await click('[data-topic="' + topic.id + '"]'); await page.locator('.casebook-reading').first().waitFor();
   assert.equal(await page.locator('.casebook-reading').count(), CASEBOOK_READINGS.filter(item => item.topic === topic.id).length);
   await page.goBack(); await page.locator('.casebook-category').first().waitFor();
  }
  await click('.casebook-all'); await page.locator('.casebook-reading').last().waitFor();
  await page.evaluate(() => window.scrollTo(0, 620)); await page.waitForTimeout(100);
  await page.locator('.casebook-reading').nth(3).scrollIntoViewIfNeeded();
  const listScroll = await page.evaluate(() => scrollY); assert.ok(listScroll > 300);
  await page.locator('.casebook-reading').nth(3).click(); await page.locator('.casebook-detail').waitFor();
  await page.goBack(); await page.locator('.casebook-search').waitFor();
  await page.waitForTimeout(150);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - listScroll) < 3, 'Restored list offset: ' + JSON.stringify({ expected: listScroll, actual: await page.evaluate(() => scrollY) }));
  await backToOverview(); await click('.browse-patterns');
  const input = page.locator('.casebook-search input');
  await input.fill('薄荷'); assert.equal(await page.locator('.casebook-constitution').count(), 8);
  await click('.casebook-submit'); await page.locator('[data-reading="insomnia-20180308"]').waitFor(); assert.equal(await page.locator('.casebook-reading').count(), 1);
  await click('.casebook-reading'); await page.locator('.casebook-prescription').waitFor(); await page.goBack(); await page.locator('.casebook-search input').waitFor();
  assert.equal(await input.inputValue(), '薄荷'); await backToOverview(); await input.fill('100%30 & 薄荷'); await input.press('Enter'); await page.locator('.casebook-empty').waitFor();
  assert.equal(await input.inputValue(), '100%30 & 薄荷'); await screenshot('empty-' + locale + '-390');
  await click('.casebook-reset'); await page.locator('.casebook-reading').last().waitFor(); assert.equal(await page.locator('.casebook-reading').count(), 8);
  await backToOverview(); await click('.casebook-clear'); await click('.casebook-back'); await page.locator('.casebook-entry').waitFor(); assert.equal(await saved(), before);
 }
 for (const locale of ['zh-CN', 'en-US']) for (const width of [320, 390, 1280]) {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(locale => localStorage.setItem('qihe_zhiyang_locale', JSON.stringify({ type: 'string', data: locale })), locale);
  await page.reload(); await page.locator('.casebook-entry').waitFor();
  const tag = await page.locator('.season-entry').boundingBox(), sign = await page.locator('.hall-sign').boundingBox(), cabinet = await page.locator('.hall-cabinet').boundingBox();
  const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  assert.equal(overlaps(tag, sign), false); assert.equal(overlaps(tag, cabinet), false);
  await openBook(); await screenshot('constitutions-' + locale + '-' + width); await click('.casebook-all'); await page.locator('.casebook-reading').first().waitFor(); await screenshot('list-' + locale + '-' + width);
  await click('[data-reading="insomnia-20130823"]'); await page.locator('.casebook-prescription').waitFor(); await screenshot('mixed-patient-' + locale + '-' + width);
  await page.locator('.prescription-row').nth(14).scrollIntoViewIfNeeded(); await screenshot('mixed-units-' + locale + '-' + width);
  await click('.casebook-back'); await page.locator('.casebook-reading').first().waitFor(); await backToOverview();
  await click('[data-constitution="yin-deficiency"]'); await page.locator('.casebook-reading').click(); await page.locator('.casebook-separate').scrollIntoViewIfNeeded(); await screenshot('separate-powder-' + locale + '-' + width);
  await click('.casebook-back'); await page.locator('.casebook-reading').waitFor(); await backToOverview(); await click('.casebook-back'); await page.locator('.casebook-entry').waitFor(); assert.equal(await saved(), before);
  await click('.season-entry'); await page.locator('.seasonal-title').waitFor(); assert.equal(await page.title(), locale === 'zh-CN' ? '四季食补' : 'Seasonal food');
  for (const season of SEASONAL_FOOD) {
   await click('[data-season="' + season.id + '"]'); assert.equal(await page.locator('.seasonal-heading').innerText(), text(season.title, locale));
   assert.equal(await page.locator('.seasonal-dish').count(), 2);
  }
  await screenshot('seasonal-winter-' + locale + '-' + width);
  await click('.seasonal-copy-source'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /https:\/\/www.cmro.gov.hk/);
  await click('.seasonal-back'); await page.locator('.casebook-entry').waitFor(); assert.equal(await saved(), before);
 }
 // A fresh deep-link has no native parent: the visible Back builds a valid parent.
 const direct = await context.newPage(); await direct.goto(new URL('#/pages/casebook/casebook?reading=fullness-20250307', base).href);
 await direct.locator('.casebook-detail').waitFor(); await direct.locator('.casebook-back').click(); await direct.locator('.casebook-reading').first().waitFor();
 assert.ok(direct.url().includes('topic=digestive')); await direct.locator('.casebook-back').click(); await direct.locator('.casebook-constitution').first().waitFor();
 await direct.goto(new URL('#/pages/casebook/casebook?constitution=yin-deficiency&reading=dryness-20160927', base).href);
 await direct.locator('.casebook-detail').waitFor(); await direct.locator('.casebook-back').click(); await direct.locator('.casebook-constitution-detail').waitFor(); assert.ok(direct.url().includes('constitution=yin-deficiency')); await direct.close();
 await click('.journey-entry'); assert.equal(await page.locator('.answer-feedback').count(), 1); assert.equal(await saved(), before);
 assert.deepEqual(errors, []); assert.deepEqual(failures, []); assert.deepEqual(warnings, []); assert.deepEqual(external, []);
 fs.writeFileSync(path.join(output, 'browser-checks.json'), JSON.stringify({ url: page.url(), readings: 8, topics: 6, constitutions: 8, portraitsLoaded: true, specialCaseNotInvented: true, seasons: 4, widths: [320, 390, 1280], locales: ['zh-CN', 'en-US'], realBrowserBack: true, sourceCopy: true, listPosition: true, guestOffline: true, unchangedGameSave: true, errors, failures, warnings, external, frameworkStatisticsBlocked: frameworkStatistics, browser: 'Browser plugin not available; existing Playwright and Chrome' }, null, 2));
});
