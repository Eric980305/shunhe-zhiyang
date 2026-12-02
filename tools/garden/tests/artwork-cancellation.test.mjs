import assert from 'node:assert/strict'
import test from 'node:test'
import {createArtworkRequest,createArtworkCache,collectArtwork} from '../../../mobile/pages/herb-garden/artwork-cache.js'

function fixture(count=5){
 const manifest=Object.fromEntries(Array.from({length:count},(_,i)=>['art'+i,{filename:'art'+i+'.png',bytes:10,width:2,height:2,type:'png'}])),files=new Map(),jobs=[],aborted=[]
 const fs={statSync(f){if(!files.has(f))throw Error('Missing');return {size:10}},copyFileSync(a,b){files.set(b,files.get(a))},unlinkSync(f){files.delete(f)}}
 const api={getImageInfo({src,success,fail}){queueMicrotask(()=>files.has(src)?success({width:2,height:2,type:'png'}):fail(Error('Missing')))},downloadFile(o){const file='/tmp/'+jobs.length;const job={o,file,finish(){files.set(file,true);o.success({statusCode:200,tempFilePath:file})}};jobs.push(job);return {abort(){aborted.push(file);o.fail(Error('aborted'))}}}}
 const cache=createArtworkCache({api,filesystem:fs,directory:'/images',manifest,origin:'https://public-art.invalid'})
 return {cache,api,files,jobs,aborted,manifest}
}
const flush=()=>new Promise(setImmediate)
test('Offline cancellation aborts the three active downloads and never starts the queued artwork',async()=>{
 const f=fixture(),signal=createArtworkRequest(),events=[]
 const pending=collectArtwork(f.manifest,(k,p,r)=>f.cache.load(k,p,r),e=>events.push(e),signal)
 await flush();assert.equal(f.jobs.length,3);signal.cancel();const result=await pending
 assert.equal(result.cancelled,true);assert.equal(f.aborted.length,3);assert.equal(f.jobs.length,3)
 const count=events.length;for(const job of f.jobs)job.finish();await flush();assert.equal(events.length,count)
})
test('Reconnect reuses completed art and refetches only the incomplete image despite a late old callback',async()=>{
 const f=fixture(2),first=createArtworkRequest()
 const old=collectArtwork(f.manifest,(k,p,r)=>f.cache.load(k,p,r),()=>{},first);await flush()
 f.jobs[0].finish();await flush();first.cancel();await old
 const next=createArtworkRequest(),ready=collectArtwork(f.manifest,(k,p,r)=>f.cache.load(k,p,r),()=>{},next)
 await flush();assert.equal(f.jobs.length,3)
 f.jobs[1].finish();f.jobs[2].finish();const result=await ready
 assert.equal(result.failed.length,0);assert.equal(Object.keys(result.images).length,2)
 assert.equal(result.images.art0,'/images/art0.png')
})
test('Cancelling one observer keeps a coalesced image alive for another active caller',async()=>{
 const f=fixture(1),a=createArtworkRequest(),b=createArtworkRequest()
 const first=assert.rejects(f.cache.load('art0',()=>{},a),/cancelled/),second=f.cache.load('art0',()=>{},b)
 await flush();a.cancel();await first;assert.equal(f.aborted.length,0)
 f.jobs[0].finish();assert.equal(await second,'/images/art0.png');assert.equal(f.jobs.length,1)
})
test('A disconnect during retry backoff cancels its delay and sends no further network request',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(1),signal=createArtworkRequest();let calls=0
 f.api.downloadFile=o=>{calls++;queueMicrotask(()=>o.fail(Error('network')));return {abort(){}}}
 const rejected=assert.rejects(f.cache.load('art0',()=>{},signal),/cancelled/)
 await flush();signal.cancel();await rejected;t.mock.timers.tick(5000);await flush();assert.equal(calls,1)
})
