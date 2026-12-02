import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../common/support-updates.js',import.meta.url),'utf8')
const { createSupportUpdates } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
function fixture(handler, onChange=()=>{}) {
  const timers=new Map(), calls=[], changes=[], errors=[];let id=0, active=true
  const updates=createSupportUpdates({request:async(query,options)=>{calls.push({query,...options});return handler(query,options)},active:()=>active,changed:async event=>{changes.push(event);await onChange(event)},failed:error=>errors.push(error),schedule:(callback,delay)=>{const key=++id;timers.set(key,{callback,delay});return key},cancel:key=>timers.delete(key)})
  return {updates,calls,changes,errors,timers,setActive:value=>{active=value},next(){const [key,item]=timers.entries().next().value;timers.delete(key);return item.callback()}}
}
test('Held requests use a 30-second deadline and reconnect immediately after notification',async()=>{
  let release, aborted=0
  const f=fixture((query,options)=>{if(query==='?wait=0')return {cursor:4,changed:true};options.onTask({abort(){aborted++}});return new Promise(resolve=>{release=resolve})})
  await f.updates.start();assert.equal([...f.timers.values()][0].delay,0)
  const pending=f.next();assert.equal(f.calls.at(-1).query,'?after=4&wait=25');assert.equal(f.calls.at(-1).timeout,30000)
  release({cursor:5,changed:true});await pending
  assert.equal(f.changes.length,2);assert.equal([...f.timers.values()][0].delay,0)
  f.updates.stop();assert.equal(f.timers.size,0);assert.equal(aborted,0)
})
test('A failed refresh replays the same cursor and uses bounded backoff',async()=>{
  let fail=false
  const f=fixture(query=>({cursor:query==='?wait=0'?4:5,changed:true}),()=>{if(fail)throw Error('read failed')})
  await f.updates.start();fail=true;await f.next()
  assert.equal([...f.timers.values()][0].delay,1000)
  fail=false;await f.next();assert.equal(f.calls.at(-1).query,'?after=4&wait=25')
  await f.next();assert.equal(f.calls.at(-1).query,'?after=5&wait=25');f.updates.stop()
})
test('Hiding or signing out aborts a held native request and rejects a late response',async()=>{
  let release, aborted=0
  const f=fixture((query,options)=>{if(query==='?wait=0')return {cursor:1,changed:true};options.onTask({abort(){aborted++}});return new Promise(resolve=>{release=resolve})})
  await f.updates.start();const pending=f.next();f.updates.stop();release({cursor:2,changed:true});await pending
  assert.equal(aborted,1);assert.equal(f.changes.length,1);assert.equal(f.timers.size,0)
})
test('Authentication rejection stops reconnects and inactive modules make no requests',async()=>{
  const error=Object.assign(Error('expired'),{status:401})
  const f=fixture(()=>{throw error});await f.updates.start()
  assert.equal(f.errors[0],error);assert.equal(f.timers.size,0)
  f.setActive(false);await f.updates.refresh();assert.equal(f.calls.length,1)
})
test('A stale reply from a previous connection cannot advance the new connection',async()=>{
  let release, count=0
  const f=fixture(()=>{if(++count===2)return new Promise(resolve=>{release=resolve});return {cursor:10,changed:true}})
  await f.updates.start();const old=f.next();await f.updates.start();release({cursor:99,changed:true});await old
  await f.next();assert.equal(f.calls.at(-1).query,'?after=10&wait=25');f.updates.stop()
})
test('An older server remains usable and upgrades to immediate notifications after rollout',async()=>{
  let ready=false, probes=0
  const f=fixture(()=>{probes++;if(!ready)throw Object.assign(Error('older server'),{status:404});return {cursor:7,changed:true}})
  await f.updates.start();assert.equal(f.changes.length,1);assert.equal(f.errors.length,0)
  for(let i=0;i<9;i++){assert.equal([...f.timers.values()][0].delay,3000);await f.next()}
  assert.equal(probes,1)
  ready=true;await f.next();assert.equal(probes,2);assert.equal([...f.timers.values()][0].delay,0)
  await f.next();assert.equal(f.calls.at(-1).query,'?after=7&wait=25');f.updates.stop()
})
test('A successful unchanged heartbeat clears an earlier connection error',async()=>{
  let failed=false, connected=0, errors=0, counter=0
  const timers=[]
  const updates=createSupportUpdates({request:async()=>{if(++counter===2)throw Error('offline');return {cursor:1,changed:counter===1}},changed:async()=>{},failed:()=>{failed=true;errors++},connected:()=>{failed=false;connected++},schedule:callback=>{timers.push(callback);return timers.length},cancel(){}})
  await updates.start();await timers.shift()();assert.equal(failed,true)
  await timers.shift()();assert.equal(failed,false);assert.equal(connected,2);assert.equal(errors,1);updates.stop()
})

const pageSource=await readFile(new URL('../pages/support/support.vue',import.meta.url),'utf8')
function supportPage(loadInfo) {
  const script=pageSource.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^\s*import[^\n]+\n/gm,'').replace('export default','globalThis.component =')
  const context=vm.createContext({supportInfo:loadInfo,syncPlatformLanguage(){},tr:zh=>zh,restoreSession:async()=>{},supportViewState:()=>({}),clearTimeout,accountState:{user:{id:'owner'}}})
  vm.runInContext(script,context)
  const c=context.component, page={...c.methods,...c.data(),conversation:{show:async()=>{},hide(){},reset(){}}}
  const condition=pageSource.match(/v-if="([^"]+)" class="support-notice">\{\{ tr\('人工客服暂未开通/)[1]
  return {page,show:()=>c.onShow.call(page),hide:()=>c.onHide.call(page),unavailable:()=>vm.runInNewContext(condition,page)}
}
test('The real page condition never shows unavailable while loading or on a healthy response',async()=>{
  let release
  const f=supportPage(()=>new Promise(resolve=>{release=resolve})), pending=f.show()
  assert.equal(f.page.info.enabled,null);assert.equal(f.unavailable(),false)
  release({enabled:true,name:'客服',phoneNumber:''});await pending
  assert.equal(f.page.infoState,'ready');assert.equal(f.unavailable(),false)
})
test('Only confirmed disabled service shows unavailable; a failed read shows a distinct error',async()=>{
  const disabled=supportPage(async()=>({enabled:false,name:'客服',phoneNumber:''}));await disabled.show();assert.equal(disabled.unavailable(),true)
  const failed=supportPage(async()=>{throw Error('offline')});await failed.show()
  assert.equal(failed.page.infoState,'error');assert.equal(failed.unavailable(),false);assert.ok(failed.page.infoError)
})
test('A late disabled response cannot change a hidden support page',async()=>{
  let release;const f=supportPage(()=>new Promise(resolve=>{release=resolve})),pending=f.show()
  f.hide();release({enabled:false,name:'客服',phoneNumber:''});await pending
  assert.equal(f.unavailable(),false)
})
