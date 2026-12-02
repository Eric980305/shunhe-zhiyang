import assert from 'node:assert/strict'
import test from 'node:test'
import {createArtworkCache,collectArtwork} from '../../../mobile/pages/herb-garden/artwork-cache.js'

// Reproduce cold phone loading through the real loader/cache. Transport only:
// three shared slow download slots, temporary HD files, no persistent quota.
function phone({count=13,flaky=false,quota=true}={}) {
 const manifest=Object.fromEntries(Array.from({length:count},(_,i)=>['art'+i,{filename:'art'+i+'.png',bytes:100,width:20,height:20,type:'png'}]))
 const files=new Map(),calls=[],failures=[],activeKeys=new Set();let active=0,peak=0,serial=0
 const fs={statSync(p){if(!files.has(p))throw Error('Missing');return {size:100}},copyFileSync(s,d){if(quota)throw Error('Quota');files.set(d,files.get(s))},unlinkSync(p){files.delete(p)}}
 const api={getImageInfo({src,success,fail}){queueMicrotask(()=>files.has(src)?success({width:20,height:20,type:'png'}):fail(Error('Decode')))},downloadFile(options){
  const key=options.url.split('/').pop();calls.push(key);active++;peak=Math.max(peak,active);activeKeys.add(key)
  const tooMany=active>3,first=flaky && calls.filter(k=>k===key).length===1
  const file='/tmp/art-'+(++serial)
  setImmediate(()=>{active--;activeKeys.delete(key);if(tooMany||first){failures.push(key);options.fail(Error('downloadFile:fail timeout'));return}files.set(file,key);options.success({statusCode:200,tempFilePath:file})})
  return {onProgressUpdate(){},abort(){}}
 }}
 const cache=createArtworkCache({api,filesystem:fs,directory:'/user-art',manifest,origin:'https://art.example.test',retryDelay:async()=>{}})
 return {manifest,cache,files,calls,failures,api,filesystem:fs,get peak(){return peak}}
}

test('Cold quota-limited phone finishes HD loading in one entry without thirty manual reloads',async()=>{
 const p=phone();let result,attempts=0
 for(let attempt=0;attempt<31;attempt++) {
  attempts++
  result=await collectArtwork(p.manifest,(key,progress)=>p.cache.load(key,progress))
  if(!result.failed.length)break
 }
 assert.deepEqual(result.failed,[],'Cold startup is still trapped after 31 reloads')
 assert.equal(attempts,1,'Cold startup must recover without a second entry attempt')
 assert.ok(p.peak<=3,'Cold startup must not flood every HD image at once')
 assert.equal(p.calls.length,13,'Validated temporary files must survive retry/quota pressure')
})
test('A first-use transient transfer failure recovers automatically without a manual reload',async()=>{
 const p=phone({count:1,flaky:true,quota:false})
 const result=await collectArtwork(p.manifest,(key,progress)=>p.cache.load(key,progress))
 assert.deepEqual(result.failed,[])
 assert.equal(p.calls.length,2)
})
test('A validated temporary HD file is reused when the persistent cache is full',async()=>{
 const p=phone({count:1})
 const first=await p.cache.load('art0')
 const second=await p.cache.load('art0')
 assert.equal(second,first)
 assert.equal(p.calls.length,1)
})

test('A download API that never calls back releases and aborts each request after a bounded timeout',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const p=phone({count:1,quota:false});let attempts=0,aborts=0
 const original=p.api.downloadFile
 p.api.downloadFile=()=>{attempts++;return {abort(){aborts++}}}
 const rejected=assert.rejects(p.cache.load('art0'),/timed out/)
 for(let i=0;i<3;i++){await new Promise(setImmediate);t.mock.timers.tick(60000)}
 await rejected
 assert.equal(attempts,3);assert.equal(aborts,3)
 p.api.downloadFile=original
 assert.ok(await p.cache.load('art0'))
})
test('Expired temporary files are fetched again while other verified HD files remain reusable',async()=>{
 const p=phone({count:2})
 const first=await collectArtwork(p.manifest,(key,progress)=>p.cache.load(key,progress))
 p.files.delete(first.images.art0)
 const second=await collectArtwork(p.manifest,(key,progress)=>p.cache.load(key,progress))
 assert.deepEqual(second.failed,[]);assert.equal(p.calls.length,3)
 assert.equal(second.images.art1,first.images.art1)
})
test('Persistent HTTP404 is reported once instead of automatic retrying a missing image forever',async()=>{
 const p=phone({count:1});let calls=0
 p.api.downloadFile=o=>{calls++;queueMicrotask(()=>o.success({statusCode:404,tempFilePath:'/missing'}))}
 const result=await collectArtwork(p.manifest,(key,progress)=>p.cache.load(key,progress))
 assert.deepEqual(result.failed,['art0']);assert.equal(calls,1)
})
