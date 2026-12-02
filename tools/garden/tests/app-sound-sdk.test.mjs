import assert from 'node:assert/strict'
import test from 'node:test'
import { appAudioSdk } from './app-audio-sdk.mjs'
import { createNativeSoundAdapter, createGardenSoundPlayer } from '../../../mobile/pages/herb-garden/garden-sound-player.js'

test('Pinned Android SDK initializes both sounds and reaches the real Uni playback operation',async()=>{
 const sdk=appAudioSdk(),inspect=sdk.api.createInnerAudioContext()
 assert.equal(Object.getOwnPropertyDescriptor(inspect,'obeyMuteSwitch').set,undefined)
 assert.equal(inspect.obeyMuteSwitch,true);inspect.destroy();sdk.native.length=0
 const adapter=createNativeSoundAdapter(sdk.api,async()=>({harvest:'/assets/harvest.wav',reward:'/assets/reward.wav'}))
 const player=createGardenSoundPlayer(adapter)
 try {
  assert.equal(await player.preload(),true,'App SDK initialization must not silently abort')
  assert.equal(sdk.native.length,2)
  assert.equal(sdk.native[0].styles.src,'file:///android_asset/apps/__UNI__E79D76D/www/assets/harvest.wav')
  assert.equal(await player.play('harvest','confirmed-harvest'),true)
  assert.equal(sdk.native[0].plays,1)
  assert.equal(await player.play('reward','confirmed-reward'),true)
  assert.equal(sdk.native[1].plays,1)
 } finally {player.destroy()}
 assert.ok(sdk.native.every(p=>p.closed))
})
