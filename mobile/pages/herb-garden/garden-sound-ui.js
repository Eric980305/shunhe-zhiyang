import { cueForConfirmedAction } from './garden-sound-player.js'

export const SOUND_PREFERENCE = 'wellness_herb_garden_sound_v1'
const players=new WeakMap()
const safely=callback=>{try{return callback()}catch{return undefined}}
export const gardenSoundMethods={
 setupGardenSound(factory,api){
  this.destroyGardenSound()
  this.soundEnabled=safely(()=>api.getStorageSync(SOUND_PREFERENCE))!==false
  const player=safely(()=>factory(this.soundEnabled))
  if(player){players.set(this,{player,api});safely(()=>player.preload())}
 },
 primeGardenSound(){safely(()=>players.get(this)?.player.prime())},
 resumeGardenSound(){safely(()=>players.get(this)?.player.resume())},
 pauseGardenSound(){safely(()=>players.get(this)?.player.pause())},
 resetGardenSound(){this.pauseGardenSound();this.resumeGardenSound()},
 destroyGardenSound(){safely(()=>players.get(this)?.player.destroy());players.delete(this)},
 setSoundEnabled(value){
  this.soundEnabled=!!value
  const entry=players.get(this)
  safely(()=>entry?.player.setEnabled(this.soundEnabled))
  safely(()=>entry?.api.setStorageSync(SOUND_PREFERENCE,this.soundEnabled))
  if(this.soundEnabled)this.primeGardenSound()
 },
 playActionSound(action,result,receipt,id){
  const cue=cueForConfirmedAction(action,result,receipt)
  if(cue)safely(()=>players.get(this)?.player.play(cue,id)?.catch(()=>{}))
 },
 async previewGardenSound(kind){
  const entry=players.get(this)
  if(!this.soundEnabled||!entry||!['harvest','reward'].includes(kind))return false
  this.primeGardenSound()
  entry.previewCount=(entry.previewCount||0)+1
  try {
   const played=await entry.player.play(kind,'preview:'+entry.previewCount)
   if(!played&&this.visible&&this.panel==='manual')safely(()=>entry.api.showToast({title:this.g('音效暂时无法播放，请重试。'),icon:'none'}))
   return played
  } catch {return false}
 }
}
