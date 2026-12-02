// A visible image can still be undersampled on a dense phone screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('The actual hall portrait supplies native pixels for a DPR-3 phone', { skip: process.env.WELLNESS_AVATAR_CLARITY_QA !== '1', timeout: 30000 }, async t => {
 const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4196/');
 assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
 const output = process.env.WELLNESS_QA_OUTPUT || path.join(require('node:os').tmpdir(), 'wellness-avatar-clarity');
 fs.mkdirSync(output, { recursive: true });
 const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const browser = await chromium.launch({ channel: 'chrome', headless: true }); t.after(() => browser.close());
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
 const page = await context.newPage();
 await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.fulfill({ status: 204, body: '' }));
 await page.goto(base.href + '#/pages/clinic/clinic');
 await page.waitForFunction(() => { const img = document.querySelector('.avatar-sheet img'); return img?.complete && img.naturalWidth > 0; });
 const density = await page.locator('.avatar').evaluate(node => {
  const image = node.querySelector('img');
  return { logicalWidth: node.clientWidth, logicalHeight: node.clientHeight, dpr: devicePixelRatio, cellWidth: image.naturalWidth / 5, cellHeight: image.naturalHeight / 9, atlasWidth: image.naturalWidth, atlasHeight: image.naturalHeight };
 });
 await page.screenshot({ path: path.join(output, 'phone-dpr3.png') });
 await page.locator('.player-strip').screenshot({ path: path.join(output, 'strip-dpr3.png') });
 fs.writeFileSync(path.join(output, 'density.json'), JSON.stringify(density, null, 2));
 assert.ok(density.cellWidth >= density.logicalWidth * density.dpr && density.cellHeight >= density.logicalHeight * density.dpr,
  `Undersampled portrait: ${density.cellWidth}×${density.cellHeight} source pixels; phone requires ${density.logicalWidth * density.dpr}×${density.logicalHeight * density.dpr}`);
});
