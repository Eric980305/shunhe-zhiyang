import assert from 'node:assert/strict'
import test from 'node:test'
import { createArtworkCache, collectArtwork } from '../../../mobile/pages/herb-garden/artwork-cache.js'

const spec = { sprites: { filename: 'sprites-sha.png', bytes: 123, width: 768, height: 768, type: 'png' } }
function fixture() {
 const files = new Map(), downloads = [], removals = []
 const state = { network: true, status: 200, size: 123, width: 768, type: 'png', quota: false }
 const filesystem = {
  statSync(file) { if (!files.has(file)) throw Error('Missing'); return { size: files.get(file).size } },
  copyFileSync(src,dst) { if (state.quota) throw Error('Quota'); files.set(dst, { ...files.get(src) }) },
  unlinkSync(file) { removals.push(file); files.delete(file) }
 }
 const api = {
  getImageInfo({src,success,fail}) { const file=files.get(src); queueMicrotask(()=>file ? success({ width:file.width, height:768, type:file.type }) : fail(Error('Decode'))) },
  downloadFile(options) {
   downloads.push(options)
   queueMicrotask(()=>{
    if (!state.network) return options.fail(Error('Timeout'))
    files.set('/tmp/download', { size: state.size, width: state.width, type: state.type })
    options.success({ statusCode:state.status, tempFilePath:'/tmp/download' })
   })
  }
 }
 return { state, files, downloads, removals,api, cache:createArtworkCache({api,filesystem,directory:'/public-art',manifest:spec,origin:'https://health.linkwise.site/app-assets/herb-garden'}) }
}

test('Real download progress is shared with late observers and reaches completion only after validation',async()=>{
 const f=fixture(),a=[],b=[];let progress,finish
 f.api.downloadFile=options=>{f.downloads.push(options);finish=()=>{f.files.set('/tmp/download',{size:123,width:768,type:'png'});options.success({statusCode:200,tempFilePath:'/tmp/download'})};return {onProgressUpdate(callback){progress=callback}}}
 const first=f.cache.load('sprites',p=>a.push(p));await new Promise(setImmediate)
 progress({totalBytesWritten:50,totalBytesExpectedToWrite:100});const second=f.cache.load('sprites',p=>b.push(p))
 assert.equal(a.at(-1),.5);assert.equal(b.at(-1),.5);assert.equal(f.downloads.length,1)
 progress({progress:100});assert.equal(a.at(-1),.95);finish();await Promise.all([first,second])
 assert.equal(a.at(-1),1);assert.equal(b.at(-1),1)
})
test('A partial batch reports failures separately and never publishes an unavailable source',async()=>{
 const events=[],m={a:{bytes:10},b:{bytes:30}}
 const result=await collectArtwork(m,async(key,progress)=>{progress(.5);if(key==='b')throw Error('offline');return '/art/a'},event=>events.push(event))
 assert.deepEqual(result,{images:{a:'/art/a'},failed:['b']});assert.equal(events.some(e=>e.key==='b' && e.status==='ready'),false)
 assert.equal(events.find(e=>e.key==='a' && e.status==='ready').src,'/art/a')
})
test('An unresponsive image decoder times out, releases the shared request and remains retryable',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const f=fixture(),original=f.api.getImageInfo;f.api.getImageInfo=()=>{}
 const waiting=f.cache.load('sprites');await new Promise(setImmediate);t.mock.timers.tick(12000);await assert.rejects(waiting,/timed out/)
 f.api.getImageInfo=original;assert.equal(await f.cache.load('sprites'),'/public-art/sprites-sha.png')
})

test('Concurrent image requests share one download and validate/save before reuse', async()=>{
 const f=fixture(), paths=await Promise.all([f.cache.load('sprites'),f.cache.load('sprites')])
 assert.deepEqual(paths,['/public-art/sprites-sha.png','/public-art/sprites-sha.png'])
 assert.equal(f.downloads.length,1)
 assert.equal(f.downloads[0].url,'https://health.linkwise.site/app-assets/herb-garden/sprites-sha.png')
 assert.equal(f.downloads[0].timeout,60000)
 assert.equal(f.downloads[0].header,undefined)
 f.state.network=false
 assert.equal(await f.cache.load('sprites'),paths[0])
 assert.equal(f.downloads.length,1)
})

test('First-use network failure remains retryable and never creates a saved image',async()=>{
 const f=fixture(); f.state.network=false
 await assert.rejects(f.cache.load('sprites'))
 assert.equal(f.files.size,0)
 f.state.network=true
 assert.equal(await f.cache.load('sprites'),'/public-art/sprites-sha.png')
})

test('HTTP errors and wrong sizes/dimensions/formats cannot poison the offline cache',async()=>{
 for(const bad of [{status:404},{size:122},{width:767},{type:'webp'}]) {
  const f=fixture(); Object.assign(f.state,bad)
  await assert.rejects(f.cache.load('sprites'))
  assert.equal(f.files.has('/public-art/sprites-sha.png'),false)
 }
})

test('A corrupt saved image is replaced, and quota failure retains valid temporary HD art',async()=>{
 const f=fixture(); f.files.set('/public-art/sprites-sha.png',{size:122,width:768,type:'png'})
 f.state.quota=true
 assert.equal(await f.cache.load('sprites'),'/tmp/download')
 assert.equal(f.files.get('/tmp/download').size,123)
})

test('Decode-error invalidation removes only its own public art; no game/user files',async()=>{
 const f=fixture(); await f.cache.load('sprites')
 f.files.set('/public-art/game-save.json',{state:'keep'})
 f.cache.invalidate('sprites'); f.cache.invalidate('../game-save.json')
 assert.deepEqual(f.removals,['/public-art/sprites-sha.png'])
 assert.equal(f.files.has('/public-art/game-save.json'),true)
 assert.equal(await f.cache.load('sprites'),'/public-art/sprites-sha.png')
 assert.equal(f.downloads.length,2)
 await assert.rejects(f.cache.load('unknown'))
})
