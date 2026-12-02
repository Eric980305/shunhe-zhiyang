import { SOUND_VERSION, SOUND_RATE, gardenSoundPcm, gardenSoundWav } from './garden-sound-pcm.js'

export const SOUND_VOLUME = .3
const safe = action => {try{return action()}catch{return false}}
const resolved = value => Promise.resolve(value).catch(()=>false)

export function cueForConfirmedAction(action,result,receipt) {
 if(!action || !result?.state || !Number.isSafeInteger(result.state.revision))return null
 if(['harvest','harvest_all'].includes(action.type))return 'harvest'
 if(['collect','collect_all','fulfill_order','claim_flowers'].includes(action.type))return 'reward'
 return ['upgrade','upgrade_pharmacy'].includes(action.type)&&receipt?.entries?.length?'reward':null
}

export function createGardenSoundPlayer(adapter,{enabled=true,clock=()=>Date.now()}={}) {
 let active=true,disposed=false,generation=0,ready=null,unlocked=Promise.resolve(true)
 const heard=new Set()
 const preload=()=>{
  if(disposed)return Promise.resolve(false)
  if(!ready)ready=resolved(safe(()=>adapter.prepare()))
  return ready
 }
 return {
  preload,
  prime(){if(disposed||!active||!enabled)return;preload();unlocked=resolved(safe(()=>adapter.unlock?.()))},
  async play(kind,id){
   if(disposed||!active||!enabled||!['harvest','reward'].includes(kind)||!id||heard.has(id))return false
   heard.add(id);if(heard.size>64)heard.delete(heard.values().next().value)
   const turn=generation,at=clock()
   if(await preload()===false || await unlocked===false || disposed||!active||!enabled||turn!==generation||clock()-at>900)return false
   safe(()=>adapter.stop()) // Replace the previous short cue; never stack them.
   return resolved(safe(()=>adapter.play(kind)))
  },
  setEnabled(value){enabled=!!value;if(!enabled){generation++;safe(()=>adapter.stop());resolved(safe(()=>adapter.suspend?.()))}},
  pause(){active=false;generation++;safe(()=>adapter.stop());resolved(safe(()=>adapter.suspend?.()))},
  resume(){if(!disposed){active=true;preload()}},
  destroy(){if(disposed)return;disposed=true;active=false;generation++;safe(()=>adapter.stop());safe(()=>adapter.destroy())}
 }
}

export function createNativeSoundAdapter(api,sources) {
 const contexts={};let disposed=false
 return {
  async prepare(){
   const paths=await sources();if(disposed)return false
   if(!api?.createInnerAudioContext)return false
   for(const kind of ['harvest','reward']){
    if(disposed)return false
    const audio=api.createInnerAudioContext();contexts[kind]=audio
    audio.autoplay=false;audio.loop=false;audio.volume=SOUND_VOLUME
    // Both platforms default to obeying mute. App 5.24 exposes this flag as
    // getter-only: writing it aborts initialization before src is assigned.
    audio.src=paths[kind]
    if('sessionCategory' in audio)audio.sessionCategory='ambient' // App only.
    audio.onError?.(()=>{}) // Audio must never become a game/save error.
   }
   return true
  },
  play(kind){if(disposed||!contexts[kind])return false;contexts[kind].play();return true},
  stop(){for(const audio of Object.values(contexts))safe(()=>audio.stop())},
  destroy(){disposed=true;for(const audio of Object.values(contexts))safe(()=>audio.destroy());for(const key of Object.keys(contexts))delete contexts[key]}
 }
}

export async function miniProgramSoundPaths(filesystem,directory) {
 if(!filesystem||!directory)throw Error('Garden sound sandbox unavailable')
 const paths={}
 for(const kind of ['harvest','reward']){
  const filePath=directory+'/herb-garden-sfx-v'+SOUND_VERSION+'-'+kind+'.wav'
  // These two tiny owned files are rebuilt, so an interrupted older write
  // cannot leave a permanently broken cached clip. No player save is touched.
  await new Promise((resolve,reject)=>filesystem.writeFile({filePath,data:gardenSoundWav(kind),success:resolve,fail:reject}))
  paths[kind]=filePath
 }
 return paths
}

export function createWebSoundAdapter(contextFactory) {
 let context=null,disposed=false,source=null
 const buffers={}
 const stop=()=>{if(source){safe(()=>source.stop());safe(()=>source.disconnect());source=null}}
 return {
  prepare(){
   if(disposed)return false
   context=contextFactory()
   for(const kind of ['harvest','reward']){
    const pcm=gardenSoundPcm(kind),buffer=context.createBuffer(1,pcm.length,SOUND_RATE)
    buffer.getChannelData(0).set(pcm);buffers[kind]=buffer
   }
   return true
  },
  unlock(){return context?.state==='suspended'?context.resume():true},
  play(kind){
   if(disposed||!context||context.state!=='running'||!buffers[kind])return false
   stop();source=context.createBufferSource();source.buffer=buffers[kind]
   const gain=context.createGain();gain.gain.value=SOUND_VOLUME;source.connect(gain);gain.connect(context.destination)
   const playing=source;playing.onended=()=>{safe(()=>playing.disconnect());safe(()=>gain.disconnect());if(source===playing)source=null}
   playing.start();return true
  },
  stop,
  suspend(){return context&&context.state!=='closed'?context.suspend():true},
  destroy(){disposed=true;stop();if(context)resolved(safe(()=>context.close()));context=null}
 }
}
