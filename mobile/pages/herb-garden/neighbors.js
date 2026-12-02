import { CROPS } from './catalog.js'
const cropFor = id => CROPS.find(crop => crop.id === id) || CROPS[0]

export const NEIGHBOR_RULES = { revision: 1, visit: 'garden-scene', theft: 'global-once-per-crop', units: 1, energy: 20 }
export const matchesNeighborRules = rules => !!rules && Object.keys(NEIGHBOR_RULES).every(key => rules[key] === NEIGHBOR_RULES[key])
export function cropState(plot, now) {
 if (!plot?.crop) return 'empty'
 const crop = cropFor(plot.crop)
 if (plot.stolen || plot.status === 'stolen' || plot.harvestLeft < crop.yield) return 'stolen'
 return now >= plot.readyAt ? 'mature' : 'growing'
}
export function canStealCrop(plot, now) {
 return cropState(plot, now) === 'mature' && plot.harvestLeft > Math.ceil(cropFor(plot.crop).yield * .8)
}
export function visitPlots(garden) {
 return Array.from({ length: 12 }, (_, index) => garden.plots.find(plot => plot.index === index) || { index, crop: null, plantedAt: 0, readyAt: 0, harvestLeft: 0, cropId: '' })
}
export function neighborSummary(garden, now) {
 const crops = garden.plots.filter(plot => plot.crop)
 const stealable = crops.filter(plot => canStealCrop(plot, now))
 const growing = crops.filter(plot => cropState(plot, now) === 'growing')
 const stolen = crops.filter(plot => cropState(plot, now) === 'stolen')
 return { crop: (stealable[0] || growing[0] || crops[0])?.crop || '', stealable: stealable.length, growing: growing.length, stolen: stolen.length }
}
export function nextNeighbor(gardens, currentId) {
 const unique = [...new Map(gardens.filter(garden => garden?.id).map(garden => [garden.id, garden])).values()]
 if (unique.length < 2 && unique[0]?.id === currentId) return null
 const index = unique.findIndex(garden => garden.id === currentId)
 return unique.length ? unique[(index + 1) % unique.length] : null
}
