import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {ATLAS_ARTWORK} from '../../../mobile/pages/herb-garden/atlas-artwork.js'
import {CLINIC_ARTWORK_META} from '../../../mobile/pages/herb-garden/clinic-artwork.js'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const build=path.resolve(process.env.GARDEN_RENDER_BUILD || path.join(root,'mobile/unpackage/dist/build/mp-weixin'))

// Execute the real exported Mini Program modules in their own JS realm. Stub
// only framework registration and account I/O; keep game imports/data/hooks.
function miniRuntime({at=true,fromEntries=true,language='zh-CN',authenticated=true,artworkApi={}}={}){
 const registered=[],storage=new Map(),cache=new Map(),navigation=[]
 const accountState={user:authenticated?{id:'startup-account'}:null}
 const vendor={wx$1:{env:{USER_DATA_PATH:'/phone-public-art'}},reactive:state=>state,_export_sfc:(component,fields)=>Object.assign(component,Object.fromEntries(fields)),index:{showToast(){},switchTab:o=>navigation.push(o.url),getWindowInfo:()=>({windowWidth:390,windowHeight:844}),getStorageSync:key=>storage.get(key),setStorageSync:(key,value)=>storage.set(key,value),...artworkApi}}
 const context=vm.createContext({console,wx:{createPage:page=>registered.push(page),env:{USER_DATA_PATH:'/phone-public-art'}},getCurrentPages:()=>vm.runInContext('[{route:"pages/profile/profile"},{route:"pages/herb-garden/garden"}]',context),setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){}})
 if(!at)vm.runInContext('Array.prototype.at=undefined',context)
 if(!fromEntries)vm.runInContext('Object.fromEntries=undefined',context)
 function load(relative){
  const filename=path.resolve(build,relative)
  if(filename===path.join(build,'common/vendor.js'))return vendor
  if(filename===path.join(build,'common/i18n.js'))return {localeState:{current:language},tr:(zh,en)=>language==='en-US'?en:zh}
  if(filename===path.join(build,'common/api.js'))return {accountState,createTurnId:()=> '00000000-0000-4000-8000-000000000001',downloadAvatar:async()=>'',restoreSession:async()=>{},request:async()=>{throw Error('No account request permitted')}}
  if(cache.has(filename))return cache.get(filename).exports
  const module={exports:{}};cache.set(filename,module)
  const code=fs.readFileSync(filename,'utf8')
  const execute=vm.runInContext('(function(require,module,exports){'+code+'\n})',context,{filename})
  execute(name=>load(path.relative(build,path.resolve(path.dirname(filename),name))),module,module.exports)
  return module.exports
 }
 function view(){
  const definition=registered[0];assert.ok(definition,'Garden page must register before the loading surface can render')
  const state=definition.data();state.$nextTick=callback=>callback()
  for(const [name,method] of Object.entries(Object.assign({},...(definition.mixins || []).map(m=>m.methods),definition.methods)))state[name]=method.bind(state)
  for(const [name,getter] of Object.entries(Object.assign({},...(definition.mixins || []).map(m=>m.computed),definition.computed)))Object.defineProperty(state,name,{get:()=>getter.call(state)})
  return {definition,state}
 }
 return {load,view,registered,navigation,storage,evaluate:code=>vm.runInContext(code,context)}
}

test('Clean authenticated Mini Program export reaches artwork after the session gate',async()=>{
 const r=miniRuntime();r.load('pages/herb-garden/garden.js');const {definition,state}=r.view()
 let started=false;state.loadArtwork=()=>{started=true};definition.onLoad.call(state)
 assert.equal(started,false);state.loadGame=async()=>{};await definition.onShow.call(state);assert.equal(started,true);assert.equal(state.returnToProfile,true)
})
test('English phone startup uses the existing host language and registers without modern Array/Object helpers',()=>{
 const r=miniRuntime({at:false,fromEntries:false,language:'en-US'});r.load('pages/herb-garden/garden.js')
 const {definition,state}=r.view();state.loadArtwork=()=>{};definition.onLoad.call(state)
 assert.equal(state.g('本草药园'),'Herb Garden');assert.equal(state.isGardenEnglish,true)
 assert.equal(state.g('正在加载中'),'Loading…');assert.equal(state.state.plots.length,12)
 assert.equal(state.g('已用20铜钱兑换1元宝'),'Exchanged 20 Coins for 1 Ingot')
})
test('Authenticated garden startup prepares loading without Object.fromEntries',async()=>{
 const r=miniRuntime({fromEntries:false})
 assert.doesNotThrow(()=>r.load('pages/herb-garden/garden.js'),'Unsupported API must not abort the whole game subpackage before Page registration')
 const {definition,state}=r.view();let started=false;state.loadArtwork=()=>{started=true}
 assert.doesNotThrow(()=>definition.onLoad.call(state));assert.equal(started,false);state.loadGame=async()=>{};await definition.onShow.call(state);assert.equal(started,true)
 assert.equal(state.state.plots.length,12);assert.equal(state.entryPercent,0)
})
test('Authenticated garden reaches image startup without Array.prototype.at',async()=>{
 const r=miniRuntime({at:false});r.load('pages/herb-garden/garden.js');const {definition,state}=r.view()
 let started=false;state.loadArtwork=()=>{started=true}
 assert.doesNotThrow(()=>definition.onLoad.call(state),'Phone-compatible stack lookup must not abort page initialization')
 assert.equal(started,false);state.loadGame=async()=>{};await definition.onShow.call(state);assert.equal(started,true);assert.equal(state.returnToProfile,true)
})
test('Existing ingot reward thresholds work without Array.prototype.at',()=>{
 const r=miniRuntime({at:false}),life=r.load('pages/herb-garden/garden-life.js')
 for(const [xp,ingots] of [[0,1],[29,1],[30,2],[44,2],[45,3],[55,3]])assert.equal(life.orderIngotReward({xp}),ingots)
})
test('A restricted phone runtime restores saves and validates existing rules without patching globals',()=>{
 const r=miniRuntime({at:false,fromEntries:false});r.load('pages/herb-garden/garden.js');const {definition,state}=r.view()
 state.loadArtwork=()=>{};definition.onLoad.call(state)
 const life=r.load('pages/herb-garden/garden-life.js'),pharmacy=r.load('pages/herb-garden/pharmacy-building.js'),model=r.load('pages/herb-garden/model.js')
 const before=JSON.stringify(state.state),restored=model.restoreGarden(JSON.parse(before),state.now)
 assert.equal(restored.plots.length,12);assert.equal(restored.coins,state.state.coins)
 assert.equal(life.matchesLifeRules(JSON.parse(JSON.stringify(r.load('pages/herb-garden/garden-life-rules.js').LIFE_RULES))),true)
 assert.equal(pharmacy.matchesPharmacyRules(JSON.parse(JSON.stringify(r.load('pages/herb-garden/pharmacy-rules.js').PHARMACY_RULES))),true)
 assert.equal(life.orderIngotReward({xp:45}),3)
 assert.equal(r.evaluate('typeof Object.fromEntries'), 'undefined')
 assert.equal(r.evaluate('typeof Array.prototype.at'), 'undefined')
 assert.equal(JSON.stringify(state.state),before)
})


test('Actual native anonymous startup redirects before artwork, local data or timers start',async()=>{
 const r=miniRuntime({authenticated:false,at:false,fromEntries:false});r.load('pages/herb-garden/garden.js');const {definition,state}=r.view()
 let started=0,loaded=0;state.loadArtwork=()=>{started++};state.loadGame=async()=>{loaded++}
 definition.onLoad.call(state);await definition.onShow.call(state)
 assert.equal(started,0);assert.equal(loaded,0);assert.equal(state.visible,false);assert.equal(r.storage.size,0)
 assert.deepEqual(r.navigation,['/pages/profile/profile'])
})

test('Actual phone export bounds every cold artwork download and reuses exact clinic images offline even when storage is full',async()=>{
 const manifest={...JSON.parse(fs.readFileSync(path.join(root,'mobile/pages/herb-garden/artwork-manifest.json'))),...ATLAS_ARTWORK,...CLINIC_ARTWORK_META}
 const byName=new Map(Object.values(manifest).map(v=>[v.filename,v])),files=new Map();let calls=0,active=0,peak=0,online=true
 const filesystem={statSync(file){if(!files.has(file))throw Error('Missing');return {size:files.get(file).bytes}},copyFileSync(){throw Error('Quota full')},unlinkSync(file){files.delete(file)}}
 const artworkApi={getFileSystemManager:()=>filesystem,getImageInfo({src,success,fail}){queueMicrotask(()=>{const file=files.get(src);if(file)success({width:file.width,height:file.height,type:file.type});else fail(Error('Decode'))})},downloadFile(options){
  calls++;active++;peak=Math.max(active,peak);const spec=byName.get(options.url.split('/').pop()),file='/tmp/native-art-'+calls
  queueMicrotask(()=>{active--;if(!online)return options.fail(Error('Offline'));if(!spec)return options.fail(Error('Unknown image'));files.set(file,spec);options.success({statusCode:200,tempFilePath:file})})
  return {onProgressUpdate(){}}
 }}
 const r=miniRuntime({artworkApi,at:false,fromEntries:false}),module=r.load('pages/herb-garden/artwork.js')
 for(const key of Object.keys(CLINIC_ARTWORK_META))assert.equal(module.INITIAL_ARTWORK[key],'','Entry waits for validated clinic art')
 const first=await module.loadGardenArtwork(()=>{},'zh-CN');assert.equal(first.failed.length,0);assert.equal(Object.keys(first.images).length,Object.keys(manifest).length)
 for(const key of Object.keys(CLINIC_ARTWORK_META))assert.ok(first.images[key].startsWith('/tmp/native-art-'),'Clinic art uses the existing validated cache')
 assert.equal(calls,Object.keys(manifest).length);assert.ok(peak<=3)
 online=false;const again=await module.loadGardenArtwork(()=>{},'zh-CN')
 assert.equal(again.failed.length,0);assert.equal(calls,Object.keys(manifest).length)
 for(const key of Object.keys(manifest))assert.equal(again.images[key],first.images[key])
 assert.equal(r.evaluate('typeof Object.fromEntries'),'undefined');assert.equal(r.evaluate('typeof Array.prototype.at'),'undefined')
})

test('Actual Mini Program entry waits offline, restarts once online and detaches its network observer',async()=>{
 let listener,removed,art=0,data=0
 const r=miniRuntime({at:false,fromEntries:false,artworkApi:{getNetworkType(o){o.success({networkType:'none'})},onNetworkStatusChange(fn){listener=fn},offNetworkStatusChange(fn){removed=fn}}})
 r.load('pages/herb-garden/garden.js');const {definition,state}=r.view()
 state.loadArtwork=()=>{art++};state.loadGame=async()=>{data++}
 definition.onLoad.call(state);await definition.onShow.call(state)
 assert.equal(state.entry.offline,true);assert.equal(art,0);assert.equal(data,0)
 listener({isConnected:true,networkType:'wifi'});listener({isConnected:true,networkType:'4g'});await new Promise(setImmediate)
 assert.equal(state.entry.offline,false);assert.equal(art,1);assert.equal(data,1)
 definition.onHide.call(state);assert.equal(removed,listener)
 listener({isConnected:false,networkType:'none'});listener({isConnected:true,networkType:'wifi'});await new Promise(setImmediate)
 assert.equal(art,1);assert.equal(data,1);state.disposeEntry()
})
