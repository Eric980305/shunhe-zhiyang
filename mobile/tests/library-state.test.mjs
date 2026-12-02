import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { groupDocuments, visibleDocumentRows } from '../common/documents.js'

async function libraryPage(request, download, nativeFileApi) {
	const source = await readFile(new URL('../pages/library/library.vue', import.meta.url), 'utf8')
	const script = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+$/gm, '').replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/g, '')
	const grouping = await readFile(new URL('../common/documents.js', import.meta.url), 'utf8')
	const stubs = `${grouping.replaceAll('export function', 'function')}\nconst AppMeta = {}; const tr = value => value; const syncPlatformLanguage = () => {};
const restoreSession = async () => {}; const accountState = { user: { id: 'synthetic-account' } };
const localeState = { current: 'zh-CN' }; const EXPERT_IDS = ['integrative', 'healing', 'frontier']; const expertName = value => value; const libraryName = value => value.name;
let request, downloadDocument, nativeFileApi; const uni = { saveFile: options => nativeFileApi.saveFile(options), openDocument: options => nativeFileApi.openDocument(options) };
export function configure(value, download, files) { request = value; downloadDocument = download; nativeFileApi = files; }\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs + script).toString('base64')}`)
	module.configure(request, download, nativeFileApi)
	const definition = module.default
	const page = definition.data()
	page._watch = definition.watch
	for (const [name, method] of Object.entries(definition.methods)) page[name] = method.bind(page)
	for (const [name, getter] of Object.entries(definition.computed)) Object.defineProperty(page, name, { get: () => getter.call(page) })
	return page
}

test('Directory groups preserve complete paths and repeated filenames', () => {
	const files = [
		{ name: 'nihaixiaFile/classics/note.docx' },
		{ name: 'nihaixiaFile/lectures/note.docx' },
		{ name: 'nihaixiaFile/classics/commentary/part.pdf' },
		{ name: 'nihaixiaFile/introduction.txt' }
	]
	const groups = groupDocuments(files)
	assert.equal(groups.length, 3)
	assert.equal(groups.find(group => group.path === 'nihaixiaFile/classics').label, 'classics')
	assert.equal(groups.find(group => group.path === 'nihaixiaFile/classics').children[0].label, 'commentary')
	assert.equal(groups.at(-1).label, '')
	assert.equal(groups.reduce((total, group) => total + group.count, 0), files.length)
	assert.equal(visibleDocumentRows(groups, () => false).filter(row => row.type === 'file').length, 0)
	const allRows = visibleDocumentRows(groups, () => true)
	assert.deepEqual(new Set(allRows.filter(row => row.type === 'file').map(row => row.file)), new Set(files))
	const openClassics = visibleDocumentRows(groups, path => path === 'nihaixiaFile/classics')
	assert.equal(openClassics.filter(row => row.type === 'file').length, 1)
	assert.equal(openClassics[1].label, 'commentary')
	assert.equal(groupDocuments([]).length, 0)
	assert.deepEqual(groupDocuments([{ name: 'root.txt' }, { name: 'folder/note.txt' }]).map(group => group.label), ['folder', ''])
})

test('Libraries and folders start collapsed and expand independently', async () => {
	const page = await libraryPage(async () => {})
	assert.deepEqual(page.expandedLibraries, [])
	assert.deepEqual(page.expandedFolders, [])
	page.toggleLibrary('first')
	page.toggleFolder('first', 'common/folder')
	assert.equal(page.folderExpanded('first', 'common/folder'), true)
	assert.equal(page.folderExpanded('second', 'common/folder'), false)
	page.toggleLibrary('first')
	assert.deepEqual(page.expandedLibraries, [])
	page.toggleLibrary('first')
	assert.equal(page.folderExpanded('first', 'common/folder'), true)
	page.closePreview()
	assert.equal(page.folderExpanded('first', 'common/folder'), true)
	page.toggleFolder('first', 'common/folder')
	assert.equal(page.folderExpanded('first', 'common/folder'), false)
})

test('Refresh and account changes clear document disclosure state', async () => {
	const page = await libraryPage(async () => ({ knowledgeBases: [] }))
	page.toggleLibrary('nihaixia'); page.toggleFolder('nihaixia', 'lectures')
	await page.load()
	assert.deepEqual(page.expandedLibraries, [])
	assert.deepEqual(page.expandedFolders, [])
	page.toggleLibrary('nihaixia'); page.toggleFolder('nihaixia', 'lectures')
	page._watch['user.id'].call(page)
	assert.deepEqual(page.expandedLibraries, [])
	assert.deepEqual(page.expandedFolders, [])
})

test('A delayed refresh cannot replace a newer expert’s bound libraries', async () => {
	const tcm = { id: 'nihaixia', name: 'TCM', expertIds: ['integrative'] }
	const healing = { id: 'healing', name: 'Healing', expertIds: ['healing'] }
	let releaseOld
	const oldBootstrap = new Promise(resolve => { releaseOld = resolve })
	let bootstrapCalls = 0
	const calls = []
	const page = await libraryPage(async path => {
		calls.push(path)
		if (path.startsWith('/bootstrap')) {
			if (++bootstrapCalls === 1) return oldBootstrap
			return { knowledgeBases: [tcm, healing] }
		}
		return { documents: [{ name: 'healing.txt', format: 'txt', sizeBytes: 12 }] }
	})
	const older = page.load()
	await Promise.resolve()
	page.expertId = 'healing'
	await page.load()
	releaseOld({ knowledgeBases: [tcm] })
	await older
	assert.deepEqual(page.libraries.map(item => item.id), ['healing'])
	assert.equal(page.documents.healing[0].name, 'healing.txt')
	assert.equal(calls.some(path => path.endsWith('/sync/status')), false)
})

test('Closing a document preview discards a late response', async () => {
	let complete
	const page = await libraryPage(() => new Promise(resolve => { complete = resolve }))
	const pending = page.viewDocument({ id: 'nihaixia' }, { name: 'note.md' })
	page.closePreview()
	complete({ document: { text: 'Late old document', truncated: false } })
	await pending
	assert.equal(page.preview, null)
	assert.equal(page.previewText, '')
})

test('A late download cannot show feedback or open a file after the page changes', async () => {
	let complete
	const page = await libraryPage(async () => {}, () => new Promise(resolve => { complete = resolve }))
	const pending = page.download({ id: 'nihaixia' }, { name: 'note.txt' })
	page.loadGeneration++
	complete('/synthetic-file')
	await pending
	assert.equal(page.notice, '')
	assert.equal(page.error, '')
	assert.equal(page.downloading, '')
})

test('Native saving cannot open a document after the page changes', async () => {
	let completeSave
	let opened = 0
	const page = await libraryPage(async () => {}, async () => '/temporary-file', {
		saveFile(options) { completeSave = options.success },
		openDocument() { opened++ }
	})
	const pending = page.download({ id: 'nihaixia' }, { name: 'note.pdf', format: 'pdf' })
	await Promise.resolve()
	page.loadGeneration++
	completeSave({ savedFilePath: '/saved-file' })
	await pending
	assert.equal(opened, 0)
	assert.equal(page.notice, '')
})
