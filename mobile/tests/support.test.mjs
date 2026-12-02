import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const updates = await readFile(new URL('../common/support-updates.js', import.meta.url), 'utf8')
const updatesURL = `data:text/javascript;base64,${Buffer.from(updates).toString('base64')}`
const source = (await readFile(new URL('../common/support-conversation.js', import.meta.url), 'utf8')).replace("'./support-updates.js'", JSON.stringify(updatesURL))
const { supportViewState, createSupportConversation } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const message = (sequence, text = `message ${sequence}`, sender = 'support') => ({id:`id-${sequence}`,sequence,text,sender,createdAt:1})
const page = (items = [], extra = {}) => ({messages:items,hasOlder:false,hasNewer:false,latestSequence:items.at(-1)?.sequence || 0,...extra})
function fixture(handler = () => page(), controls = {}) {
	let owner = 'session-a', counter = 0
	const state = supportViewState(), calls = [], timers = new Map()
	const request = async (path, options = {}) => { calls.push({path,...options}); if (path.startsWith('/support/changes')) return {cursor:0,changed:true}; return handler(path,options) }
	const model = createSupportConversation({state,request,owner:() => owner,newId:() => `uuid-${++counter}`,schedule:callback => { const id = ++counter; timers.set(id,callback); return id },cancel:id => timers.delete(id),...controls})
	return {state,calls,timers,model,setOwner:value => {owner=value}}
}

test('Failed sends retain an idempotency ID; edited drafts receive a new one', async () => {
	let fail = true
	const f = fixture((path, options) => {
		if (options.method === 'POST' && path.endsWith('/messages')) { if (fail) throw Error('network'); return {...message(3),...options.data} }
		return page()
	})
	await f.model.show(); f.state.draft = 'first'; await f.model.send(); await f.model.send()
	const sent = () => f.calls.filter(call => call.path.endsWith('/messages') && call.method === 'POST')
	assert.equal(sent().length,2); assert.equal(sent()[0].data.clientMessageId,sent()[1].data.clientMessageId)
	assert.equal(f.state.draft,'first')
	f.state.draft = 'edited'; fail = false; await f.model.send()
	assert.notEqual(sent()[2].data.clientMessageId,sent()[0].data.clientMessageId)
	assert.equal(f.state.draft,''); assert.equal(f.state.messages.length,1)
	f.model.reset()
})

test('A sent response does not skip incoming messages that precede it', async () => {
	const f = fixture((path, options) => options.method === 'POST' && path.endsWith('/messages') ? message(4,'outgoing','user') : path.endsWith('?after=1') ? page([message(2),message(4,'outgoing','user')]) : page([message(1)]))
	await f.model.show(); f.state.draft = 'outgoing'; await f.model.send(); await f.model.load()
	assert.deepEqual(f.state.messages.map(item => item.sequence),[1,2,4])
	assert.ok(f.calls.some(call => call.path.endsWith('?after=1')))
	const markers = f.calls.filter(call => call.path === '/support/read').map(call => call.data.sequence)
	assert.deepEqual(markers,[1,4]); f.model.reset()
})

test('Hidden views reject late reads and stop polling', async () => {
	let resolve
	const f = fixture(() => new Promise(done => {resolve=done}))
	const loading = f.model.show(); for(let i=0;i<8 && !resolve;i++)await Promise.resolve(); f.model.hide(); resolve(page([message(1)])); await loading
	assert.deepEqual(f.state.messages,[]); assert.equal(f.timers.size,0)
	assert.ok(!f.calls.some(call => call.path === '/support/read'))
})

test('Session changes clear drafts, pending messages and history, including the same account relogging', async () => {
	let resolve
	const f = fixture((path,options) => options.method === 'POST' && path.endsWith('/messages') ? new Promise(done => {resolve=done}) : page([message(1)]))
	await f.model.show(); f.state.draft = 'private'; const sending = f.model.send()
	f.setOwner('new-session-same-account'); f.model.reset(); await f.model.show()
	resolve(message(3,'private','user')); await sending
	assert.equal(f.state.draft,''); assert.deepEqual(f.state.messages.map(item => item.sequence),[1])
	assert.equal(f.state.sending,false); f.model.reset()
})

test('A hidden acknowledged send can safely finish for the same session', async () => {
	let resolve
	const f = fixture((path,options) => options.method === 'POST' && path.endsWith('/messages') ? new Promise(done => {resolve=done}) : page())
	await f.model.show(); f.state.draft = 'hello'; const sending = f.model.send(); f.model.hide()
	resolve(message(1,'hello','user')); await sending
	assert.equal(f.state.draft,''); assert.equal(f.state.messages.length,1); assert.equal(f.timers.size,0)
})

test('Polling has one timer, no overlapping loads, and no authenticated guest requests', async () => {
	const f = fixture(); await f.model.show(); assert.equal(f.timers.size,1)
	await f.model.show(); assert.equal(f.timers.size,1)
	f.model.hide(); assert.equal(f.timers.size,0)
	f.setOwner(''); const count = f.calls.length; await f.model.show()
	assert.equal(f.calls.length,count); assert.equal(f.timers.size,0)
	f.model.reset()
})

test('Read markers use the returned batch rather than a later unseen server maximum', async () => {
	const f = fixture(() => page([message(1),message(2)],{latestSequence:50,hasNewer:true}))
	await f.model.show()
	assert.deepEqual(f.calls.filter(call => call.path === '/support/read').map(call => call.data.sequence),[2])
	f.model.reset()
})

test('Reading older messages prevents read markers and an empty poll never requests a scroll', async () => {
	let atEnd = false
	const changes = []
	const f = fixture(path => path.includes('?after=') ? page([]) : page([message(1)]), {canRead:() => atEnd,changed:event => changes.push(event)})
	await f.model.show(); assert.equal(f.calls.filter(call => call.path === '/support/read').length,0)
	const count = changes.length; await f.model.load(); assert.equal(changes.length,count)
	atEnd = true; await f.model.load()
	assert.equal(f.calls.filter(call => call.path === '/support/read').at(-1).data.sequence,1)
	f.model.reset()
})

test('Older pages preserve the incremental cursor and deduplicate retried responses', async () => {
	const f = fixture(path => path.includes('before=') ? page([message(1),message(3)],{hasOlder:false}) : page([message(3),message(4)],{hasOlder:true}))
	await f.model.show(); await f.model.load(true); await f.model.load()
	assert.ok(f.calls.some(call => call.path === '/support/messages?after=4'))
	assert.deepEqual(f.state.messages.map(item => item.sequence),[1,3,4]); assert.equal(f.state.hasOlder,false)
	f.model.reset()
})

test('Double taps cannot start simultaneous sends', async () => {
	let resolve
	const f = fixture((path,options) => options.method === 'POST' && path.endsWith('/messages') ? new Promise(done => {resolve=done}) : page())
	await f.model.show(); f.state.draft = 'hello'; const first = f.model.send(); await f.model.send()
	assert.equal(f.calls.filter(call => call.method === 'POST' && call.path.endsWith('/messages')).length,1)
	resolve(message(1)); await first; f.model.reset()
})

test('A notification during a history read waits and then fetches the missing new message',async()=>{
	let release
	const f=fixture(path=>path.includes('before=') ? new Promise(resolve=>{release=resolve}) : path.endsWith('after=1') ? page([message(2)]) : page([message(1)]))
	await f.model.show()
	const older=f.model.load(true)
	const [key,timer]=f.timers.entries().next().value;f.timers.delete(key)
	const notification=timer()
	for(let i=0;i<5;i++)await Promise.resolve()
	assert.ok(!f.calls.some(call=>call.path.endsWith('after=1')))
	release(page([]));await older;await notification
	assert.deepEqual(f.state.messages.map(item=>item.sequence),[1,2])
	assert.equal(f.state.error,'');f.model.reset()
})

test('One notification drains all missed pages before acknowledging its event cursor',async()=>{
	const f=fixture(path=>path.endsWith('after=1') ? page(Array.from({length:50},(_,i)=>message(i+2)),{hasNewer:true}) : path.endsWith('after=51') ? page([message(52)]) : page([message(1)]))
	await f.model.show();const [key,timer]=f.timers.entries().next().value;f.timers.delete(key);await timer()
	assert.equal(f.state.messages.length,52)
	assert.equal(f.calls.filter(call=>call.path==='/support/read').at(-1).data.sequence,52)
	assert.equal(f.state.error,'');f.model.reset()
})

async function phoneModule(platform) {
	const calls = [], source = (await readFile(new URL('../common/support.js',import.meta.url),'utf8')).replace(/^import[^\n]+\n/,'')
	globalThis.__supportTest = {calls,platform}
	const stubs = `const {calls,platform} = globalThis.__supportTest; class ApiError extends Error {};
const request = async () => ({}); const uni = {makePhoneCall: options => {calls.push(options.phoneNumber); options.success()}};
const plus = platform ? {os:{name:platform},android:{importClass(name){if(name.endsWith('Uri'))return {parse:value=>value};return class Intent{static ACTION_DIAL='android.intent.action.DIAL';constructor(action,uri){this.action=action;this.uri=uri}}},runtimeMainActivity:()=>({startActivity:intent=>calls.push(intent)})},runtime:{openURL:url=>calls.push(url)}} : undefined;\n`
	const module = await import(`data:text/javascript;base64,${Buffer.from(stubs+source+`\n//${Math.random()}`).toString('base64')}`)
	delete globalThis.__supportTest
	return {module,calls}
}
test('Support dialing validates numbers and Android requests ACTION_DIAL with no call permission', async () => {
	const {module,calls} = await phoneModule('Android')
	assert.equal(module.validSupportPhone('tel:12345'),'')
	await assert.rejects(module.callSupport('12345;bad'))
	await module.callSupport('+8613800000000')
	assert.equal(calls[0].action,'android.intent.action.DIAL'); assert.equal(calls[0].uri,'tel:+8613800000000')
})
test('WeChat uses native makePhoneCall and iOS opens a validated tel URL', async () => {
	const web = await phoneModule(); await web.module.callSupport('12345'); assert.deepEqual(web.calls,['12345'])
	const ios = await phoneModule('iOS'); await ios.module.callSupport('12345'); assert.deepEqual(ios.calls,['tel:12345'])
})
