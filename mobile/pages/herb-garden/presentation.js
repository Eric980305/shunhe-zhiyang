import { jobWork } from './workshop.js'
import { herbUnlocked } from './growth.js'

// The same progression order is used by the bag, shop and both workshop pickers.
export function sortByUnlockedValue(items, stateOrLevel, priceField = 'price', learned = []) {
 const state = typeof stateOrLevel === 'object' ? stateOrLevel : { level: stateOrLevel, growth: { learned } }
 return items.map((item, index) => ({ item, index, open: herbUnlocked(item, state) })).sort((a, b) => {
  if (a.open !== b.open) return a.open ? -1 : 1
  const direction = a.open ? -1 : 1
  return direction * (a.item.unlock - b.item.unlock) || direction * ((a.item[priceField] || 0) - (b.item[priceField] || 0)) || a.index - b.index
 }).map(entry => entry.item)
}
export const sortByUnlockLevel = (items, stateOrLevel, learned = []) => sortByUnlockedValue(items, stateOrLevel, 'price', learned)

export function jobProgress(job, now) {
 const duration = job.seconds * 1000 * job.count
 if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(job.startedAt) || !Number.isFinite(now)) return 0
 return Math.min(1, Math.max(0, jobWork(job, now) / job.count)) * 100
}
