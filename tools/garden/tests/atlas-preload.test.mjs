import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import vm from 'node:vm'
import {ATLAS_ARTWORK,ATLAS_ENGLISH_ARTWORK,ATLAS_ARTWORK_KEYS,atlasArtworkKey} from '../../../mobile/pages/herb-garden/atlas-artwork.js'
import {ENTRY_ARTWORK_KEYS} from '../../../mobile/pages/herb-garden/garden-entry.js'
import {createArtworkCache,collectArtwork} from '../../../mobile/pages/herb-garden/artwork-cache.js'
import {garden} from './garden-fixture.mjs'
const art=new URL('../../../mobile/pages/herb-garden/',import.meta.url)

test('every active crop/product atlas and both building languages identify immutable original image bytes',()=>{
 const sheetMap=JSON.parse(fs.readFileSync(new URL('../server/building-art.json',import.meta.url)))
 for(const [key,spec] of [...Object.entries(ATLAS_ARTWORK),...Object.entries(ATLAS_ENGLISH_ARTWORK)]){
  const bytes=fs.readFileSync(new URL('assets/'+spec.file,art))
  assert.equal(bytes.length,spec.bytes,key);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),spec.sha256,key)
  assert.equal(bytes.readUInt32BE(16),spec.width);assert.equal(bytes.readUInt32BE(20),spec.height)
  assert.equal(sheetMap[spec.filename],'assets/'+spec.file)
  assert.equal(atlasArtworkKey(spec.url),key);assert.ok(ENTRY_ARTWORK_KEYS.includes(key))
 }
 assert.equal(ATLAS_ARTWORK_KEYS.length,17)
})

function phone(manifest,{quota=false}={}){
 const files=new Map(),calls=[];let active=0,peak=0
 const specs=new Map(Object.values(manifest).map(x=>[x.url,x]))
 const api={getImageInfo({src,success,fail}){queueMicrotask(()=>files.has(src)?success(files.get(src)):fail(Error('Missing')))},downloadFile(options){
  calls.push(options.url);active++;peak=Math.max(peak,active)
  const src='/tmp/public-'+calls.length,spec=specs.get(options.url)
  setImmediate(()=>{active--;files.set(src,{size:spec.bytes,width:spec.width,height:spec.height,type:spec.type});options.success({statusCode:200,tempFilePath:src})})
 }}
 const filesystem={statSync(path){if(!files.has(path))throw Error('Missing');return {size:files.get(path).size}},copyFileSync(src,dest){if(quota)throw Error('Quota');files.set(dest,{...files.get(src)})},unlinkSync(path){files.delete(path)}}
 const cache=createArtworkCache({api,filesystem,directory:'/public-art',manifest,origin:'https://health.linkwise.site/app-assets/herb-garden',retryDelay:async()=>{}})
 return {cache,calls,files,get peak(){return peak}}
}

test('cold entry fetches all17 atlases with bounded concurrency, then panels and later entries reuse validated paths',async()=>{
 for(const quota of [false,true]){
  const p=phone(ATLAS_ARTWORK,{quota});const first=await collectArtwork(ATLAS_ARTWORK,(key,progress)=>p.cache.load(key,progress))
  assert.deepEqual(first.failed,[]);assert.equal(p.calls.length,17);assert.ok(p.peak<=3)
  assert.ok(p.calls.every(url=>url.startsWith('https://health.linkwise.site/api/v1/herb-garden/art/')))
  const warm=await collectArtwork(ATLAS_ARTWORK,(key,progress)=>p.cache.load(key,progress))
  assert.equal(p.calls.length,17);assert.deepEqual(warm.images,first.images)
  const f=garden();Object.assign(f.state.artwork,first.images);const provider=f.definition.provide.call(f.state)
  for(const spec of Object.values(ATLAS_ARTWORK))assert.equal(provider.gardenArtworkSource(spec.url),first.images[atlasArtworkKey(spec.url)])
  if(!quota){const file=first.images.atlasHerbs2;p.files.get(file).size--;await p.cache.load('atlasHerbs2');assert.equal(p.calls.length,18,'only the corrupt atlas downloads again')}
 }
})

test('garden stays covered until the last atlas is downloaded and rendered, and a panel error retries its own atlas',t=>{
 const f=garden(undefined,{booted:false}),v=f.state;v.visible=true;t.after(()=>v.disposeEntry())
 const provider=f.definition.provide.call(v),last='atlasPreparedCases';v.finishEntryData()
 for(const key of ENTRY_ARTWORK_KEYS.filter(k=>k!==last)){
  v.acceptEntryArtwork({key,src:'/cache/'+key,status:'ready',progress:1},v.entry.assetToken)
  v.decodedEntryImage(key,v.artwork[key],v.entry.assetToken)
 }
 assert.equal(provider.gardenArtworkSource(ATLAS_ARTWORK[last].url),'')
 assert.equal(v.entryReady,false);assert.ok(v.entryPercent<100)
 v.acceptEntryArtwork({key:last,src:'/cache/'+last,status:'ready',progress:1},v.entry.assetToken)
 assert.equal(v.entryReady,false,'download completion alone must not reveal the garden')
 v.decodedEntryImage(last,v.artwork[last],v.entry.assetToken);v.decodedEntryScene(v.sceneImage,v.entry.renderToken)
 assert.equal(v.entryReady,true);assert.equal(v.entryPercent,100)
 assert.equal(provider.gardenArtworkError(ATLAS_ARTWORK[last].url),true)
 assert.equal(v.entryReady,false);assert.equal(v.artwork[last],'');assert.deepEqual(f.invalidated,[last])
 assert.equal(v.artwork.atlasHerbs1,'/cache/atlasHerbs1')
})

test('the actual atlas renderer resolves the entry cache and reports failures without falling back to another image',()=>{
 const f=garden(),provider=f.definition.provide.call(f.state)
 const source=fs.readFileSync(new URL('GardenArtCell.vue',art),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
 const context={};vm.runInNewContext(source.replace('export default','definition='),context)
 const cell={...provider,frame:{src:ATLAS_ARTWORK.atlasHerbs1.url},failed:false,$emit(){throw Error('Managed atlas must retry its own source')}}
 assert.equal(context.definition.computed.imageSource.call(cell),'')
 f.state.artwork.atlasHerbs1='/cache/verified-herb-atlas.png'
 assert.equal(context.definition.computed.imageSource.call(cell),'/cache/verified-herb-atlas.png')
 context.definition.methods.imageError.call(cell);assert.equal(cell.failed,true);assert.deepEqual(f.invalidated,['atlasHerbs1'])
 f.state.disposeEntry()
})
