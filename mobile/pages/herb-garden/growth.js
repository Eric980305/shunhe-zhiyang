import { CROPS, RECIPES, RAW_ITEMS } from './catalog.js'
import { GROWTH_RULES } from './growth-rules.js'
import { ORDER_RULES } from './order-rules.js'
export { GROWTH_RULES }
const clone = value => JSON.parse(JSON.stringify(value))
const unique = values => [...new Set(values)].sort()
const itemMap = new Map([...CROPS, ...RECIPES,...RAW_ITEMS].map(item => [item.id, item]))
export function herbUnlocked(item, state, seen = new Set()) {
 if (!item) return false
 const ingredients = item.ingredients || item.recipe
 if (ingredients) {
  if ((item.unlock > state.level && !state.growth?.learned?.includes(item.herbId)) || seen.has(item.id)) return false
  const next = new Set([...seen, item.id])
  return Object.keys(ingredients).every(id => herbUnlocked(itemMap.get(id), state, next))
 }
 return item.unlock <= state.level || Boolean(state.growth?.learned?.includes(item.herbId || item.id))
}
export const effectiveUnlocks = state => CROPS.filter(item => herbUnlocked(item, state)).map(item => item.id).sort()
export const rarityName = (value, english = false) => ({ common: english ? 'Common' : '普通', rare: english ? 'Rare' : '稀有', epic: english ? 'Epic' : '史诗' })[value] || (english ? 'Common' : '普通')
export function badgeProgress(state, badge) {
 const growth = state.growth || {}
 if (badge.kind === 'level') return state.level
 if (badge.kind === 'learned') return growth.learned?.length || 0
 if (badge.kind === 'harvest') return Object.values(growth.harvests || {}).filter(amount => amount > 0).length
 if (badge.kind === 'delivery') return state.fulfilled || 0
 if (badge.kind === 'herb') return growth.harvests?.[badge.target] || 0
 if (badge.kind === 'order') return growth.deliveries?.[badge.target] || 0
 if (badge.kind === 'rarity_harvest') return CROPS.filter(item=>item.rarity===badge.target && (growth.harvests?.[item.id] || 0)>0).length
 if (badge.kind === 'rarity_delivery') return ORDER_RULES.templates.filter(item=>item.rarity===badge.target).reduce((sum,item)=>sum+(growth.deliveries?.[item.id] || 0),0)
 return 0
}
export function awardBadges(state, now) {
 const growth = state.growth
 // Retired definitions describe retained awards, not additional new goals.
 for (const badge of GROWTH_RULES.badges) if (GROWTH_RULES.badges.filter(b=>b.kind===badge.kind && b.rank<badge.rank).every(b=>Object.prototype.hasOwnProperty.call(growth.badges,b.id)) && badgeProgress(state, badge) >= badge.threshold && !Object.prototype.hasOwnProperty.call(growth.badges, badge.id)) growth.badges[badge.id] = now
 if (growth.badgeHidden) growth.selectedBadge = ''
 else if (!Object.prototype.hasOwnProperty.call(growth.badges, growth.selectedBadge)) growth.selectedBadge = GROWTH_RULES.badges.filter(badge => Object.prototype.hasOwnProperty.call(growth.badges, badge.id)).slice(-1)[0]?.id || ''
}
export function ensureGrowth(state, now = Date.now()) {
 if (!state.growth || typeof state.growth !== 'object' || Array.isArray(state.growth)) state.growth = {
  version: 1, startedAt: now, learned: [], harvests: {}, deliveries: {}, badges: {}, selectedBadge: '',
  notifiedUnlocks: [], notificationCandidates: [], pendingNotice: null, visitId: '', visits: [],
  rewardedUnlocks: CROPS.filter(item => item.unlock <= state.level).map(item => item.id).sort(),
  lastDeparture: { at: 0, unlocked: CROPS.filter(item => item.unlock <= state.level).map(item => item.id).sort() }
 }
 const growth = state.growth
 for (const key of ['learned','notifiedUnlocks','notificationCandidates','rewardedUnlocks','visits']) if (!Array.isArray(growth[key])) growth[key] = []
 for (const key of ['harvests','deliveries','badges']) if (!growth[key] || typeof growth[key] !== 'object' || Array.isArray(growth[key])) growth[key] = {}
 growth.pendingNotice ||= null; growth.selectedBadge ||= ''; growth.visitId ||= ''
 growth.lastDeparture ||= { at: 0, unlocked: effectiveUnlocks(state) }
 awardBadges(state, now)
 return growth
}
export function recordHarvest(state, id, amount) { if (amount > 0) state.growth.harvests[id] = (state.growth.harvests[id] || 0) + amount }
export function recordDelivery(state, id) {
 const legacy = ['gather-mint','elder-chrys','pharmacy-hawthorn','patient-sweat','patient-thirst','patient-fatigue']
 if (id.startsWith('legacy-')) id = legacy[Number(id.split('-').pop())] || id
 state.growth.deliveries[id] = (state.growth.deliveries[id] || 0) + 1
}
export function enterGarden(state, collected, visitId, now, noticeId) {
 const growth = ensureGrowth(state, now), before = new Set(growth.lastDeparture.unlocked), previous = new Set(effectiveUnlocks(state))
 const valid = collected.filter(id => CROPS.some(crop => crop.id === id))
 growth.learned = unique([...growth.learned, ...valid])
 const changes = effectiveUnlocks(state).filter(id => !before.has(id) && !previous.has(id) && growth.learned.includes(id))
 growth.notificationCandidates = unique([...growth.notificationCandidates, ...changes])
 const unseen = growth.notificationCandidates.filter(id => !growth.notifiedUnlocks.includes(id))
 if (!growth.pendingNotice && unseen.length) growth.pendingNotice = { id: noticeId, herbs: unseen, createdAt: now, since: growth.lastDeparture.at }
 if (!growth.visits.includes(visitId)) { growth.visitId = visitId; growth.visits = [...growth.visits, visitId].slice(-32) }
 awardBadges(state, now)
 return clone(growth.pendingNotice)
}
export function acknowledgeNotice(state, id) {
 const growth = state.growth, pending = growth?.pendingNotice
 if (!pending || pending.id !== id) return false
 growth.notifiedUnlocks = unique([...growth.notifiedUnlocks, ...pending.herbs]); growth.pendingNotice = null
 return true
}
export function leaveGarden(state, visitId, now) {
 if (!visitId || state.growth.visitId !== visitId) return false
 state.growth.lastDeparture = { at: now, unlocked: effectiveUnlocks(state) }
 return true
}
export function levelGift(state, crop) {
 const growth = state.growth
 if (growth.rewardedUnlocks.includes(crop.id)) return null
 growth.rewardedUnlocks.push(crop.id)
 if (growth.learned.includes(crop.id)) {
  const value = crop.seedPrice * 3, ingots = Math.floor(value / GROWTH_RULES.exchangeCoins), coins = value % GROWTH_RULES.exchangeCoins
  state.ingots = (state.ingots || 0) + ingots; state.coins += coins
  return { herb: crop.id, compensated: true, ingots, coins, value }
 }
 const bag = crop.acquisition === 'source' ? state.items : state.seeds
 const id=crop.id
 bag[id] = (bag[id] || 0) + 3
 return { herb: crop.id, compensated: false, count: 3 }
}
export const allBadges = () => [...GROWTH_RULES.badges,...(GROWTH_RULES.legacyBadges || [])]
export const selectedBadge = state => allBadges().find(badge => badge.id === state.growth?.selectedBadge && Object.prototype.hasOwnProperty.call(state.growth?.badges || {}, badge.id)) || null
export const buildingTier = level => GROWTH_RULES.tiers.find(tier => level >= tier.min && level <= tier.max) || GROWTH_RULES.tiers[0]
