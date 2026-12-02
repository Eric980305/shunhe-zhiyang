import assert from 'node:assert/strict'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'

function connection(type='wifi'){
 const handlers=new Set(),removed=[]
 return {api:{getNetworkType({success}){success({networkType:type})},onNetworkStatusChange(f){handlers.add(f)},offNetworkStatusChange(f){removed.push(f);handlers.delete(f)}},handlers,removed,emit(connected,networkType=connected?'wifi':'none'){type=networkType;for(const f of [...handlers])f({isConnected:connected,networkType})}}
}
function view(t,network,options={}){
 const f=garden(undefined,{...options,booted:false,networkApi:network.api});t.after(()=>f.state.disposeEntry());return f
}
const flush=()=>new Promise(setImmediate)

test('Initially offline entry shows No network and waits to start artwork/data until one reconnect',async t=>{
 const n=connection('none');let art=0,data=0
 const f=view(t,n,{loadArtwork:async()=>{art++;return {images:{},failed:[]}}});f.state.loadGame=async()=>{data++}
 await f.definition.onShow.call(f.state)
 assert.equal(f.state.entry.offline,true);assert.match(f.state.entryCaption,/网络/)
 assert.equal(art,0);assert.equal(data,0)
 n.emit(true);n.emit(true,'4g');await flush()
 assert.equal(f.state.entry.offline,false);assert.equal(art,1);assert.equal(data,1)
})
test('Disconnect cancels an active entry, clears automatic retries and ignores its late result',async t=>{
 const n=connection();let finish,signal
 const f=view(t,n,{loadArtwork:async(p,l,k,request)=>{signal=request;return new Promise(resolve=>{finish=resolve})}}),v=f.state
 v.loadGame=async()=>{};await f.definition.onShow.call(v)
 const token=v.entry.assetToken;n.emit(false)
 assert.equal(v.entry.offline,true);assert.equal(v.artworkLoading,false);assert.ok(signal.cancelled)
 assert.ok(v.entry.assetToken>token);assert.equal(v.entryTimer,null);assert.equal(v.entryRecoveryTimer,null)
 finish({images:{world:'/old-world'},failed:[]});await flush()
 assert.notEqual(v.artwork.world,'/old-world');assert.equal(v.entryReady,false)
})
test('A stale initial snapshot cannot reverse the newer live connectivity event',async t=>{
 const n=connection();let snapshot
 n.api.getNetworkType=o=>{snapshot=o.success}
 const f=view(t,n),v=f.state;v.visible=true
 const waiting=v.watchEntryNetwork(n.api);n.emit(true);snapshot({networkType:'none'});await waiting
 assert.equal(v.entry.offline,false)
})
test('Hide removes the exact network callback and later reconnect cannot restart a departed page',async t=>{
 const n=connection('none');let calls=0
 const f=view(t,n,{loadArtwork:async()=>{calls++;return {images:{},failed:[]}}}),v=f.state
 v.loadGame=async()=>{};await f.definition.onShow.call(v);const listener=[...n.handlers][0]
 f.definition.onHide.call(v);n.emit(true);await flush()
 assert.equal(calls,0);assert.equal(n.handlers.size,0);assert.equal(n.removed[0],listener)
})
test('Connectivity changes leave an already revealed garden and uncertain command unchanged',async t=>{
 const n=connection();let loads=0,reads=0
 const f=view(t,n),v=f.state;v.visible=true;await v.watchEntryNetwork(n.api)
 v.entry.revealed=true;v.entry.dataReady=true;v.pendingCommand={id:'keep',action:{type:'buy',item:'bohe',count:1}}
 const command=v.pendingCommand,before=JSON.stringify(v.state)
 v.loadArtwork=()=>{loads++};v.loadGame=async()=>{reads++}
 n.emit(false);n.emit(true);await flush()
 assert.equal(v.entryReady,true);assert.equal(loads,0);assert.equal(reads,0);assert.equal(v.pendingCommand,command);assert.equal(JSON.stringify(v.state),before)
})

test('Reconnect reloads artwork while preserving an uncertain command and its already-loaded state',async t=>{
 const n=connection();let calls=0,reads=0
 const f=view(t,n,{loadArtwork:async()=>{calls++;return {images:{},failed:[]}}}),v=f.state;v.visible=true;v.entry.dataReady=true
 await v.watchEntryNetwork(n.api);v.pendingCommand={id:'uncertain',action:{type:'buy',item:'bohe',count:1}};const command=v.pendingCommand,before=JSON.stringify(v.state)
 v.loadGame=async()=>{reads++};n.emit(false);n.emit(true);await flush()
 assert.equal(calls,1);assert.equal(reads,0);assert.equal(v.pendingCommand,command);assert.equal(JSON.stringify(v.state),before)
})
test('Unknown network detection and a connected server failure are not labelled offline',async t=>{
 const n=connection('unknown');const f=view(t,n),v=f.state;v.visible=true
 await v.watchEntryNetwork(n.api);assert.equal(v.entry.offline,false)
 v.entry.failed=['world'];assert.match(v.entryError,/图片/);assert.equal(v.entry.offline,false)
})
