import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
const updateSource=await readFile(new URL('../common/support-updates.js',import.meta.url),'utf8')
const updateURL=`data:text/javascript;base64,${Buffer.from(updateSource).toString('base64')}`
const source=(await readFile(new URL('../common/support-conversation.js',import.meta.url),'utf8')).replace("'./support-updates.js'",JSON.stringify(updateURL))
const {supportViewState,createSupportConversation}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const msg=(sequence,sender='support',readAt=null)=>({id:`id-${sequence}`,sequence,sender,text:`message ${sequence}`,createdAt:100,readAt,userVisibleUntil:readAt===null?null:readAt+3600})
const page=(messages,extra={})=>({messages,hasOlder:false,hasNewer:false,latestSequence:messages.at(-1)?.sequence||0,receiptUpdates:[],receiptCursor:0,hasMoreReceipts:false,serverTime:1000,...extra})
function fixture(handler) {
 let owner='alice',clock=999999999,key=0
 const timers=new Map(),calls=[],events=[],state=supportViewState()
 const request=async(path,options={})=>{calls.push({path,...options});if(path.startsWith('/support/changes'))return {cursor:1,changed:true};return handler(path,options)}
 const model=createSupportConversation({state,request,owner:()=>owner,newId:()=>`uuid-${++key}`,now:()=>clock,changed:e=>events.push(e),schedule:(callback,delay)=>{const id=++key;timers.set(id,{callback,delay});return id},cancel:id=>timers.delete(id)})
 return {state,model,calls,events,timers,advance:ms=>{clock+=ms},owner:value=>{owner=value},async next(delay=0){const [id,item]=[...timers].find(([,item])=>item.delay===delay);timers.delete(id);await item.callback()}}
}
test('Loading does not read unseen messages; only visible received IDs are acknowledged',async()=>{
 const f=fixture((path,options)=>path==='/support/read'?{serverTime:1000,receiptUpdates:options.data.sequences.map(sequence=>({sequence,readAt:1000,userVisibleUntil:4600}))}:page([msg(1),msg(2),msg(3,'user')]))
 await f.model.show();assert.equal(f.calls.filter(c=>c.path==='/support/read').length,0)
 await f.model.markVisible([2,3,999]);assert.deepEqual(f.calls.find(c=>c.path==='/support/read').data,{sequences:[2]})
 assert.equal(f.state.messages[0].readAt,null);assert.equal(f.state.messages[1].readAt,1000)
 await f.model.markVisible([2]);assert.equal(f.calls.filter(c=>c.path==='/support/read').length,1);f.model.reset()
})
test('First-read expiry follows server time despite a wrong device clock; unread messages remain',async()=>{
 const f=fixture(()=>page([msg(1,'user',1000),msg(2)]))
 await f.model.show();assert.equal(f.state.messages.length,2)
 assert.ok([...f.timers.values()].some(item=>item.delay===3600000))
 f.advance(3599000);assert.equal(f.state.messages.length,2)
 f.advance(1000);await f.next(3600000)
 assert.deepEqual(f.state.messages.map(item=>item.sequence),[2]);assert.ok(f.events.some(e=>e?.type==='expired'));f.model.reset()
})
test('Read status updates arrive without new message text',async()=>{
 const f=fixture(path=>path.includes('after=1')?page([],{latestSequence:1,receiptCursor:2,receiptUpdates:[{sequence:1,readAt:1000,userVisibleUntil:4600}]}):page([msg(1,'user')]))
 await f.model.show();await f.next()
 assert.equal(f.state.messages[0].readAt,1000);assert.ok(f.calls.some(call=>call.path.includes('receiptsAfter=0')))
 assert.ok([...f.timers.values()].some(item=>item.delay===3600000));f.model.reset()
})
test('One notification drains paginated receipts even when no text is new',async()=>{
 let pages=0
 const f=fixture(path=>{
  if(!path.includes('after='))return page([msg(1,'user'),msg(2,'user')])
  pages++;return page([],{latestSequence:2,receiptCursor:pages,hasMoreReceipts:pages===1,receiptUpdates:[{sequence:pages,readAt:1000,userVisibleUntil:4600}]})
 })
 await f.model.show();await f.next();assert.equal(pages,2);assert.deepEqual(f.state.messages.map(m=>m.readAt),[1000,1000]);f.model.reset()
})
test('Hidden/account-switched views reject late receipts and cancel expiry timers',async()=>{
 let release
 const f=fixture((path)=>path==='/support/read'?new Promise(resolve=>{release=resolve}):page([msg(1)]))
 await f.model.show();const ack=f.model.markVisible([1]);f.model.hide();release({serverTime:1000,receiptUpdates:[{sequence:1,readAt:1000,userVisibleUntil:4600}]});await ack
 assert.equal(f.state.messages[0].readAt,null);assert.equal(f.timers.size,0);f.owner('bob');f.model.reset();assert.equal(f.state.messages.length,0)
})


test('A stale history response cannot revert a known first-read receipt',async()=>{
 let first=true
 const f=fixture(()=>{const result=page([msg(1,'user',first?1000:null)]);first=false;return result})
 await f.model.show();await f.model.load();assert.equal(f.state.messages[0].readAt,1000);assert.equal(f.state.messages[0].userVisibleUntil,4600);f.model.reset()
})
