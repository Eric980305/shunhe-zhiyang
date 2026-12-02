import fs from 'node:fs'
import { gardenCopyMixin, gardenLanguage } from '../../../mobile/pages/herb-garden/garden-i18n.js'
import { runInNewContext } from 'node:vm'
import * as catalog from '../../../mobile/pages/herb-garden/catalog.js'
import { atlasArtworkKey } from '../../../mobile/pages/herb-garden/atlas-artwork.js'
import * as orders from '../../../mobile/pages/herb-garden/orders.js'
import * as model from '../../../mobile/pages/herb-garden/model.js'
import * as layout from '../../../mobile/pages/herb-garden/layout.js'
import * as interactions from '../../../mobile/pages/herb-garden/interactions.js'
import * as scene from '../../../mobile/pages/herb-garden/scene.js'
import * as shop from '../../../mobile/pages/herb-garden/shop.js'
import * as presentation from '../../../mobile/pages/herb-garden/presentation.js'
import * as workshop from '../../../mobile/pages/herb-garden/workshop.js'
import { rewardSnapshot, rewardReceipt as createRewardReceipt } from '../../../mobile/pages/herb-garden/reward-receipt.js'
import { gardenSoundMethods } from '../../../mobile/pages/herb-garden/garden-sound-ui.js'
import * as building from '../../../mobile/pages/herb-garden/pharmacy-building.js'
import * as neighbors from '../../../mobile/pages/herb-garden/neighbors.js'
import * as progression from '../../../mobile/pages/herb-garden/progression.js'
import { visitMethods } from '../../../mobile/pages/herb-garden/visiting.js'
import * as growthModel from '../../../mobile/pages/herb-garden/growth.js'
import { GROWTH_RULES_SHA256 } from '../../../mobile/pages/herb-garden/growth-rules.js'
import * as studyStorage from '../../../mobile/common/clinic-workshop-storage.js'
import * as arrivalReceipts from '../../../mobile/pages/herb-garden/arrival-receipts.js'
import * as life from '../../../mobile/pages/herb-garden/garden-life.js'
import { lifeData, lifeComputed, lifeMethods } from '../../../mobile/pages/herb-garden/garden-life-ui.js'

import { entryData, entryComputed, entryMethods, ENTRY_ARTWORK_KEYS } from '../../../mobile/pages/herb-garden/garden-entry.js'

const now=1800000000000
const source=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/garden.vue',import.meta.url),'utf8')
export function garden(request = async () => { throw new Error('Synthetic connection unavailable') }, options={}) {
 let clock = now
 const storage=options.storage || new Map(),invalidated=[],navigation=[],toasts=[]
 const accountState={user: options.user === undefined ? {id:'fixture-account'} : options.user}
 const context = { atlasArtworkKey, ...growthModel, ...studyStorage, ...arrivalReceipts, GROWTH_RULES_SHA256, gardenCopyMixin, gardenLanguage, localeState: { current: options.language || 'zh-CN' }, ...catalog, ...model, ...orders, ...layout, ...interactions, ...scene, ...shop, ...presentation, ...workshop, ...building, ...neighbors, ...progression, ...life, lifeData, lifeComputed, lifeMethods, visitMethods,
  GardenBuildingSkin:{}, GardenBadge:{}, GardenAchievements:{}, GardenArrivalNotice:{}, GardenRarity:{}, GardenLoading:{}, GardenGuide:{}, entryData,entryComputed,entryMethods,ARTWORK_BYTES:Object.fromEntries(ENTRY_ARTWORK_KEYS.map(k=>[k,1])), loadGardenArtwork:options.loadArtwork || (async()=>({images:{},failed:[]})),invalidateGardenArtwork:key=>invalidated.push(key),restoreSession:options.restoreSession || (async()=>{}),setInterval:()=>1,clearInterval(){},
  GardenExchange:{}, GardenRecallDialog:{}, GardenDecoration:{}, GardenEditor:{}, GardenPeach:{}, GardenActionIcon:{},
  GardenRewardReceipt:{}, rewardSnapshot, createRewardReceipt, gardenSoundMethods, createGardenAudio:options.audioFactory || (()=>null),
  GardenOrders: {}, GardenClinicInterior: {}, GardenSprite: {}, GardenIcon: {}, GardenItemDetail: {}, GardenPharmacy: {}, GardenMaterial: {}, GardenTier: {}, GardenProgression: {}, INITIAL_ARTWORK: {}, accountState, guardGardenAccess() { if(accountState.user?.id)return true;toasts.push('sign-in');navigation.push('/pages/profile/profile');return false },
  uni: { getStorageSync(key){return storage.get(key)},setStorageSync(key,value){storage.set(key,value)}, getWindowInfo() { return { windowWidth:390, windowHeight:844 } },...options.networkApi }, window: { innerWidth:390, innerHeight:844 }, createTurnId: () => 'synthetic-command', request,
  Date: class extends Date { static now() { return clock } }
 }
 context.platformStudyStorage=context.uni
 const growthSource=fs.readFileSync(new URL('../../../mobile/pages/herb-garden/growth-ui.js',import.meta.url),'utf8')
 runInNewContext(growthSource.replace(/^import .*$/gm,'').replace(/^export const /gm,'var '),context)
 runInNewContext(source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '').replace('export default', 'definition ='), context)
 const definition = context.definition, state = definition.data()
 Object.assign(state, { $nextTick: callback => callback(), mode: 'local', owner: accountState.user?.id || '', now, state: model.freshGarden(now) })
 for (const [key, method] of Object.entries({ ...gardenCopyMixin.methods, ...context.growthMethods, ...definition.methods })) state[key] = method.bind(state)
 for (const [key, getter] of Object.entries({ ...gardenCopyMixin.computed, ...context.growthComputed, ...definition.computed })) Object.defineProperty(state, key, { get: () => getter.call(state) })
 state.commitEntryFrame=options.commitEntryFrame || (done=>done(true))
 state.measureGuideTarget=(selector,done)=>done({left:60,top:220,width:44,height:44})
 // Most interaction tests start after entry. Dedicated entry tests use booted:false.
 if(options.booted!==false){state.entry.revealed=true;state.entry.dataReady=true;state.tryRevealEntry=()=>{state.entry.revealed=state.entry.dataReady}}
 return { definition,storage,invalidated,navigation,toasts,state,locale:context.localeState, viewport: context.window, advance: ms => { clock += ms }, account: context.accountState, back: () => definition.onBackPress.call(state) }
}

