import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { gardenSoundPcm,gardenSoundWav,SOUND_RATE,SOUND_SECONDS } from '../../../mobile/pages/herb-garden/garden-sound-pcm.js'
import { createGardenSoundPlayer,createNativeSoundAdapter,createWebSoundAdapter,miniProgramSoundPaths,cueForConfirmedAction,SOUND_VOLUME } from '../../../mobile/pages/herb-garden/garden-sound-player.js'
import { SOUND_PREFERENCE } from '../../../mobile/pages/herb-garden/garden-sound-ui.js'
import { freshGarden,localAction } from '../../../mobile/pages/herb-garden/model.js'
import { PHARMACY_RULES } from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import { garden } from './garden-fixture.mjs'
const flush=()=>new Promise(setImmediate),now=1800000000000
function fake(overrides={}){
 const played=[],calls=[]
 const adapter={prepare(){calls.push('prepare');return true},unlock(){calls.push('unlock');return true},play(kind){played.push(kind);return true},stop(){calls.push('stop')},destroy(){calls.push('destroy')},...overrides}
 return {adapter,played,calls}
}
function pageWithSound(){
 const f=garden(),io=fake(),stored=new Map()
 f.state.setupGardenSound(enabled=>createGardenSoundPlayer(io.adapter,{enabled}),{getStorageSync:key=>stored.get(key),setStorageSync:(key,value)=>stored.set(key,value)})
 return {...f,...io,stored}
}

test('Both original cues have bounded, click-free PCM and exact App WAV counterparts',()=>{
 for(const kind of ['harvest','reward']){
  const pcm=gardenSoundPcm(kind),bytes=Buffer.from(gardenSoundWav(kind))
  assert.equal(pcm.length,Math.ceil(SOUND_RATE*SOUND_SECONDS[kind]));assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0)
  assert.ok(pcm.every(Number.isFinite));assert.ok(pcm.every(n=>Math.abs(n)<.85))
  assert.ok(Math.sqrt(pcm.reduce((n,x)=>n+x*x,0)/pcm.length)>.01)
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE')
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);assert.equal(bytes.readUInt16LE(22),1)
  assert.equal(bytes.readUInt32LE(24),SOUND_RATE);assert.equal(bytes.readUInt16LE(34),16)
  assert.equal(bytes.readUInt32LE(40),pcm.length*2)
  const asset=new URL('../../../mobile/pages/herb-garden/assets/sounds/garden-'+kind+'-v1.wav',import.meta.url)
  assert.deepEqual(fs.readFileSync(asset),bytes)
 }
 assert.notDeepEqual(gardenSoundPcm('harvest'),gardenSoundPcm('reward'))
})
test('Only confirmed harvests and reward actions select a cue; reward-free upgrades stay quiet',()=>{
 const result={state:{revision:1}},receipt={entries:[{count:30}]}
 for(const type of ['harvest','harvest_all'])assert.equal(cueForConfirmedAction({type},result),'harvest')
 for(const type of ['collect','collect_all','fulfill_order','claim_flowers'])assert.equal(cueForConfirmedAction({type},result),'reward')
 for(const type of ['upgrade','upgrade_pharmacy']){assert.equal(cueForConfirmedAction({type},result,null),null);assert.equal(cueForConfirmedAction({type},result,receipt),'reward')}
 for(const type of ['plant','buy','sell','use_tool','exchange_coins','refresh_orders'])assert.equal(cueForConfirmedAction({type},result,receipt),null)
 assert.equal(cueForConfirmedAction({type:'harvest'},null),null)
})
test('Preloading and a gesture unlock are silent; one confirmed command produces one cue',async()=>{
 const io=fake(),p=createGardenSoundPlayer(io.adapter)
 await p.preload();p.prime();assert.deepEqual(io.played,[])
 await Promise.all([p.play('reward','cmd1'),p.play('reward','cmd1')])
 assert.deepEqual(io.played,['reward']);assert.equal(io.calls.filter(x=>x==='prepare').length,1)
 await p.play('harvest','cmd2');assert.deepEqual(io.played,['reward','harvest'])
})
test('Muting, hiding, unloading and expired preparation cancel delayed sounds',async()=>{
 for(const action of ['mute','pause','destroy','expired']){
  let finish,time=0;const io=fake({prepare:()=>new Promise(resolve=>{finish=resolve})})
  const p=createGardenSoundPlayer(io.adapter,{clock:()=>time}),pending=p.play('reward','pending')
  if(action==='mute')p.setEnabled(false);if(action==='pause')p.pause();if(action==='destroy')p.destroy();if(action==='expired')time=901
  finish(true);assert.equal(await pending,false,action);assert.deepEqual(io.played,[])
  if(action==='destroy'){p.resume();assert.equal(await p.play('reward','later'),false)}
 }
})
test('Audio API exceptions and unavailable devices resolve safely without rejecting a game action',async()=>{
 for(const phase of ['prepare','play']){
  const io=fake({[phase](){throw Error('Unsupported audio')}}),p=createGardenSoundPlayer(io.adapter)
  assert.equal(await p.play('harvest','safe'),false)
  assert.doesNotThrow(()=>{p.pause();p.destroy()})
 }
})
test('Native contexts use gentle volume, system mute and ambient mode, without autoplay',async()=>{
 const contexts=[]
 const api={createInnerAudioContext(){const c={sessionCategory:'playback',get obeyMuteSwitch(){return true},playCount:0,stops:0,play(){this.playCount++},stop(){this.stops++},destroy(){this.destroyed=true},onError(fn){this.error=fn}};contexts.push(c);return c}}
 const a=createNativeSoundAdapter(api,async()=>({harvest:'/assets/harvest.wav',reward:'/assets/reward.wav'}))
 await a.prepare();assert.equal(contexts.length,2)
 for(const c of contexts){assert.equal(c.volume,SOUND_VOLUME);assert.equal(c.obeyMuteSwitch,true);assert.equal(c.sessionCategory,'ambient');assert.equal(c.autoplay,false);assert.equal(c.loop,false);assert.equal(c.playCount,0)}
 a.play('harvest');assert.equal(contexts[0].playCount,1);assert.equal(contexts[1].playCount,0)
 a.stop();a.destroy();assert.ok(contexts.every(c=>c.destroyed))
})
test('Mini Program audio never receives an App-only session category property',async()=>{
 const contexts=[]
 const api={createInnerAudioContext(){const c=Object.preventExtensions({autoplay:false,loop:false,volume:1,obeyMuteSwitch:true,src:'',play(){},stop(){},destroy(){},onError(){}});contexts.push(c);return c}}
 const a=createNativeSoundAdapter(api,async()=>({harvest:'wxfile://usr/harvest.wav',reward:'wxfile://usr/reward.wav'}))
 assert.equal(await a.prepare(),true);assert.ok(contexts.every(c=>!('sessionCategory' in c)))
})
test('Mini Program writes only its two owned WAVs, with the exact verified binary content',async()=>{
 const writes=[]
 const files={writeFile(options){writes.push(options);options.success({})}}
 const paths=await miniProgramSoundPaths(files,'wxfile://usr')
 assert.equal(writes.length,2)
 for(const kind of ['harvest','reward']){
  assert.equal(paths[kind],'wxfile://usr/herb-garden-sfx-v1-'+kind+'.wav')
  assert.deepEqual(Buffer.from(writes.find(x=>x.filePath===paths[kind]).data),Buffer.from(gardenSoundWav(kind)))
 }
})
test('Destroying while sandbox preparation is pending cannot leak native players',async()=>{
 let done,created=0
 const a=createNativeSoundAdapter({createInnerAudioContext(){created++}},()=>new Promise(resolve=>{done=resolve}))
 const pending=a.prepare();a.destroy();done({harvest:'one',reward:'two'})
 assert.equal(await pending,false);assert.equal(created,0)
})
test('Browser adapter resumes on the gesture, uses the same PCM, and closes every source',async()=>{
 const made=[]
 const context={state:'suspended',destination:{},resumes:0,createBuffer(channels,length,rate){assert.equal(channels,1);assert.equal(rate,SOUND_RATE);const data=new Float32Array(length);return {data,getChannelData:()=>data}},resume(){this.state='running';this.resumes++;return Promise.resolve()},suspend(){this.state='suspended';return Promise.resolve()},createBufferSource(){const node={connect(){},disconnect(){},start(){this.started=true},stop(){this.stopped=true}};made.push(node);return node},createGain(){return {gain:{value:0},connect(){},disconnect(){}}},close(){this.state='closed';return Promise.resolve()}}
 const a=createWebSoundAdapter(()=>context);assert.equal(a.prepare(),true);assert.equal(made.length,0)
 await a.unlock();assert.equal(context.resumes,1);assert.equal(a.play('reward'),true)
 assert.deepEqual(made[0].buffer.data,gardenSoundPcm('reward'))
 a.play('harvest');assert.equal(made[0].stopped,true)
 await a.suspend();assert.equal(context.state,'suspended');a.destroy();assert.equal(context.state,'closed')
})
test('Real harvest and Harvest All each sound once; failed or immature harvests stay silent',async()=>{
 for(const type of ['harvest','harvest_all']){
  const f=pageWithSound(),p=f.state
  p.state=freshGarden(now-30000)
  if(type==='harvest_all')p.state=localAction(p.state,{type:'plant',plot:1,item:'bohe'},now-30000).state
  assert.equal(await p.act({type,plot:0}),true);await flush();assert.deepEqual(f.played,['harvest'])
  assert.equal(await p.act({type,plot:0}),false);await flush();assert.deepEqual(f.played,['harvest'])
 }
 const f=pageWithSound();f.state.state=freshGarden(now)
 assert.equal(await f.state.act({type:'harvest',plot:0}),false);await flush();assert.deepEqual(f.played,[])
})
test('Confirmed collection chimes with the popup, but a reward-free Workshop upgrade does not',async()=>{
 const f=pageWithSound(),p=f.state
 p.state=localAction(Object.assign(freshGarden(now),{items:{raw_bohe:50}}),{type:'start_area',item:'bohe',count:2},now-30000).state
 assert.equal(await p.act({type:'collect_all'}),true);await flush();assert.equal(p.rewardReceipt.title,'恭喜获得');assert.deepEqual(f.played,['reward'])
 p.dismissRewardReceipt();p.state.pharmacy.materials={...PHARMACY_RULES.levels[1].cost}
 assert.equal(await p.upgradePharmacy(),true);await flush();assert.deepEqual(f.played,['reward'])
})
test('Network retry only sounds after a first confirmed acknowledgement, never during uncertainty',async()=>{
 const before=freshGarden(now-30000)
 const committed=localAction(before,{type:'harvest',plot:0},now),io=fake();let requests=0
 const f=garden(async()=>{if(++requests===1)throw Error('Response lost');return {...committed,replayed:true}}),p=f.state
 p.setupGardenSound(enabled=>createGardenSoundPlayer(io.adapter,{enabled}),{getStorageSync(){},setStorageSync(){}})
 f.account.user={id:'synthetic-sound-owner'};p.mode='online';p.visible=true;p.serverLandReady=true;p.state=before
 assert.equal(await p.act({type:'harvest',plot:0}),false);await flush();assert.deepEqual(io.played,[])
 await p.retryCommand();await flush();assert.deepEqual(io.played,['harvest'])
 await p.retryCommand();await flush();assert.deepEqual(io.played,['harvest'])
})
test('Sound setting persists only a device audio preference and muting cancels playback',async()=>{
 const f=pageWithSound(),p=f.state
 p.setSoundEnabled(false);assert.equal(f.stored.get(SOUND_PREFERENCE),false)
 assert.equal(f.stored.size,1)
 p.playActionSound({type:'collect_all'},{state:{revision:1}},null,'muted');await flush();assert.deepEqual(f.played,[])
 p.setSoundEnabled(true);await flush();assert.deepEqual(f.played,[])
 p.playActionSound({type:'collect_all'},{state:{revision:1}},null,'audible');await flush();assert.deepEqual(f.played,['reward'])
 const second=garden().state;second.setupGardenSound(enabled=>createGardenSoundPlayer(f.adapter,{enabled}),{getStorageSync:()=>false,setStorageSync(){}})
 assert.equal(second.soundEnabled,false)
})
test('A pending audio device cannot delay a successful resource action or its visible reward',async()=>{
 const f=garden(),p=f.state,io=fake({prepare:()=>new Promise(()=>{})})
 p.setupGardenSound(enabled=>createGardenSoundPlayer(io.adapter,{enabled}),{getStorageSync(){},setStorageSync(){}})
 p.state=localAction(Object.assign(freshGarden(now),{items:{raw_bohe:50}}),{type:'start_area',item:'bohe',count:1},now-30000).state
 assert.equal(await p.act({type:'collect_all'}),true)
 assert.equal(p.state.items.bohe,1);assert.ok(p.rewardReceipt);assert.deepEqual(io.played,[])
 p.destroyGardenSound()
})

test('Manual sound previews play both cues without changing game resources or preferences',async()=>{
 const f=pageWithSound(),p=f.state,before=JSON.stringify(p.state)
 p.visible=true;p.panel='manual'
 assert.equal(await p.previewGardenSound('harvest'),true)
 assert.equal(await p.previewGardenSound('reward'),true)
 assert.deepEqual(f.played,['harvest','reward'])
 assert.equal(JSON.stringify(p.state),before);assert.equal(f.stored.size,0)
 p.setSoundEnabled(false)
 assert.equal(await p.previewGardenSound('reward'),false)
 assert.deepEqual(f.played,['harvest','reward']);p.destroyGardenSound()
})
test('An explicitly requested unavailable preview shows a localized failure without affecting resources',async()=>{
 const f=garden(),p=f.state,toasts=[],before=JSON.stringify(p.state),io=fake({prepare:()=>false})
 p.visible=true;p.panel='manual'
 p.setupGardenSound(enabled=>createGardenSoundPlayer(io.adapter,{enabled}),{getStorageSync(){},setStorageSync(){},showToast:toast=>toasts.push(toast)})
 assert.equal(await p.previewGardenSound('harvest'),false)
 assert.equal(toasts.length,1);assert.equal(toasts[0].title,'音效暂时无法播放，请重试。')
 assert.equal(JSON.stringify(p.state),before);p.destroyGardenSound()
})
