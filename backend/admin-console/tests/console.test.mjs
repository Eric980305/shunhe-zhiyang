import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { createSupportUpdates } from '../web/updates.js'

const source = (await readFile(new URL('../web/app.js',import.meta.url),'utf8')).replace(/^import[^\n]+\n/,'')
const html = await readFile(new URL('../web/console.html',import.meta.url),'utf8')

// Viewport and history tests exercise the actual application event handlers.
const profile = id => ({id,username:id,nickname:id,phoneNumber:'',contactPhone:'',note:'',saveConsultations:true,hasAvatar:false,birthInput:null,disabled:false,profileVersion:'a'.repeat(64)})
const message = (sequence,text='message',sender='user') => ({sequence,id:`id-${sequence}`,text,sender,createdAt:1})
const page = messages => ({messages,hasOlder:false,hasNewer:false,latestSequence:messages.at(-1)?.sequence || 0})
class Node {
	constructor() { this.value='';this.textContent='';this.children=[];this.events={};this.hidden=false;this.disabled=false;this.open=false;this.scrollTop=0;this.scrollLeft=0;this.scrollHeight=500;this.clientHeight=450;this.attributes={} }
	addEventListener(name, callback) { this.events[name]=callback }
	append(...children) { this.children.push(...children) }
	replaceChildren(...children) { this.children=[...children] }
	setAttribute(name,value) { this.attributes[name]=value }
	removeAttribute(name) { delete this.attributes[name] }
	reset() { this.value='' }
	focus() { this.focused=true }
	showModal() { this.open=true }
	close() { this.open=false }
}
function fixture(handler, {session={valid:false}, authHandler, width=1200, confirm=()=>true}={}) {
	const nodes=new Map([...html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)].map(match=>{const node=new Node();node.hidden=/\shidden(?:\s|>)/.test(match[0]);return [match[1],node]}))
	const calls=[];let uuid=0, poller
	const windowEvents={}
	const stack=[{state:null,url:'/api/v1/admin/console'}];let position=0
	const location={pathname:'/api/v1/admin/console',search:'',hash:''}
	const applyLocation=()=>{location.hash=stack[position].url.includes('#') ? '#'+stack[position].url.split('#')[1] : ''}
	const history={
		get state(){return stack[position].state},get length(){return stack.length},
		pushState(state,title,url){stack.splice(position+1);stack.push({state,url});position++;applyLocation()},
		replaceState(state,title,url){stack[position]={state,url};applyLocation()},
		back(){if(position>0){position--;applyLocation();windowEvents.popstate?.({state:history.state})}},
		forward(){if(position<stack.length-1){position++;applyLocation();windowEvents.popstate?.({state:history.state})}}
	}
	const window={innerWidth:width,scrollX:0,scrollY:0,history,location,requestAnimationFrame(callback){callback();return 1},scrollTo(x,y){window.scrollX=x;window.scrollY=y},addEventListener(name,callback){windowEvents[name]=callback}}
	const context=vm.createContext({createSupportUpdates,document:{addEventListener(name,callback){windowEvents[name]=callback},documentElement:new Node(),hidden:false,getElementById(id){assert.ok(nodes.has(id),`Missing HTML control ${id}`);return nodes.get(id)},createElement:()=>new Node()},window,URL:{createObjectURL:()=> 'blob:synthetic',revokeObjectURL(){}},AbortController,setTimeout:(callback,delay)=>{if(delay===0)poller=callback;return 1},clearTimeout(){},setInterval(callback){poller=callback;return 1},confirm,crypto:{randomUUID:()=>`uuid-${++uuid}`},fetch:async(url,options)=>{
		const path=url.slice('/api/v1'.length),body=options.body ? JSON.parse(options.body):undefined
		calls.push({path,body,headers:options.headers,method:options.method,credentials:options.credentials})
		let result = authHandler ? await authHandler(path,body,options) : undefined
		if(result !== undefined) {}
		else if(path==='/auth/login') result={accessToken:'synthetic-token'}
		else if(path==='/admin/me') result=session.valid ? {user:profile('owner')} : {httpStatus:401,detail:'Sign in'}
		else if(path==='/admin/session' && options.method==='POST') { session.valid=true;result={user:profile('owner'),expiresIn:604800} }
		else if(path==='/admin/session' && options.method==='DELETE') { session.valid=false;result={httpStatus:204} }
		else if(path.startsWith('/admin/support/changes')) result={cursor:0,changed:true}
		else if(path.startsWith('/admin/users?')) result={users:[profile('alice'),profile('bob')],nextOffset:null}
		else if(path==='/auth/logout') result={}
		else result=await handler(path,body,options)
		const status=result?.httpStatus || 200
		return {ok:status<400,status,json:async()=>{assert.notEqual(status,204);return result},blob:async()=>result}
	}})
	vm.runInContext(source,context)
	const trigger=async(id,event='click')=>nodes.get(id).events[event]?.({preventDefault(){}})
	const login=async()=>{await vm.runInContext('sessionReady',context);nodes.get('username').value='owner';nodes.get('password').value='synthetic-password';await trigger('login-form','submit')}
	return {context,nodes,calls,trigger,login,session,windowEvents,window,history,poll:()=>poller ? poller() : vm.runInContext("updates.refresh()",context),ready:()=>vm.runInContext("sessionReady",context),run:code=>vm.runInContext(code,context)}
}
test('A late selected-user response cannot replace the current user or their messages',async()=>{
	let releaseAlice
	const f=fixture(path=>path==='/admin/users/alice' ? new Promise(resolve=>{releaseAlice=resolve}) : path==='/admin/users/bob' ? profile('bob') : page([message(1,'Bob private')]))
	await f.login()
	const first=f.context.selectUser('alice');await Promise.resolve()
	await f.context.selectUser('bob');releaseAlice(profile('alice'));await first
	assert.equal(f.nodes.get('selected-name').textContent,'bob')
	assert.equal(f.run('selected.id'),'bob')
	assert.equal(f.run('messages[0].text'),'Bob private')
	assert.ok(!f.calls.some(call=>call.path==='/admin/users/alice/support/messages'))
})
test('Intervening user messages survive an admin send and the received cursor advances safely',async()=>{
	const f=fixture((path,body)=>path==='/admin/users/alice' ? profile('alice') : path.endsWith('/read') ? {} : body ? message(4,'reply','support') : path.endsWith('?after=1') ? page([message(2,'incoming'),message(4,'reply','support')]) : page([message(1)]))
	await f.login();await f.context.selectUser('alice')
	f.nodes.get('message-text').value='reply';await f.trigger('message-form','submit')
	await f.context.loadMessages()
	assert.equal(f.run('messages.map(m=>m.sequence).join(",")'),'1,2,4')
	assert.ok(f.calls.some(call=>call.path.endsWith('?after=1')))
	assert.equal(f.calls.filter(call=>call.path.endsWith('/read')).at(-1).body.sequence,4)
})
test('A failed admin send retries the same UUID without automatically retrying',async()=>{
	let fail=true
	const f=fixture((path,body)=>path==='/admin/users/alice' ? profile('alice') : body && path.endsWith('/messages') ? (()=>{if(fail)throw Error('network');return message(2)})() : path.endsWith('/read') ? {} : page([]))
	await f.login();await f.context.selectUser('alice');f.nodes.get('message-text').value='hello'
	await f.trigger('message-form','submit')
	assert.equal(f.calls.filter(call=>call.body?.text).length,1)
	fail=false;await f.trigger('message-form','submit')
	const attempts=f.calls.filter(call=>call.body?.text)
	assert.equal(attempts[0].body.clientMessageId,attempts[1].body.clientMessageId)
	assert.equal(f.nodes.get('message-text').value,'')
})
test('Logging out invalidates pending private responses and removes credentials from the form',async()=>{
	let release
	const f=fixture(path=>path==='/admin/users/alice' ? new Promise(resolve=>{release=resolve}) : page([]))
	await f.login();assert.equal(f.nodes.get('password').value,'')
	const pending=f.context.selectUser('alice');await Promise.resolve();await f.trigger('logout')
	release(profile('alice'));await pending
	assert.equal(f.run('selected'),null);assert.equal(f.run('authenticated'),false)
	assert.equal(f.nodes.get('workspace').hidden,true)
	assert.ok(f.calls.every(call=>!call.path.includes('synthetic-token')))
})

test('User management is a separate module and never reads or polls support messages',async()=>{
	const f=fixture(path=>path.startsWith('/admin/users/') ? profile(path.split('/')[3]) : page([]))
	await f.login();await f.trigger('nav-users')
	const count=f.calls.length
	await f.context.selectUser('alice');await f.poll()
	assert.equal(f.nodes.get('support-section').hidden,true)
	assert.equal(f.nodes.get('users-section').hidden,false)
	assert.equal(f.nodes.get('nav-users').attributes['aria-current'],'page')
	assert.ok(f.calls.slice(count).every(call=>!call.path.includes('/support/')))
	assert.equal(f.run('selected.id'),'alice')
})

test('Switching away during an in-flight chat read cannot mark that conversation as read',async()=>{
	let release
	const f=fixture(path=>path==='/admin/users/alice' ? profile('alice') : path.endsWith('/messages') ? new Promise(resolve=>{release=resolve}) : {})
	await f.login();const selection=f.context.selectUser('alice')
	for(let i=0;i<8 && !release;i++)await Promise.resolve()
	assert.ok(release)
	await f.trigger('nav-users');release(page([message(8,'unseen')]))
	await selection
	assert.equal(f.run('messages.length'),0)
	assert.ok(!f.calls.some(call=>call.path.endsWith('/read')))
})

test('Support sidebar collapse and module switches preserve selection and unsaved drafts',async()=>{
	const f=fixture(path=>path==='/admin/users/alice' ? profile('alice') : path.endsWith('/read') ? {} : page([message(1)]))
	await f.login();await f.context.selectUser('alice');f.nodes.get('message-text').value='draft'
	const count=f.calls.length
	await f.trigger('sidebar-toggle');assert.equal(f.nodes.get('user-sidebar').hidden,true)
	assert.equal(f.nodes.get('sidebar-toggle').attributes['aria-expanded'],'false')
	await f.trigger('sidebar-toggle');assert.equal(f.nodes.get('user-sidebar').hidden,false)
	assert.equal(f.run('selected.id'),'alice');assert.equal(f.nodes.get('message-text').value,'draft')
	assert.equal(f.calls.length,count)
	await f.trigger('chat-view-user');f.nodes.get('note').value='unsaved'
	assert.equal(f.nodes.get('manage-list-panel').hidden,false)
	assert.ok(!f.nodes.has('manage-list-toggle'))
	assert.equal(f.nodes.get('note').value,'unsaved');assert.equal(f.run('selected.id'),'alice')
	await f.trigger('user-contact');assert.equal(f.nodes.get('users-section').hidden,true)
	assert.equal(f.nodes.get('message-text').value,'draft')
})

test('The theme toggle only changes presentation and sign-out is an explicit red action',async()=>{
	const f=fixture(()=>page([]));await f.login();const count=f.calls.length
	await f.trigger('theme-toggle');assert.equal(f.context.document.documentElement.attributes['data-theme'],'light')
	await f.trigger('theme-toggle');assert.equal(f.context.document.documentElement.attributes['data-theme'],'dark')
	assert.equal(f.calls.length,count)
	assert.match(html,/<html[^>]+data-theme="dark"/)
	assert.match(html,/<button[^>]+id="logout"[^>]+class="danger-button"/)
})

test('Both themes keep primary text, secondary text, buttons and red sign-out readable',async()=>{
	const css=await readFile(new URL('../web/style.css',import.meta.url),'utf8')
	const blocks=[css.match(/:root\{([^}]+)\}/)[1],css.match(/:root\[data-theme="light"\]\{([^}]+)\}/)[1]]
	const luminance=hex=>{
		const rgb=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)/255).map(value=>value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4)
		return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722
	}
	for(const block of blocks){
		const colors=Object.fromEntries([...block.matchAll(/--([\w-]+):(#[a-f0-9]{6})/g)].map(match=>[match[1],match[2]]))
		for(const [fg,bg] of [['ink','bg'],['ink','surface'],['ink','selected'],['muted','bg'],['muted','surface'],['accent','selected'],['primary-ink','primary'],['danger-ink','danger-bg']]){
			const [a,b]=[luminance(colors[fg]),luminance(colors[bg])].sort((a,b)=>b-a)
			assert.ok((a+.05)/(b+.05)>=4.5,`${fg} on ${bg} must meet normal-text contrast`)
		}
	}
})

test('Customer support contains the composer; profile editing belongs to User management',()=>{
	const support=html.slice(html.indexOf('<section id="support-section"'),html.indexOf('<section id="users-section"'))
	const users=html.slice(html.indexOf('<section id="users-section"'),html.indexOf('<dialog id="settings-dialog"'))
	assert.match(support,/id="message-form"/);assert.doesNotMatch(support,/id="profile-form"/)
	assert.match(users,/id="profile-form"/);assert.doesNotMatch(users,/id="message-form"/)
})

test('Selecting the current user again preserves unsaved profile edits',async()=>{
	const f=fixture(path=>path==='/admin/users/alice' ? profile('alice') : page([]))
	await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
	f.nodes.get('note').value='unsaved changes';const count=f.calls.length
	await f.context.selectUser('alice')
	assert.equal(f.nodes.get('note').value,'unsaved changes');assert.equal(f.calls.length,count)
})

test('A fresh page restores its cookie session without posting a password or Bearer',async()=>{
	const session={valid:true}, f=fixture(()=>page([]),{session})
	await f.ready()
	assert.equal(f.nodes.get('workspace').hidden,false)
	assert.equal(f.run('authenticated'),true)
	assert.ok(f.calls.some(call=>call.path==='/admin/me'))
	assert.ok(f.calls.every(call=>call.method==='GET' && !call.headers.Authorization && call.credentials==='same-origin'))
	assert.equal(f.nodes.get('password').value,'')
})

test('Login installs an HttpOnly session and reload uses it without another login',async()=>{
	const session={valid:false}, f=fixture(()=>page([]),{session})
	await f.login()
	const exchange=f.calls.find(call=>call.path==='/admin/session')
	assert.equal(exchange.method,'POST')
	assert.equal(exchange.headers.Authorization,'Bearer synthetic-token')
	assert.equal(exchange.headers['X-Wellness-Console'],'1')
	assert.ok(f.calls.filter(call=>call.path==='/admin/me').every(call=>!call.headers.Authorization))
	const reloaded=fixture(()=>page([]),{session});await reloaded.ready()
	assert.equal(reloaded.run('authenticated'),true)
	assert.ok(reloaded.calls.every(call=>call.path!=='/auth/login'))
	await reloaded.trigger('logout')
	const signedOut=fixture(()=>page([]),{session});await signedOut.ready()
	assert.equal(signedOut.nodes.get('workspace').hidden,true)
	assert.equal(signedOut.nodes.get('login-button').disabled,false)
})

test('A temporary restore error preserves the session and offers a working retry',async()=>{
	let offline=true
	const f=fixture(()=>page([]),{session:{valid:true},authHandler:path=>{if(path==='/admin/me' && offline)throw Error('offline')}})
	await f.ready()
	assert.equal(f.nodes.get('workspace').hidden,true)
	assert.equal(f.nodes.get('session-retry').hidden,false)
	assert.equal(f.session.valid,true)
	offline=false;await f.trigger('session-retry')
	assert.equal(f.nodes.get('workspace').hidden,false)
	assert.ok(f.calls.every(call=>call.path!=='/auth/login'))
})

test('A failed logout hides private data, requires retry and never claims success',async()=>{
	let offline=true
	const f=fixture(()=>page([]),{session:{valid:true},authHandler:(path,body,options)=>{if(path==='/admin/session' && options.method==='DELETE' && offline)throw Error('offline')}})
	await f.ready();await f.trigger('logout')
	assert.equal(f.nodes.get('workspace').hidden,true)
	assert.equal(f.nodes.get('logout-retry').hidden,false)
	assert.equal(f.nodes.get('login-button').disabled,true)
	assert.equal(f.session.valid,true)
	assert.match(f.nodes.get('login-error').textContent,/未完成/)
	offline=false;await f.trigger('logout-retry')
	assert.equal(f.session.valid,false)
	assert.equal(f.nodes.get('login-button').disabled,false)
	assert.equal(f.nodes.get('login-error').textContent,'')
})

test('A revoked session on a subsequent data request removes the workspace',async()=>{
	const f=fixture(()=>({httpStatus:401,detail:'expired'}),{session:{valid:true}})
	await f.ready();f.session.valid=false
	await f.context.request('/admin/settings').catch(()=>{})
	assert.equal(f.run('authenticated'),false)
	assert.equal(f.nodes.get('workspace').hidden,true)
	assert.match(f.nodes.get('login-error').textContent,/登录已失效/)
})

test('A late restore cannot reopen the workspace after local session reset',async()=>{
	let release
	const f=fixture(()=>page([]),{authHandler:path=>path==='/admin/me' ? new Promise(resolve=>{release=resolve}) : undefined})
	for(let i=0;i<8 && !release;i++)await Promise.resolve()
	f.context.reset();release({user:profile('owner')});await f.ready()
	assert.equal(f.run('authenticated'),false)
	assert.equal(f.nodes.get('workspace').hidden,true)
})

test('Returning through browser page cache revalidates the server session',async()=>{
	const f=fixture(()=>page([]),{session:{valid:true}});await f.ready()
	f.session.valid=false;f.windowEvents.pageshow({persisted:true})
	for(let i=0;i<20 && f.run('authBusy');i++)await Promise.resolve()
	assert.equal(f.nodes.get('workspace').hidden,true)
	assert.equal(f.run('authenticated'),false)
})

test('A new incoming conversation appears immediately when the held notification returns',async()=>{
  let release, incoming=false
  const f=fixture(()=>page([]),{session:{valid:true},authHandler:path=>{
    if(path.startsWith('/admin/users?'))return {users:incoming ? [{...profile('alice'),unreadCount:1}] : [],nextOffset:null}
    if(path.startsWith('/admin/support/changes'))return path.endsWith('wait=0') ? {cursor:0,changed:true} : new Promise(resolve=>{release=resolve})
  }})
  await f.ready();assert.equal(f.run('users.length'),0)
  const notification=f.poll();for(let i=0;i<8 && !release;i++)await Promise.resolve()
  assert.ok(release);assert.ok(f.calls.some(call=>call.path==='/admin/support/changes?after=0&wait=25'))
  incoming=true;release({cursor:1,changed:true});await notification
  assert.equal(f.run('users.length'),1);assert.equal(f.run('users[0].unreadCount'),1)
  assert.ok(!f.calls.some(call=>call.path.endsWith('/support/read')))
  await f.trigger('logout')
})


test('Actual visible incoming rows get receipts, unseen rows stay unread and outgoing status refreshes',async()=>{
 let read=false,second=false
 const f=fixture((path,body)=>{
  if(path==='/admin/users/alice')return profile('alice')
  if(path.endsWith('/read')){read=true;return {unreadCount:1,receiptUpdates:[{sequence:1,readAt:1000,userVisibleUntil:4600}]}}
  if(path.includes('after='))return {messages:[],hasNewer:false,hasOlder:false,latestSequence:3,receiptCursor:2,receiptUpdates:[{sequence:3,readAt:1000,userVisibleUntil:4600}]}
  return {messages:[{...message(1),readAt:null},{...message(2),readAt:null},{...message(3,'reply','support'),readAt:null}],hasNewer:false,hasOlder:false,latestSequence:3,receiptCursor:0,receiptUpdates:[]}
 })
 await f.login();await f.context.selectUser('alice');assert.equal(read,false)
 f.nodes.get('messages').getBoundingClientRect=()=>({top:0,bottom:100})
 const rows=f.nodes.get('messages').children
 rows[0].getBoundingClientRect=()=>({top:20,bottom:60})
 rows[1].getBoundingClientRect=()=>({top:120,bottom:180})
 await f.context.markVisibleMessages()
 assert.equal(read,true);assert.deepEqual(f.calls.find(c=>c.path.endsWith('/read')).body.sequences,[1])
 assert.equal(f.run('messages[0].readAt'),1000);assert.equal(f.run('messages[1].readAt'),null)
 await f.context.loadMessages();assert.equal(f.run('messages[2].readAt'),1000)
 assert.ok(f.nodes.get('messages').children[2].children.some(n=>n.textContent==='用户已读'))
 assert.ok(!f.nodes.get('messages').children[0].children.some(n=>n.textContent==='已读'))
 assert.ok(!f.nodes.get('messages').children[1].children.some(n=>n.textContent==='未读'))
})


test('A stale fetch cannot replace the first confirmed user read with unread',async()=>{
 let first=true
 const f=fixture(path=>{if(path==='/admin/users/alice')return profile('alice');const result={messages:[{...message(1,'reply','support'),readAt:first?1000:null,userVisibleUntil:first?4600:null}],hasOlder:false,hasNewer:false,latestSequence:1,receiptCursor:1,receiptUpdates:[]};first=false;return result})
 await f.login();await f.context.selectUser('alice');await f.context.loadMessages();assert.equal(f.run('messages[0].readAt'),1000)
})

const healthData=(notes='Saved synthetic profile')=>({saveConsultations:true,healthMemory:{notes,updatedAt:1000000,revision:1},profileUpdate:null,birthProfile:{solarDate:'1990-05-20',lunarDate:'一九九〇年四月廿六',yunqi:{boundaryDay:true,candidates:[{year:1990,ganzhi:'庚午',annualMovement:'金运',movementStrength:'太过',governingQi:'少阴君火',earthQi:'阳明燥金',phase:'二之气',startDate:'1990-03-21',endDate:'1990-05-21',mainQi:'少阴君火',guestQi:'厥阴风木'},{year:1990,ganzhi:'庚午',annualMovement:'金运',movementStrength:'太过',governingQi:'少阴君火',earthQi:'阳明燥金',phase:'三之气',startDate:'1990-05-21',endDate:'1990-07-23',mainQi:'少阳相火',guestQi:'少阴君火'}]}}})
test('User details show saved health and both boundary Yunqi candidates as plain text',async()=>{
 const notes='<script>synthetic text</script>\nSaved symptoms'
 const f=fixture(path=>path==='/admin/users/alice'?profile('alice'):path.endsWith('/health-profile')?healthData(notes):page([]))
 await f.login();await f.context.selectUser('alice')
 assert.ok(!f.calls.some(c=>c.path.endsWith('/health-profile')),'Support module must not request saved health content')
 await f.trigger('nav-users')
 assert.equal(f.nodes.get('health-summary').textContent,notes)
 assert.equal(f.nodes.get('health-summary').children.length,0)
 assert.ok(f.nodes.get('health-updated').textContent.includes('最近更新'))
 const cards=f.nodes.get('yunqi-content').children.filter(n=>n.className==='yunqi-entry')
 assert.equal(cards.length,2);assert.ok(cards[0].children[0].textContent.includes('交节前'));assert.ok(cards[1].children[0].textContent.includes('交节后'))
 assert.equal(f.nodes.get('account-toggle').textContent,'删除账号')
})
test('Late saved-health responses cannot cross selected-user or module boundaries',async()=>{
 let release
 const f=fixture(path=>path==='/admin/users/alice'?profile('alice'):path==='/admin/users/bob'?profile('bob'):path==='/admin/users/alice/health-profile'?new Promise(resolve=>{release=resolve}):path.endsWith('/health-profile')?healthData('Bob only'):page([]))
 await f.login();await f.trigger('nav-users');const alice=f.context.selectUser('alice')
 for(let i=0;i<10&&!release;i++)await Promise.resolve()
 await f.context.selectUser('bob');release(healthData('Alice private'));await alice
 assert.equal(f.nodes.get('health-summary').textContent,'Bob only')
 await f.trigger('nav-support');assert.equal(f.nodes.get('health-summary').textContent,'')
})
test('Empty and failed saved health reads remain distinct and retryable',async()=>{
 let fail=true
 const f=fixture(path=>path==='/admin/users/alice'?profile('alice'):path.endsWith('/health-profile')?(fail?{httpStatus:503,detail:'Unavailable'}:{saveConsultations:true,birthProfile:null,healthMemory:{notes:''}}):page([]))
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
 assert.ok(f.nodes.get('health-state').textContent.includes('读取失败'))
 fail=false;await f.trigger('health-refresh');assert.equal(f.nodes.get('health-summary').textContent,'尚未生成健康画像。');assert.ok(f.nodes.get('yunqi-content').textContent.includes('尚未保存完整生日'))
})
test('Delete calls the real scoped endpoint and removes private selection only after success',async()=>{
 let removed=false
 const f=fixture((path,body,options)=>{
  if(path==='/admin/users/alice'&&options.method==='DELETE'){removed=true;return {deleted:true,userId:'alice'}}
  if(path==='/admin/users/alice')return profile('alice')
  if(path.endsWith('/health-profile'))return healthData()
  return page([])
 },{authHandler:path=>path.startsWith('/admin/users?')?{users:removed?[profile('bob')]:[profile('alice'),profile('bob')],nextOffset:null}:undefined})
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice');await f.trigger('account-toggle')
 const call=f.calls.find(c=>c.method==='DELETE'&&c.path==='/admin/users/alice')
 assert.equal(call.body.confirmUsername,'alice');assert.equal(call.body.profileVersion,'a'.repeat(64))
 assert.ok(!f.calls.some(c=>c.path.endsWith('/status')))
 assert.equal(f.run('selected'),null);assert.equal(f.run('users.some(u=>u.id==="alice")'),false);assert.equal(f.nodes.get('health-summary').textContent,'')
})
test('Rejected deletion preserves the account and visible profile',async()=>{
 const f=fixture((path,body,options)=>path==='/admin/users/alice'&&options.method==='DELETE'?{httpStatus:409,detail:'Finish active work first'}:path==='/admin/users/alice'?profile('alice'):path.endsWith('/health-profile')?healthData('Keep this'):page([]))
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice');await f.trigger('account-toggle')
 assert.equal(f.run('selected.id'),'alice');assert.equal(f.nodes.get('health-summary').textContent,'Keep this');assert.ok(f.nodes.get('global-error').textContent.includes('Finish active work'))
})


test('A deleted chat is cleared when another admin view learns that it no longer exists',async()=>{
 let deleted=false
 const f=fixture(path=>path==='/admin/users/alice'?profile('alice'):path.endsWith('/read')?{}:deleted?{httpStatus:404,detail:'User no longer exists'}:page([message(1,'Old private chat')]))
 await f.login();await f.context.selectUser('alice');assert.equal(f.run('messages.length'),1)
 deleted=true;await f.context.loadMessages();assert.equal(f.run('selected'),null);assert.equal(f.run('messages.length'),0)
})

const navigationData = path => /^\/admin\/users\/[^/]+$/.test(path) ? profile(path.split('/')[3]) : path.endsWith('/health-profile') ? {saveConsultations:true,birthProfile:null,healthMemory:null,profileUpdate:null} : page([])

test('Desktop keeps the user list beside details without a list-collapse action',async()=>{
 const f=fixture(navigationData)
 await f.login();await f.trigger('nav-users')
 assert.ok(!f.nodes.has('manage-list-toggle'))
 await f.nodes.get('manage-users').children[0].children[3].children[0].events.click()
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('detail-back').hidden,true)
 assert.equal(f.nodes.get('workspace').attributes['data-user-detail'],'false')
 assert.equal(f.history.length,1)
 assert.equal(f.run('selected.id'),'alice')
})

test('Mobile opens a separate detail view and back restores search, position and unsaved edits',async()=>{
 const f=fixture(navigationData,{width:390})
 await f.login();await f.trigger('nav-users')
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 f.nodes.get('manage-search').value='Alice'
 f.window.scrollY=487;f.nodes.get('manage-table-scroll').scrollLeft=19
 await f.nodes.get('manage-users').children[0].children[3].children[0].events.click()
 assert.equal(f.nodes.get('manage-list-panel').hidden,true)
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('detail-back').hidden,false)
 assert.equal(f.nodes.get('workspace').attributes['data-user-detail'],'true')
 assert.equal(f.window.scrollY,0)
 assert.equal(f.history.length,2)
 f.nodes.get('note').value='unsaved edit'
 const calls=f.calls.length
 await f.trigger('detail-back')
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.nodes.get('workspace').attributes['data-user-detail'],'false')
 assert.equal(f.nodes.get('manage-search').value,'Alice')
 assert.equal(f.window.scrollY,487)
 assert.equal(f.nodes.get('manage-table-scroll').scrollLeft,19)
 assert.equal(f.nodes.get('note').value,'unsaved edit')
 assert.equal(f.calls.length,calls)
 await f.context.selectUser('alice')
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('note').value,'unsaved edit')
 assert.equal(f.calls.length,calls)
 assert.equal(f.history.length,2)
})

test('Browser Back while loading stays on the list after late profile and health responses',async()=>{
 let release
 const f=fixture(path=>path==='/admin/users/alice' ? new Promise(resolve=>{release=resolve}) : navigationData(path),{width:390})
 await f.login();await f.trigger('nav-users');f.window.scrollY=233
 const opening=f.context.selectUser('alice')
 assert.equal(f.nodes.get('detail-loading').hidden,false)
 assert.equal(f.nodes.get('detail-content').hidden,true)
 f.history.back()
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.window.scrollY,233)
 release(profile('alice'));await opening
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 const calls=f.calls.length
 f.history.forward()
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('selected-name').textContent,'alice')
 assert.equal(f.calls.length,calls)
})

test('Mobile detail failures expose retry without stale profile fields or duplicate history entries',async()=>{
 let fail=true
 const f=fixture(path=>{if(path==='/admin/users/alice' && fail)throw Error('offline');return navigationData(path)},{width:390})
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('detail-content').hidden,true)
 assert.equal(f.nodes.get('detail-loading').hidden,true)
 assert.equal(f.nodes.get('detail-error').textContent,'offline')
 assert.equal(f.nodes.get('detail-refresh').disabled,false)
 assert.equal(f.history.length,2)
 fail=false;await f.trigger('detail-refresh')
 assert.equal(f.nodes.get('detail-error').hidden,true)
 assert.equal(f.nodes.get('detail-content').hidden,false)
 assert.equal(f.run('selected.id'),'alice')
 assert.equal(f.history.length,2)
})

test('Returning to the mobile list retains edit protection when choosing another user',async()=>{
 let accept=false
 const f=fixture(navigationData,{width:390,confirm:()=>accept})
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
 f.nodes.get('note').value='unsaved';await f.trigger('detail-back')
 await f.context.selectUser('bob')
 assert.equal(f.run('selected.id'),'alice')
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.nodes.get('note').value,'unsaved')
 assert.ok(!f.calls.some(call=>call.path==='/admin/users/bob'))
 accept=true;await f.context.selectUser('bob')
 assert.equal(f.run('selected.id'),'bob')
 assert.equal(f.nodes.get('user-workspace').hidden,false)
})

test('Crossing the desktop/mobile boundary preserves drafts without fetching or hiding the desktop list',async()=>{
 const f=fixture(navigationData)
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
 f.nodes.get('note').value='editing';const calls=f.calls.length
 f.window.innerWidth=820;f.windowEvents.resize()
 assert.equal(f.nodes.get('manage-list-panel').hidden,true)
 assert.equal(f.nodes.get('detail-back').hidden,false)
 const length=f.history.length
 f.window.innerWidth=800;f.windowEvents.resize()
 assert.equal(f.history.length,length)
 f.window.innerWidth=1200;f.windowEvents.resize()
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('detail-back').hidden,true)
 assert.equal(f.nodes.get('note').value,'editing')
 assert.equal(f.history.state?.wellnessAdminDetail,undefined)
 assert.equal(f.calls.length,calls)
})

test('Mobile support-to-profile and module switches use the correct detail/list entry',async()=>{
 const f=fixture(navigationData,{width:390})
 await f.login();await f.context.selectUser('alice')
 f.nodes.get('message-text').value='reply draft'
 await f.trigger('chat-view-user')
 assert.equal(f.nodes.get('user-workspace').hidden,false)
 assert.equal(f.nodes.get('workspace').attributes['data-user-detail'],'true')
 await f.trigger('user-contact')
 assert.equal(f.nodes.get('support-section').hidden,false)
 assert.equal(f.nodes.get('workspace').attributes['data-user-detail'],'false')
 assert.equal(f.nodes.get('message-text').value,'reply draft')
 assert.equal(f.history.state?.wellnessAdminDetail,undefined)
 await f.trigger('nav-users')
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
})

test('Signing out clears mobile detail history and browser navigation cannot reveal it',async()=>{
 const f=fixture(navigationData,{width:390})
 await f.login();await f.trigger('nav-users');await f.context.selectUser('alice')
 await f.trigger('logout')
 assert.equal(f.history.state?.wellnessAdminDetail,undefined)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.nodes.get('workspace').hidden,true)
 assert.equal(f.run('selected'),null)
 f.history.back();f.history.forward()
 assert.equal(f.nodes.get('workspace').hidden,true)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
})

test('Deleting an account closes its mobile detail view and a late health reply cannot reopen it',async()=>{
 let release
 const f=fixture((path,body,options)=>path.endsWith('/health-profile') ? new Promise(resolve=>{release=resolve}) : options.method==='DELETE' && path==='/admin/users/alice' ? {deleted:true,userId:'alice'} : navigationData(path),{width:390})
 await f.login();await f.trigger('nav-users')
 const opening=f.context.selectUser('alice')
 for(let i=0;i<20 && !release;i++)await Promise.resolve()
 assert.ok(release)
 await f.trigger('account-toggle')
 assert.equal(f.nodes.get('manage-list-panel').hidden,false)
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.history.state?.wellnessAdminDetail,undefined)
 release({healthMemory:{notes:'Late private summary'},saveConsultations:true});await opening
 assert.equal(f.nodes.get('user-workspace').hidden,true)
 assert.equal(f.nodes.get('health-summary').textContent,'')
 assert.equal(f.run('selected'),null)
})
