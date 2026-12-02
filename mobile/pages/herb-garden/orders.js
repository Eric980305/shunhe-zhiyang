import { PATIENTS, itemFor } from './catalog.js'
import { ORDER_RULES } from './order-rules.js'
import { orderIngotReward } from './garden-life.js'
import { herbUnlocked, recordDelivery } from './growth.js'

export { ORDER_RULES } from './order-rules.js'
const copy = value => JSON.parse(JSON.stringify(value))
const integer = value => Number.isSafeInteger(value) && value >= 0
const canonical = value => JSON.stringify(value, (_, entry) => entry && !Array.isArray(entry) && typeof entry === 'object' ? Object.keys(entry).sort().reduce((result, key) => { result[key] = entry[key]; return result }, {}) : entry)
export const matchesOrderRules = rules => !!rules && canonical(rules) === canonical(ORDER_RULES)
export const visitorFor = id => ORDER_RULES.visitors.find(visitor => visitor.id === id) || ORDER_RULES.visitors[0]
export const orderLevel = offer => Math.max(...Object.keys(offer.needs).map(id => itemFor(id).unlock))
export const orderGeneration = state => state.clinicOrders?.active && integer(state.clinicOrders.generation) ? state.clinicOrders.generation : 0
function orderRarity(offer) {
 if (['common','rare','epic'].includes(offer.rarity)) return offer.rarity
 let id=offer.templateId || offer.id
 if (id?.startsWith('legacy-')) id=['gather-mint','elder-chrys','pharmacy-hawthorn','patient-sweat','patient-thirst','patient-fatigue'][Number(id.split('-')[1])]
 return ORDER_RULES.templates.find(template=>template.id===id)?.rarity || 'common'
}

function validOffer(offer) {
 return offer && typeof offer.id === 'string' && offer.id.length > 0 && offer.id.length <= 80 && typeof offer.templateId === 'string' && ORDER_RULES.visitors.some(visitor => visitor.id === offer.visitor) && ['name', 'text', 'note'].every(key => typeof offer[key] === 'string') && ['base', 'bonus', 'xp'].every(key => integer(offer[key])) && offer.needs && Object.keys(offer.needs).length > 0 && Object.entries(offer.needs).every(([id, count]) => itemFor(id) && integer(count) && count > 0 && count <= 30)
}

function quote(template, id) {
 return { id, templateId: template.id, visitor: template.visitor, name: template.name, text: template.text, note: template.note, needs: { ...template.needs }, base: Object.entries(template.needs).reduce((total, [id, count]) => total + itemFor(id).price * count, 0), bonus: template.bonus, xp: template.xp, rarity: orderRarity(template) }
}

export function currentOffers(state) {
 if (state.clinicOrders?.active) {
  const board = state.clinicOrders
  return integer(board.generation) && board.generation > 0 && Array.isArray(board.offers) && board.offers.length === 3 && board.offers.every(validOffer) && new Set(board.offers.map(offer => offer.id)).size === 3 ? copy(board.offers).map(offer=>({...offer,rarity:orderRarity(offer)})) : []
 }
 return [0, 1, 2].map(slot => {
  const counter = state.orders[slot], index = counter % PATIENTS.length, order = PATIENTS[index]
  return quote({ ...order, id: 'legacy-' + index, visitor: ORDER_RULES.legacyVisitors[index], needs: { [order.item]: order.count } }, 'legacy-' + slot + '-' + counter)
 })
}

export function orderRows(state, offers = currentOffers(state), host = state) {
 return offers.map(offer => {
  const needs = Object.entries(offer.needs).map(([id, needed]) => ({ item: itemFor(id), needed, owned: state.items[id] || 0, missing: Math.max(0, needed - (state.items[id] || 0)) }))
  const level = orderLevel(offer), missingKinds = needs.filter(row => row.missing > 0).length
  const unlocked = typeof offer.deliverable === 'boolean' ? offer.deliverable : needs.every(row => herbUnlocked(row.item, host))
  return { ...offer, ingots:orderIngotReward(offer), visitorInfo: visitorFor(offer.visitor), needs, level, unlocked, missingKinds, priceChanged:offer.base!==needs.reduce((sum,row)=>sum+row.item.price*row.needed,0), energyCost:ORDER_RULES.energyCost, energyReady:state.energy>=ORDER_RULES.energyCost, ready: !missingKinds && unlocked && state.energy>=ORDER_RULES.energyCost, total: offer.base + offer.bonus }
 })
}

function nextGeneration(state, ensure) {
 const value = orderGeneration(state)
 ensure(value < Number.MAX_SAFE_INTEGER, '订单轮次已达上限，请联系支持。')
 return value + 1
}

const rarityLevel=rarity=>({common:1,rare:5,epic:12})[rarity] || 1
function choose(state, generation, slots, avoid, mustAvoid = []) {
 const eligible = ORDER_RULES.templates.filter(template => !mustAvoid.includes(template.id) && state.level>=rarityLevel(orderRarity(template)) && Object.keys(template.needs).every(id => herbUnlocked(itemFor(id), state)))
 const used = new Set(), otherRarities = mustAvoid.map(id => ORDER_RULES.templates.find(t => t.id === id)?.rarity)
 const tiers = ['common','rare','epic'], missing = tiers.filter(tier => !otherRarities.includes(tier))
 return slots.map((slot, index) => {
  const desired = slots.length === 3 ? tiers[index] : missing[index] || tiers[(generation + slot) % 3]
  const unused = eligible.filter(t => !used.has(t.id)), preferred = unused.filter(t => orderRarity(t) === desired)
  const group = preferred.length ? preferred : unused, fresh = group.filter(t => !avoid.includes(t.id)), pool = fresh.length ? fresh : group
  const template = pool[generation % pool.length]; used.add(template.id)
  return quote(template, 'clinic-' + generation + '-' + slot + '-' + template.id)
 })
}

export function orderAvailability(state) {
 return ['common','rare','epic'].map(rarity => {
  const templates = ORDER_RULES.templates.filter(t => orderRarity(t) === rarity)
  return { rarity, available: state.level>=rarityLevel(rarity) && templates.some(t => Object.keys(t.needs).every(id => herbUnlocked(itemFor(id), state))), level: rarityLevel(rarity), levelReady:state.level>=rarityLevel(rarity) }
 })
}

export function refreshOrders(state, observedGeneration, ensure) {
 ensure(integer(observedGeneration) && observedGeneration === orderGeneration(state), '订单已更新，请查看新订单后再刷新。')
 const generation = nextGeneration(state, ensure)
 const offers = choose(state, generation, [0, 1, 2], currentOffers(state).map(offer => offer.templateId))
 state.clinicOrders = { active: true, generation, offers }
 return '已免费更换3张订单，背包和铜钱保持不变'
}

export function spendOrderEnergy(state, ensure, now) {
 const cost=ORDER_RULES.energyCost
 ensure(state.energy >= cost, '体力不足，交付每张订单需消耗'+cost+'体力。')
 if(state.energy===120)state.energyAt=Math.max(now ?? state.energyAt,state.energyAt)
 state.energy-=cost
}

export function fulfillOrder(state, offerId, ensure, now) {
 const offers = currentOffers(state), slot = offers.findIndex(offer => offer.id === offerId)
 ensure(typeof offerId === 'string' && slot >= 0, '订单已更新，请查看新清单。')
 const offer = offers[slot]
 ensure(Object.keys(offer.needs).every(id => herbUnlocked(itemFor(id), state)), '该订单的材料或配方尚未解锁，可免费刷新。')
 for (const [id, needed] of Object.entries(offer.needs)) ensure((state.items[id] || 0) >= needed, itemFor(id).name + '还差' + (needed - (state.items[id] || 0)) + '份，请备齐清单后交付。')
 const generation = nextGeneration(state, ensure)
 const others = offers.filter((_, index) => index !== slot).map(offer => offer.templateId)
 const replacement = choose(state, generation, [slot], offers.map(offer => offer.templateId), others)[0]
 // Validate the entire quote before changing any inventory or reward.
 spendOrderEnergy(state,ensure,now)
 for (const [id, needed] of Object.entries(offer.needs)) state.items[id] -= needed
 const ingots=orderIngotReward(offer)
 state.coins += offer.base + offer.bonus; state.ingots=(state.ingots || 0)+ingots; state.xp += offer.xp; state.fulfilled++
 if (state.growth) recordDelivery(state, offer.templateId)
 offers[slot] = replacement
 state.clinicOrders = { active: true, generation, offers }
 return '清单已交付，获得' + (offer.base + offer.bonus) + '铜钱、'+ingots+'元宝、' + offer.xp + '历练'
}
