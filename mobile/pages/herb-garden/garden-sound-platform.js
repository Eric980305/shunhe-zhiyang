import { createGardenSoundPlayer, createNativeSoundAdapter, createWebSoundAdapter, miniProgramSoundPaths } from './garden-sound-player.js'
// #ifdef APP-PLUS
import harvestSound from './assets/sounds/garden-harvest-v1.wav'
import rewardSound from './assets/sounds/garden-reward-v1.wav'
// #endif

export function createGardenAudio(enabled) {
 let adapter
 // #ifdef APP-PLUS
 adapter=createNativeSoundAdapter(uni,async()=>({harvest:harvestSound,reward:rewardSound}))
 // #endif
 // #ifdef MP-WEIXIN
 adapter=createNativeSoundAdapter(uni,()=>miniProgramSoundPaths(wx.getFileSystemManager(),wx.env.USER_DATA_PATH))
 // #endif
 // #ifdef H5
 adapter=createWebSoundAdapter(()=>new (window.AudioContext||window.webkitAudioContext)())
 // #endif
 return createGardenSoundPlayer(adapter||{prepare:()=>false,stop(){},destroy(){}},{enabled})
}
