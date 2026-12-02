const test = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')

test('Expert browsing is read-only and history opens from the left', {
	skip: process.env.WELLNESS_BROWSER_QA !== '1', timeout: 60000
}, async () => {
	const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
	const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
	let accessToken = ''
	const managerRequests = []
	page.on('request', request => {
		if (/\/knowledge-bases.*\/(upload|sync)/.test(request.url())) managerRequests.push(request.url())
	})
	try {
		await page.goto('http://localhost:5173/#/pages/profile/profile')
		await page.getByText('创建新账号', { exact: true }).click()
		const password = randomBytes(18).toString('hex')
		await page.locator('.account-input input').nth(0).fill('browseqa_' + Date.now())
		await page.locator('.account-input input').nth(1).fill(password)
		await page.locator('.account-input input').nth(2).fill(password)
		const signedIn = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/auth/login')
		await page.getByText('注册并登录', { exact: true }).click()
		accessToken = (await (await signedIn).json()).accessToken
		assert.equal(await page.locator('.menu-row').filter({ hasText: '专家知识库' }).count(), 0)
		// The operator browsing route remains available, without consumer navigation.
		await page.goto('http://localhost:5173/#/pages/library/library')
		await page.locator('.library-title').filter({ hasText: '倪海厦中医知识库' }).waitFor()
		assert.equal(await page.getByText('创建', { exact: true }).count(), 0)
		for (const [name, library] of [['心灵疗愈专家', '心灵疗愈知识库'], ['前沿医学专家', '前沿医学知识库']]) {
			await page.locator('.expert-tab').filter({ hasText: name }).click()
			await page.locator('.library-title').filter({ hasText: library }).waitFor()
			assert.equal(await page.locator('.library-title').count(), 1)
		}
		await page.goto('http://localhost:5173/#/')
		await page.getByText('查看历史→', { exact: true }).click()
		await page.getByText('查看历史←', { exact: true }).waitFor()
		await page.locator('.history-close').click()
		await page.getByText('查看历史→', { exact: true }).waitFor()
		assert.deepEqual(managerRequests, [])
		const rejected = await page.request.post('http://localhost:18085/api/v1/knowledge-bases', { headers: { Authorization: `Bearer ${accessToken}` }, data: { name: 'Should be denied' } })
		assert.equal(rejected.status(), 403)
	} finally {
		if (accessToken) await page.request.post('http://localhost:18085/api/v1/auth/logout', { headers: { Authorization: `Bearer ${accessToken}` } })
		await browser.close()
	}
})
