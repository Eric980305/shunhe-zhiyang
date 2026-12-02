const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')

const assets = path.join(__dirname, '../web')
const origin = 'https://console-navigation.test'
const people = ['alice', 'bob'].map(id => ({ id, username:id, nickname:id === 'alice' ? 'Alice' : 'Bob',
  phoneNumber:'', contactPhone:'', note:'', saveConsultations:true, hasAvatar:false,
  birthInput:null, disabled:false, profileVersion:'a'.repeat(64), unreadCount:0 }))

async function mockSite(page) {
  const requests = []
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const name = url.pathname.replace('/api/v1', '')
    requests.push(name + url.search)
    const json = value => route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify(value) }).catch(() => {})
    if (name === '/admin/console' || name === '/admin/console/') return route.fulfill({ contentType:'text/html', body:await fs.readFile(path.join(assets,'console.html')) })
    if (name.startsWith('/admin/console/')) {
      const file = name.split('/').at(-1)
      if (!['app.js','updates.js','style.css'].includes(file)) return route.abort()
      return route.fulfill({ contentType:file.endsWith('.css') ? 'text/css' : 'text/javascript', body:await fs.readFile(path.join(assets,file)) })
    }
    if (name === '/admin/me') return json({ user:{...people[0],id:'owner'} })
    if (name === '/admin/users') {
      const query = url.searchParams.get('query').toLowerCase()
      return json({ users:people.filter(person => person.username.includes(query)), nextOffset:null })
    }
    if (name === '/admin/support/changes') {
      if (url.searchParams.get('wait') !== '0') await new Promise(resolve => setTimeout(resolve,100))
      return json({ cursor:0,changed:false })
    }
    const person = people.find(person => name === `/admin/users/${person.id}`)
    if (person) return json(person)
    if (name.endsWith('/health-profile')) return json({ saveConsultations:true,birthProfile:null,
      healthMemory:{notes:'Synthetic saved profile'},profileUpdate:null })
    if (name.endsWith('/support/messages')) return json({messages:[],hasOlder:false,hasNewer:false,latestSequence:0,receiptUpdates:[],receiptCursor:0})
    return route.fulfill({ status:404,contentType:'application/json',body:'{"detail":"Unexpected synthetic request"}' })
  })
  return requests
}

for (const engine of ['chromium','webkit']) {
  test(`${engine}: desktop panel and mobile detail/back use different layouts`,
    { skip:process.env.WELLNESS_ADMIN_BROWSER_QA !== '1',timeout:60000 },async()=>{
      const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
      const options = {headless:true}
      if (engine === 'chromium') options.executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      const browser = await playwright[engine].launch(options)
      try {
        const desktop = await browser.newPage({viewport:{width:1440,height:1000}})
        await mockSite(desktop)
        await desktop.goto(origin+'/api/v1/admin/console')
        await desktop.locator('#nav-users').click()
        await desktop.getByRole('button',{name:'查看 Alice 的资料'}).click()
        await desktop.locator('#detail-content').waitFor({state:'visible'})
        assert.equal(await desktop.locator('#manage-list-toggle').count(),0)
        assert.equal(await desktop.locator('#manage-list-panel').isVisible(),true)
        assert.equal(await desktop.locator('#detail-back').isVisible(),false)
        const list = await desktop.locator('#manage-list-panel').boundingBox()
        const details = await desktop.locator('#user-workspace').boundingBox()
        assert.ok(details.x >= list.x+list.width, 'Desktop details must stay on the right')

        const mobile = await browser.newPage({viewport:{width:390,height:844}})
        const requests = await mockSite(mobile)
        await mobile.goto(origin+'/api/v1/admin/console')
        await mobile.locator('#nav-users').click()
        assert.equal(await mobile.locator('#user-workspace').isVisible(),false)
        const searched = mobile.waitForResponse(response => response.url().includes('query=Alice'))
        await mobile.locator('#manage-search').fill('Alice')
        await searched
        await mobile.getByRole('button',{name:'查看 Alice 的资料'}).click()
        await mobile.locator('#detail-content').waitFor({state:'visible'})
        assert.equal(await mobile.locator('#manage-list-panel').isVisible(),false)
        assert.equal(await mobile.locator('.topbar').isVisible(),false)
        assert.equal(await mobile.locator('.module-nav').isVisible(),false)
        assert.equal(await mobile.locator('#detail-back').isVisible(),true)
        assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
        await mobile.locator('#note').fill('Unsaved mobile edit')
        const loads = () => requests.filter(url => url.startsWith('/admin/users?')).length
        const before = loads()
        await mobile.locator('#detail-back').click()
        await mobile.locator('#manage-list-panel').waitFor({state:'visible'})
        assert.equal(await mobile.locator('#manage-search').inputValue(),'Alice')
        assert.equal(loads(),before)
        await mobile.getByRole('button',{name:'查看 Alice 的资料'}).click()
        assert.equal(await mobile.locator('#note').inputValue(),'Unsaved mobile edit')
        await mobile.goBack()
        await mobile.locator('#manage-list-panel').waitFor({state:'visible'})
        await mobile.goForward()
        await mobile.locator('#detail-back').waitFor({state:'visible'})
        assert.equal(await mobile.locator('#note').inputValue(),'Unsaved mobile edit')
        await mobile.setViewportSize({width:1280,height:900})
        await mobile.locator('#manage-list-panel').waitFor({state:'visible'})
        assert.equal(await mobile.locator('#user-workspace').isVisible(),true)
        assert.equal(await mobile.locator('#detail-back').isVisible(),false)
        assert.equal(await mobile.locator('#note').inputValue(),'Unsaved mobile edit')
      } finally {
        await browser.close()
      }
    })
}
