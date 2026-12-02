import assert from 'node:assert/strict'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'
import {ENTRY_ARTWORK_KEYS} from '../../../mobile/pages/herb-garden/garden-entry.js'
import {freshGarden} from '../../../mobile/pages/herb-garden/model.js'

const owner='server-guide-account'
const legacyKey='wellness_herb_garden_guide_seen_v1_'+owner
const settle=()=>new Promise(setImmediate)
function device(t,request,storage=new Map()){
 const f=garden(request,{booted:false,storage}),v=f.state
 f.account.user={id:owner};v.visible=true
 for(const key of ENTRY_ARTWORK_KEYS){
  v.acceptEntryArtwork({key,src:'/art/'+key,progress:1,status:'ready'},v.entry.assetToken)
  v.decodedEntryImage(key,v.artwork[key],v.entry.assetToken)
 }
 t.after(()=>v.disposeEntry());return f
}
async function enter(v){await v.loadGame();v.decodedEntryScene(v.sceneImage,v.entry.renderToken);await settle()}
function server({seen=false,ackFails=false}={}){
 const remote={seen,calls:[],async request(path,options){
  remote.calls.push({path,options})
  if(path==='/herb-garden/arrival')return {state:freshGarden(1800000000000),onboarding:{version:1,seen:remote.seen}}
  assert.equal(path,'/herb-garden/onboarding');assert.equal(options.method,'POST')
  if(ackFails)throw Error('Acknowledgement unavailable')
  remote.seen=true;return {onboarding:{version:1,seen:true}}
 }}
 return remote
}

test('An old phone seen flag cannot suppress a server-unseen guide or change local storage',async t=>{
 const remote=server(),storage=new Map([[legacyKey,true],['unrelated','preserved']])
 const {state:v}=device(t,remote.request,storage);await enter(v)
 assert.equal(v.guideOpen,true);assert.equal(remote.seen,true)
 assert.deepEqual(remote.calls.map(call=>call.path),['/herb-garden/arrival','/herb-garden/onboarding'])
 assert.deepEqual([...storage],[[legacyKey,true],['unrelated','preserved']])
})
test('Server-seen accounts skip automatic guidance across devices without storing a phone flag',async t=>{
 const remote=server({seen:true}),storage=new Map([[legacyKey,false]])
 const first=device(t,remote.request,storage).state;await enter(first);assert.equal(first.guideOpen,false)
 const second=device(t,remote.request).state;await enter(second);assert.equal(second.guideOpen,false)
 assert.equal(remote.calls.length,2);assert.deepEqual([...storage],[[legacyKey,false]])
})
test('Resetting only the server status reopens guidance on the same page and JS runtime',async t=>{
 const remote=server(),storage=new Map([[legacyKey,true]]),{state:v}=device(t,remote.request,storage)
 await enter(v);assert.equal(v.guideOpen,true);v.dismissGuide()
 await enter(v);assert.equal(v.guideOpen,false)
 remote.seen=false
 await enter(v);assert.equal(v.guideOpen,true);assert.equal(remote.seen,true)
 assert.equal(remote.calls.filter(call=>call.path==='/herb-garden/onboarding').length,2)
 assert.deepEqual([...storage],[[legacyKey,true]])
})
test('Failed writes leave the server authoritative and do not repeat within the displayed visit',async t=>{
 const remote=server({ackFails:true}),{state:v,storage}=device(t,remote.request)
 await enter(v);assert.equal(v.guideOpen,true);v.dismissGuide();v.showFirstGuide();await settle()
 assert.equal(v.guideOpen,false);assert.equal(remote.seen,false);assert.equal(v.busy,false)
 assert.equal(v.pendingCommand,null);assert.equal(storage.size,0)
 await enter(v);assert.equal(v.guideOpen,true)
 assert.equal(remote.calls.filter(call=>call.path==='/herb-garden/onboarding').length,2)
})
test('Missing server status, offline play and guests never guess automatic guide status',async t=>{
 let requests=0;const {state:v,account}=device(t,async()=>{requests++;throw Error('Unexpected request')})
 v.entry.revealed=true
 for(const status of [undefined,{version:1,seen:'false'},{version:2,seen:false}]){
  v.mode='online';v.acceptGuideStatus(status);v.showFirstGuide();assert.equal(v.guideOpen,false)
 }
 v.mode='local';v.acceptGuideStatus({version:1,seen:false});v.showFirstGuide();assert.equal(v.guideOpen,false)
 account.user=null;v.mode='online';v.showFirstGuide();assert.equal(v.guideOpen,false)
 assert.equal(requests,0);assert.equal(v.openGuide(),true);v.dismissGuide();assert.equal(requests,0)
})
test('An acknowledgement from a previous entry cannot override a fresh server-unseen state',async t=>{
 const remote=server(),pending=[]
 const {state:v}=device(t,(path,options)=>path==='/herb-garden/onboarding'?new Promise(resolve=>pending.push(resolve)):remote.request(path,options))
 await enter(v);assert.equal(pending.length,1);v.dismissGuide()
 await enter(v);assert.equal(pending.length,2);assert.equal(v.guideSeenServer,false)
 pending[0]({onboarding:{version:1,seen:true}});await settle()
 assert.equal(v.guideSeenServer,false);assert.equal(v.guideSyncOwner,owner)
 pending[1]({onboarding:{version:1,seen:true}});await settle()
 assert.equal(v.guideSeenServer,true);assert.equal(v.guideSyncOwner,null)
})
test('Manual replay never writes an already-seen account or changes the garden save',async t=>{
 const remote=server({seen:true}),{state:v,storage}=device(t,remote.request)
 await enter(v);const before=JSON.stringify(v.state)
 assert.equal(v.openGuide(),true)
 for(let i=0;i<v.guideCount;i++)v.nextGuide()
 assert.equal(v.guideOpen,false);assert.equal(remote.calls.length,1);assert.equal(storage.size,0)
 assert.equal(JSON.stringify(v.state),before)
})
