import assert from 'node:assert/strict'
import test from 'node:test'
import {garden} from './garden-fixture.mjs'
import {ENTRY_ARTWORK_KEYS,GUIDE_STEPS} from '../../../mobile/pages/herb-garden/garden-entry.js'
import {freshGarden} from '../../../mobile/pages/herb-garden/model.js'
import {LAND} from '../../../mobile/pages/herb-garden/catalog.js'
import {LIFE_RULES} from '../../../mobile/pages/herb-garden/garden-life.js'

const now=1800000000000
function entry(t,id,request,options={}){
 const f=garden(request,{...options,booted:false});f.state.visible=true;f.account.user=id?{id}:null
 if(id){f.state.mode='online';f.state.acceptGuideStatus({version:1,seen:false})}
 t.after(()=>f.state.disposeEntry());return f
}
function images(view,token=view.entry.assetToken){
 for(const key of ENTRY_ARTWORK_KEYS)view.acceptEntryArtwork({key,src:'/art/'+key,progress:1,status:'ready'},token)
}
function decode(view,keys=ENTRY_ARTWORK_KEYS){for(const key of keys)view.decodedEntryImage(key,view.artwork[key],view.entry.assetToken)}
function paint(view){view.decodedEntryScene(view.sceneImage,view.entry.renderToken)}
function ready(view){images(view);decode(view);view.finishEntryData();paint(view)}

test('First entry waits for data, every verified image, decoded pixels and the final render turn',t=>{
 const {state:v}=entry(t,'entry-all');const before=JSON.stringify(v.state),turns=[]
 v.$nextTick=callback=>turns.push(callback);v.finishEntryData();assert.equal(v.entryPercent,20)
 images(v);assert.equal(v.entryPercent,80);decode(v,ENTRY_ARTWORK_KEYS.slice(0,-1));assert.equal(v.entryReady,false);assert.ok(v.entryPercent<100)
 decode(v,ENTRY_ARTWORK_KEYS.slice(-1));assert.equal(v.entryReady,false);assert.equal(v.entryPercent,99)
 assert.equal(v.entry.sceneMounted,true);assert.equal(v.entryReady,false);paint(v)
 turns.splice(0).forEach(callback=>callback());assert.equal(v.entryReady,true);assert.equal(v.entryPercent,100);assert.equal(v.guideOpen,true)
 assert.equal(JSON.stringify(v.state),before)
})
test('Cached art finishing first cannot reveal a different or still-pending account save',t=>{
 const {state:v}=entry(t,'entry-data-late');images(v);decode(v);assert.equal(v.entryReady,false);assert.equal(v.entryPercent,80)
 v.finishEntryData();assert.equal(v.entryReady,false);paint(v);assert.equal(v.entryReady,true)
})
test('Native decoder identities stay mounted while sibling images finish loading',t=>{
 const {state:v}=entry(t,'entry-stable-probes');images(v)
 const before=Array.from(v.entrySources,p=>p.key+':'+p.src+':'+p.token)
 for(const key of ENTRY_ARTWORK_KEYS.slice(0,-1)){
  v.decodedEntryImage(key,v.artwork[key],v.entry.assetToken)
  assert.deepEqual(Array.from(v.entrySources,p=>p.key+':'+p.src+':'+p.token),before,'A sibling callback must not remove/reindex in-flight native images')
 }
 assert.equal(v.entryReady,false)
})
test('Progress measures completed work and never runs forward on its own',t=>{
 const {state:v}=entry(t,'entry-progress');v.finishEntryData()
 v.acceptEntryArtwork({key:'world',progress:.75,status:'loading'},0);const measured=v.entryPercent;assert.ok(measured>20 && measured<80)
 v.acceptEntryArtwork({key:'world',progress:.2,status:'loading'},0);assert.equal(v.entryPercent,measured)
 v.tick();assert.equal(v.entryPercent,measured);assert.equal(v.entryReady,false)
})
test('A failed image keeps the whole garden covered and stale callbacks cannot reopen it',t=>{
 const {state:v}=entry(t,'entry-stale');v.entry.assetToken=2;images(v);v.finishEntryData()
 v.failEntryImage('world',v.artwork.world,2);decode(v);assert.equal(v.entryReady,false);assert.match(v.entryError,/图片/)
 v.entry.assetToken=3;v.entry.failed=[];v.acceptEntryArtwork({key:'world',src:'/art/world-retry',progress:1,status:'ready'},3)
 v.failEntryImage('world','/art/world',2);v.decodedEntryImage('world','/art/world',2);assert.equal(v.entryReady,false)
 v.decodedEntryImage('world','/art/world-retry',3);paint(v);assert.equal(v.entryReady,true)
})
test('The real artwork controller retries missing art without accepting failed or old decode events',async t=>{
 let attempt=0
 const loadArtwork=async progress=>{
  attempt++;const result={images:{},failed:[]}
  for(const key of ENTRY_ARTWORK_KEYS){if(attempt===1 && key==='world'){result.failed.push(key);progress({key,status:'failed',progress:0});continue}
   result.images[key]='/art/'+key;progress({key,src:result.images[key],status:'ready',progress:1})}
  return result
 }
 const {state:v}=entry(t,'entry-retry',undefined,{loadArtwork});v.finishEntryData();await v.loadArtwork();decode(v)
 assert.equal(v.entryReady,false);assert.deepEqual(Array.from(v.entry.failed),['world'])
 const old=v.entry.assetToken;await v.loadArtwork(true);assert.equal(v.entryReady,false)
 v.failEntryImage('world','/bad',old);decode(v);paint(v);assert.equal(v.entryReady,true);assert.equal(attempt,2)
})
test('Cloud failure offers retry or explicit local play and never silently reveals an empty fallback',async t=>{
 const f=entry(t,'entry-offline',async()=>{throw Error('offline')}),v=f.state;images(v);decode(v)
 await v.loadGame();assert.equal(v.entryReady,false);assert.match(v.entryError,/云端/);assert.equal(v.guidePresented,false)
 v.enterLocalGarden();paint(v);assert.equal(v.entryReady,true);assert.equal(v.mode,'local');assert.match(v.connectionNotice,/分开保存/);assert.equal(v.guideOpen,false)
})
test('Retrying cloud data accepts only the latest account and enables a warm entry',async t=>{
 let resolve
 const f=entry(t,'entry-old',()=>new Promise(r=>{resolve=r})),v=f.state;images(v);decode(v)
 const pending=v.loadGame();await new Promise(setImmediate);f.account.user={id:'entry-new'};v.epoch++;v.beginEntryData()
 resolve({state:freshGarden(now),land:LAND,life:LIFE_RULES,onboarding:{version:1,seen:true}});await pending
 assert.equal(v.entryReady,false);assert.equal(v.guideServerReady,false)
})
test('A page hidden before the render turn does not count as seeing the guide',t=>{
 const {state:v,storage}=entry(t,'entry-hidden'),turns=[];v.$nextTick=callback=>turns.push(callback);ready(v);v.pause()
 turns.forEach(callback=>callback());assert.equal(v.entryReady,false);assert.equal(v.guideOpen,false);assert.equal(v.guidePresented,false);assert.equal(storage.size,0)
})
test('The guide explains existing operations without requiring or crediting a transaction',t=>{
 const {state:v}=entry(t,'entry-steps');const before=JSON.stringify(v.state);ready(v)
 assert.equal(v.guideCount,6);assert.match(GUIDE_STEPS[0].text,/单指拖动/)
 v.nextGuide();v.previousGuide();assert.equal(v.guideIndex,0)
 for(let i=0;i<v.guideCount;i++)v.nextGuide()
 assert.equal(v.guideOpen,false);assert.equal(JSON.stringify(v.state),before)
})
test('A finished or skipped first guide uses server state when the page is recreated',t=>{
 const storage=new Map(),first=entry(t,'entry-once',undefined,{storage}).state;ready(first);assert.equal(first.guideOpen,true);first.dismissGuide()
 const again=entry(t,'entry-once',undefined,{storage}).state;again.acceptGuideStatus({version:1,seen:true});ready(again);assert.equal(again.guideOpen,false)
 const another=entry(t,'entry-other',undefined,{storage}).state;ready(another);assert.equal(another.guideOpen,true)
 assert.equal(storage.size,0)
})
test('Cloud seen status suppresses the guide on another device without any local flag',t=>{
 const {state:v,storage}=entry(t,'entry-cross-device');v.acceptGuideStatus({version:1,seen:true});ready(v)
 assert.equal(v.guideOpen,false);assert.equal(storage.size,0)
})
test('A lost acknowledgement never locks play and the next load follows the server response',async t=>{
 const storage=new Map(),calls=[]
 const f=entry(t,'entry-ack-retry',async(path,options)=>{calls.push({path,options});throw Error('response lost')},{storage}),v=f.state
 v.mode='online';v.acceptGuideStatus({version:1,seen:false});ready(v);await new Promise(setImmediate);v.dismissGuide()
 assert.equal(calls.length,1);assert.equal(v.busy,false);assert.equal(v.pendingCommand,null);assert.equal(v.blocked,false)
 const again=entry(t,'entry-ack-retry',async()=>({onboarding:{version:1,seen:true}}),{storage}).state
 again.mode='online';again.acceptGuideStatus({version:1,seen:false});ready(again);await new Promise(setImmediate)
 assert.equal(again.guideOpen,true);assert.equal(again.guideSeenServer,true);assert.equal(storage.size,0)
})
test('An old account acknowledgement cannot mark a newly selected account as seen',async t=>{
 let resolve
 const f=entry(t,'entry-ack-old',()=>new Promise(r=>{resolve=r})),v=f.state
 v.mode='online';v.acceptGuideStatus({version:1,seen:false});ready(v)
 f.account.user={id:'entry-ack-new'};v.beginEntryData();v.epoch++
 resolve({onboarding:{version:1,seen:true}});await new Promise(setImmediate)
 assert.equal(v.guideSeenServer,false);assert.equal(v.guidePresented,false)
})
test('Old backend responses leave automatic guidance closed without guessing server state',t=>{
 let requests=0;const {state:v}=entry(t,'entry-old-backend',()=>{requests++;throw Error('not supported')});v.mode='online'
 v.beginEntryData();ready(v);assert.equal(v.guideOpen,false);assert.equal(requests,0)
 assert.equal(v.openGuide(),true);v.dismissGuide();v.showFirstGuide();assert.equal(v.guideOpen,false)
})
test('Image-only recovery preserves an uncertain resource command and never reloads or reissues it',async t=>{
 let requests=0
 const {state:v}=entry(t,'entry-pending-image',()=>{requests++;throw Error('unexpected request')},{loadArtwork:async()=>({images:Object.fromEntries(ENTRY_ARTWORK_KEYS.map(k=>[k,'/art/'+k])),failed:[]})})
 v.acceptGuideStatus({version:1,seen:true});ready(v);v.dismissGuide();v.mode='online';v.pendingCommand={id:'uncertain-original',action:{type:'buy',item:'bohe',count:1}}
 const original=v.pendingCommand,epoch=v.epoch
 v.artworkError('world');v.retryEntry();await new Promise(setImmediate);decode(v);paint(v)
 assert.equal(v.pendingCommand,original);assert.equal(v.epoch,epoch);assert.equal(requests,0);assert.equal(v.entryReady,true);assert.equal(v.blocked,true)
})
test('Returning to the page covers the prior scene before session restoration starts',async t=>{
 let restore
 const f=entry(t,'entry-resume',async()=>({state:freshGarden(now),land:LAND,life:LIFE_RULES,onboarding:{version:1,seen:true}}),{restoreSession:()=>new Promise(r=>{restore=r})}),v=f.state
 ready(v);v.dismissGuide();const showing=f.definition.onShow.call(v)
 assert.equal(v.entryReady,false);restore();await showing;paint(v);assert.equal(v.entryReady,true);assert.equal(v.guideOpen,false)
})
test('A decoder probe invalidates only its current public image, while stale failures are ignored',t=>{
 const {state:v,invalidated}=entry(t,'entry-probe');images(v);v.entry.assetToken=2
 v.entryProbeError('world','/art/world',1);assert.deepEqual(invalidated,[])
 v.entryProbeError('world','/art/world',2);assert.deepEqual(invalidated,['world']);assert.equal(v.artwork.world,'');assert.equal(v.entryReady,false)
})
test('Cached files and probe decoding do not uncover a scene before its actual image and view layout',t=>{
 let finishFrame
 const {state:v}=entry(t,'entry-native-layout',undefined,{commitEntryFrame:done=>{finishFrame=done}})
 images(v);decode(v);v.finishEntryData()
 assert.equal(v.entry.sceneMounted,true);assert.equal(v.entryReady,false);assert.equal(v.guidePresented,false)
 paint(v);assert.equal(v.entryReady,false);assert.equal(v.entry.renderPending,true)
 finishFrame(true);assert.equal(v.entryReady,true);assert.equal(v.guideOpen,true)
})
test('A failed or stale native render acknowledgement never reveals a hidden or newer scene',t=>{
 const frames=[];const {state:v}=entry(t,'entry-native-stale',undefined,{commitEntryFrame:done=>frames.push(done)})
 ready(v);frames.shift()(false);assert.equal(v.entryReady,false);assert.match(v.entryError,/加载时间/)
 paint(v);const stale=frames.shift();v.beginEntryData();v.finishEntryData();paint(v)
 stale(true);assert.equal(v.entryReady,false);frames.shift()(true);assert.equal(v.entryReady,true)
 v.pause();assert.equal(v.entryReady,false);assert.equal(v.entry.sceneMounted,false)
})

test('Selecting the English edition keeps the cover until its own scene is decoded and ignores a late Chinese frame',async t=>{
 let requestedLanguage
 const f=entry(t,'entry-edition',undefined,{loadArtwork:async(progress,language)=>{
  requestedLanguage=language
  return {images:Object.fromEntries(ENTRY_ARTWORK_KEYS.map(key=>[key,'/english/'+key])),failed:[]}
 }}),v=f.state
 v.acceptGuideStatus({version:1,seen:true});ready(v)
 const priorScene=v.sceneImage,priorRender=v.entry.renderToken,before=JSON.stringify(v.state)
 v.gardenLanguage='en-US';await v.loadArtwork(true)
 assert.equal(requestedLanguage,'en-US');assert.equal(v.entryReady,false)
 decode(v);assert.equal(v.entryReady,false)
 v.decodedEntryScene(priorScene,priorRender);assert.equal(v.entryReady,false)
 paint(v);assert.equal(v.entryReady,true);assert.equal(v.sceneImage,'/english/world')
 assert.equal(JSON.stringify(v.state),before)
})

test('Thirty rapid reload taps share the current image pass instead of restarting entry',async t=>{
 const finishers=[];let calls=0
 const {state:v}=entry(t,'entry-repeated-retry',undefined,{loadArtwork:()=>{calls++;return new Promise(resolve=>finishers.push(resolve))}})
 v.finishEntryData();const initial=v.loadArtwork()
 for(let i=0;i<30;i++)v.retryEntry()
 const callsBeforeFinish=calls
 finishers.forEach(finish=>finish({images:Object.fromEntries(ENTRY_ARTWORK_KEYS.map(key=>[key,'/art/'+key])),failed:[]}))
 await initial;await new Promise(setImmediate)
 assert.equal(callsBeforeFinish,1,'Reload taps are restarting the same in-flight image batch')
 decode(v);paint(v);assert.equal(v.entryReady,true)
})
test('A retry fetches only failed images and preserves decoded healthy artwork',async t=>{
 let requested
 const {state:v}=entry(t,'entry-targeted-retry',undefined,{loadArtwork:async(progress,language,keys)=>{
  requested=keys;return {images:{world:'/repaired/world'},failed:[]}
 }})
 ready(v);v.dismissGuide();const original=v.artwork.sprites
 v.artworkError('world');await v.loadArtwork(true)
 assert.deepEqual(Array.from(requested || []),['world'])
 assert.equal(v.artwork.sprites,original);assert.equal(v.entry.decoded.sprites,original)
 v.decodedEntryImage('world',v.artwork.world,v.entry.assetToken);paint(v);assert.equal(v.entryReady,true)
})
test('A native image decode failure is retried automatically without a user tap',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let calls=0
 const {state:v}=entry(t,'entry-auto-decode',undefined,{loadArtwork:async()=>{calls++;return {images:{world:'/repaired/world'},failed:[]}}})
 ready(v);v.dismissGuide();v.entryProbeError('world',v.artwork.world,v.entry.assetToken)
 t.mock.timers.tick(1200);await new Promise(setImmediate)
 assert.equal(calls,1,'Decode failure left the initial cover waiting for a manual tap')
 v.decodedEntryImage('world',v.artwork.world,v.entry.assetToken);paint(v);assert.equal(v.entryReady,true)
})
test('Hiding the garden cancels a queued image recovery before it can restart entry',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let calls=0
 const {state:v}=entry(t,'entry-hidden-recovery',undefined,{loadArtwork:async()=>{calls++;return {images:{},failed:[]}}})
 ready(v);v.dismissGuide();v.artworkError('world');v.pause()
 t.mock.timers.tick(2000);await new Promise(setImmediate)
 assert.equal(calls,0);assert.equal(v.entryReady,false)
})

test('Repeated native decode failures stop their automatic recovery budget and remain manually retryable',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let calls=0
 const {state:v}=entry(t,'entry-bounded-decode',undefined,{loadArtwork:async()=>{calls++;return {images:{world:'/again/world'},failed:[]}}})
 ready(v);v.dismissGuide()
 for(let i=0;i<3;i++){v.artworkError('world');t.mock.timers.tick(1200);await new Promise(setImmediate)}
 assert.equal(calls,2);assert.match(v.entryError,/图片/)
 v.retryEntry();await new Promise(setImmediate);assert.equal(calls,3)
})

test('A long transfer keeps a watchdog available for a later native decoder that never calls back',t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const {state:v}=entry(t,'entry-silent-decoder');v.artworkLoading=true;v.watchEntryTimeout()
 t.mock.timers.tick(65000);assert.equal(v.entry.timedOut,false)
 v.artworkLoading=false;t.mock.timers.tick(65000)
 assert.equal(v.entry.timedOut,true,'Long downloads consumed the only decoder watchdog')
 assert.match(v.entryError,/加载时间/)
})
