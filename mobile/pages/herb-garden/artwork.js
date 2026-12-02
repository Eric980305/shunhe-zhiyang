import manifest from './artwork-manifest.json'
import {CLINIC_ARTWORK_KEYS,CLINIC_ARTWORK_META} from './clinic-artwork.js'
import englishManifest from './artwork-en-manifest.json'
import { ATLAS_ARTWORK, ATLAS_ENGLISH_ARTWORK, ATLAS_ARTWORK_KEYS } from './atlas-artwork.js'
import { createArtworkCache, collectArtwork } from './artwork-cache.js'
import { recordFromPairs } from './runtime-compat.js'
const completeManifest = { ...manifest, ...ATLAS_ARTWORK, ...CLINIC_ARTWORK_META }
export const ARTWORK_BYTES = recordFromPairs(Object.entries(completeManifest).map(([key,spec])=>[key,spec.bytes]))
export const INITIAL_ARTWORK = { ...recordFromPairs(CLINIC_ARTWORK_KEYS.map(key=>[key,''])), scene: '', sprites: '', world: '', icons: '', ground: '', pharmacyPanels: '', pharmacyControls: '', materials: '', tiers: '', visitors: '', decorationsFront: '', decorationsBack: '', peachBlossom: '', ...recordFromPairs(ATLAS_ARTWORK_KEYS.map(key=>[key,''])) }
// #ifndef MP-WEIXIN
import { LOCAL_ATLAS_ARTWORK, ENGLISH_ATLAS_BUILDINGS } from './atlas-local-artwork.js'
import { LOCAL_CLINIC_ARTWORK } from './clinic-local-artwork.js'
import scene from './assets/garden.jpg'
import sprites from './assets/sprites.png'
import world from './assets/world.jpg'
import englishWorld from './assets/world-en.jpg'
import icons from './assets/icons.png'
import ground from './assets/ground.jpg'
import pharmacyPanels from './assets/pharmacy-panels.png'
import pharmacyControls from './assets/pharmacy-controls.png'
import materials from './assets/building-materials.png'
import tiers from './assets/garden-tiers.png'
import visitors from './assets/clinic-visitors.png'
import decorationsFront from './assets/decorations-front-v2.png'
import decorationsBack from './assets/decorations-back-v2.png'
import peachBlossom from './assets/peach-blossom.png'
INITIAL_ARTWORK.scene = scene
INITIAL_ARTWORK.sprites = sprites
INITIAL_ARTWORK.world = world
INITIAL_ARTWORK.icons = icons
INITIAL_ARTWORK.ground = ground
INITIAL_ARTWORK.pharmacyPanels = pharmacyPanels
INITIAL_ARTWORK.pharmacyControls = pharmacyControls
INITIAL_ARTWORK.materials = materials
INITIAL_ARTWORK.tiers = tiers
INITIAL_ARTWORK.visitors = visitors
INITIAL_ARTWORK.decorationsFront = decorationsFront
INITIAL_ARTWORK.decorationsBack = decorationsBack
INITIAL_ARTWORK.peachBlossom = peachBlossom
Object.assign(INITIAL_ARTWORK,LOCAL_ATLAS_ARTWORK,LOCAL_CLINIC_ARTWORK)
// #endif

// #ifdef MP-WEIXIN
const caches = {}
function publicArtCache(language) {
 const key = language === 'en-US' ? 'en-US' : 'zh-CN'
 if (!caches[key]) caches[key] = createArtworkCache({ api: uni, filesystem: uni.getFileSystemManager(), directory: wx.env.USER_DATA_PATH, manifest: key === 'en-US' ? { ...completeManifest, ...englishManifest, ...ATLAS_ENGLISH_ARTWORK } : completeManifest, origin: 'https://health.linkwise.site/app-assets/herb-garden' })
 return caches[key]
}
// #endif

export async function loadGardenArtwork(onProgress, language = 'zh-CN', keys = null, request) {
 const edition = language === 'en-US' ? { ...completeManifest, ...englishManifest, ...ATLAS_ENGLISH_ARTWORK } : completeManifest
 const selected = keys ? recordFromPairs(keys.filter(key=>edition[key]).map(key=>[key,edition[key]])) : edition
 // #ifdef MP-WEIXIN
 return collectArtwork(selected,(key,progress)=>publicArtCache(language).load(key,progress,request),onProgress,request)
 // #endif
 // #ifndef MP-WEIXIN
 return collectArtwork(selected,async key=>language === 'en-US' && key === 'world' ? englishWorld : language === 'en-US' && key === 'atlasBuildingSkins' ? ENGLISH_ATLAS_BUILDINGS : INITIAL_ARTWORK[key],onProgress,request)
 // #endif
}

export function invalidateGardenArtwork(key, language = 'zh-CN') {
 // #ifdef MP-WEIXIN
 publicArtCache(language).invalidate(key)
 // #endif
}
