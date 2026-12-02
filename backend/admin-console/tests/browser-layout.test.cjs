const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs/promises')
const path = require('node:path')

const enabled = process.env.WELLNESS_ADMIN_BROWSER_QA === '1'
const assets = process.env.WELLNESS_ADMIN_LAYOUT_ASSETS || path.join(__dirname, '../web')
const engines = (process.env.WELLNESS_ADMIN_ENGINES || 'chromium,webkit').split(',')
const viewports = [[2048, 1265], [1440, 1000], [1024, 768], [800, 650], [1280, 600], [390, 844]]

async function populate(page, { width, theme, collapsed, count = 120, older = true }) {
  await page.evaluate(({ width, theme, collapsed, count, older }) => {
    const get = id => document.getElementById(id)
    document.documentElement.dataset.theme = theme
    get('login-view').hidden = true
    get('workspace').hidden = false
    get('empty-selection').hidden = true
    get('chat-workspace').hidden = false
    get('chat-name').textContent = 'Browser layout test'
    get('chat-meta').textContent = 'Synthetic conversation'
    get('connection-state').textContent = 'Connected'
    get('support-layout').dataset.collapsed = String(collapsed)
    get('user-sidebar').hidden = collapsed
    get('list-scrim').hidden = true
    get('messages-more').hidden = !older
    for (let index = 0; index < 12; index++) {
      const button = document.createElement('button')
      button.className = 'user-row'
      button.textContent = `Synthetic user ${index}`
      get('users').append(button)
    }
    for (let index = 0; index < count; index++) {
      const message = document.createElement('div')
      message.className = 'message' + (index % 2 ? ' support' : '')
      const meta = document.createElement('div')
      meta.className = 'message-meta'
      meta.textContent = 'Synthetic timestamp'
      const bubble = document.createElement('div')
      bubble.className = 'bubble'
      bubble.textContent = index % 3 ? '仅用于浏览器布局验证。' : 'A long message '.repeat(25)
      message.append(meta, bubble)
      get('messages').append(message)
    }
    if (width <= 700) get('user-sidebar').hidden = true
  }, { width, theme, collapsed, count, older })
}

async function measure(page) {
  return page.evaluate(() => {
    const box = id => {
      const element = document.getElementById(id)
      const r = element.getBoundingClientRect()
      const css = getComputedStyle(element)
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height,
        width: r.width, clientHeight: element.clientHeight, scrollHeight: element.scrollHeight,
        paddingTop: parseFloat(css.paddingTop), paddingBottom: parseFloat(css.paddingBottom),
        borderTop: parseFloat(css.borderTopWidth), fontSize: parseFloat(css.fontSize),
        marginTop: parseFloat(css.marginTop), outlineWidth: parseFloat(css.outlineWidth) }
    }
    const footer = document.querySelector('.composer-bottom').getBoundingClientRect()
    return { panel: box('chat-workspace'), messages: box('messages'), composer: box('message-form'),
      textarea: box('message-text'), send: box('message-send'),
      footer: { top: footer.top, bottom: footer.bottom, height: footer.height },
      documentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth }
  })
}

function checkBounds(box, { empty = false } = {}) {
  assert.ok(box.composer.height < 245, `Composer too tall: ${box.composer.height}`)
  assert.ok(box.messages.height >= 90, `Message viewport compressed: ${box.messages.height}`)
  assert.ok(box.messages.bottom <= box.composer.top + 1, 'Messages overlap the composer')
  assert.ok(box.send.bottom <= box.composer.bottom - box.composer.paddingBottom + 1, 'Send button clipped')
  assert.ok(box.send.left >= box.composer.left && box.send.right <= box.composer.right, 'Send button overflows')
  assert.ok(box.composer.bottom <= box.panel.bottom + 1, 'Composer extends outside chat panel')
  assert.ok(box.footer.top - box.textarea.bottom >= 9 && box.footer.top - box.textarea.bottom <= 12,
    `Unexpected empty gap after textarea: ${box.footer.top - box.textarea.bottom}`)
  assert.ok(Math.abs(box.composer.height - box.textarea.height - box.footer.height -
    box.composer.paddingTop - box.composer.paddingBottom - box.composer.borderTop - 10) <= 2,
  'Composer contains extra blank space')
  assert.ok(box.documentWidth <= box.viewportWidth + 1, 'Page overflows horizontally')
  assert.ok(box.textarea.height >= 72 && box.textarea.height <= 141, 'Textarea height is unbounded')
  if (!empty) assert.ok(box.messages.scrollHeight > box.messages.clientHeight, 'Long history should scroll')
}

for (const engine of engines) {
  test(`${engine}: chat layout keeps the composer compact and history usable`, { skip: !enabled, timeout: 60000 }, async () => {
    const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
    const options = { headless: true }
    if (engine === 'chromium') options.executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    const browser = await playwright[engine].launch(options)
    const results = []
    try {
      const html = (await fs.readFile(path.join(assets, 'console.html'), 'utf8'))
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
        .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, '')
      const css = await fs.readFile(path.join(assets, 'style.css'), 'utf8')
      for (const [width, height] of viewports) {
        for (const theme of ['dark', 'light']) {
          for (const collapsed of width <= 700 ? [true] : [false, true]) {
            const page = await browser.newPage({ viewport: { width, height } })
            await page.route('**/*', route => route.abort())
            await page.setContent(html)
            await page.addStyleTag({ content: css })
            await populate(page, { width, theme, collapsed })
            const initial = await measure(page)
            checkBounds(initial)
            await page.locator('#message-text').fill('Safari 与 Chrome 输入测试\nSecond line')
            await page.keyboard.press('ArrowLeft')
            assert.match(await page.locator('#message-text').inputValue(), /Second line/)
            const focused = await measure(page)
            checkBounds(focused)
            assert.ok(focused.textarea.outlineWidth >= 2, 'Keyboard focus indication missing')
            if (width <= 700) assert.ok(focused.textarea.fontSize >= 16, 'Mobile textarea can trigger focus zoom')
            await page.locator('#message-send').click({ trial: true })
            const scroll = await page.locator('#messages').evaluate(element => {
              element.scrollTop = element.scrollHeight
              return element.scrollTop
            })
            assert.ok(scroll > 0, 'History cannot scroll')
            await page.locator('#message-text').evaluate(element => { element.style.height = '140px' })
            const resized = await measure(page)
            checkBounds(resized)
            if (process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT && width === 2048 && theme === 'dark' && !collapsed) {
              await fs.mkdir(process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT, { recursive: true })
              await page.screenshot({ path: path.join(process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT, `${engine}-synthetic.png`), fullPage: true })
            }
            results.push({ width, height, theme, collapsed, initial, focused, resized })
            await page.close()
          }
        }
      }
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
      await page.route('**/*', route => route.abort())
      await page.setContent(html)
      await page.addStyleTag({ content: css })
      await populate(page, { width: 1280, theme: 'dark', collapsed: true, count: 0, older: false })
      checkBounds(await measure(page), { empty: true })
      if (process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT) {
        await fs.mkdir(process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT, { recursive: true })
        await fs.writeFile(path.join(process.env.WELLNESS_ADMIN_LAYOUT_OUTPUT, `${engine}-layout.json`),
          JSON.stringify({ engine, version: browser.version(), scenarios: results.length + 1, results }, null, 2))
      }
    } finally {
      await browser.close()
    }
  })
}
