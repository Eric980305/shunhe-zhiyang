import { GROWTH_RULES } from './growth-rules.js'
import { CROPS, PATIENTS, RULES, TIERS, seedName, tierFor, unlockedPlots, upgradeCost, upgradeXP } from './catalog.js'

export const GARDEN_TIER_ART = [
 { id: 'starter', index: 0, description: '一方小圃，初学识草' },
 { id: 'growing', index: 1, description: '百草渐丰，庭院初成' },
 { id: 'estate', index: 2, description: '药田成庄，庭院生香' },
 { id: 'paradise', index: 3, description: '亭台水榭，百草桃源' }
]
export function gardenTier(level) {
 const tier = tierFor(level)
 return { ...tier, ...GARDEN_TIER_ART[TIERS.indexOf(tier)] }
}
export const seedUnit = crop => crop.acquisition === 'source' ? '份' : crop.seedUnit || (crop.id === 'fuling' ? '包' : '株')
export function cropGiftCaption(crop, state) {
 if (state?.growth?.rewardedUnlocks?.includes(crop.id)) return '本级礼包已领取'
 if (state?.growth?.learned?.includes(crop.id)) { const value=crop.seedPrice*3;return '识草已解锁，礼包改为'+Math.floor(value/20)+'元宝＋'+value%20+'铜钱' }
 return crop.acquisition === 'source' ? '解锁采办 · 赠送3份材料' : '解锁种植 · 赠送3'+seedUnit(crop)
}
export function gardenUpgrade(state) {
 const maximum = state.level >= RULES.maxLevel
 const target = maximum ? state.level : state.level + 1
 const experience = maximum ? 0 : upgradeXP(state.level)
 const cost = maximum ? 0 : upgradeCost(state.level)
 const xpMissing = Math.max(0, experience - state.xp), coinsMissing = Math.max(0, cost - state.coins)
 return {
  maximum, target, experience, cost, xpMissing, coinsMissing,
  experiencePercent: experience ? Math.min(100, Math.max(0, state.xp / experience * 100)) : 100,
  canUpgrade: !maximum && !xpMissing && !coinsMissing,
  crops: maximum ? [] : CROPS.filter(crop => crop.unlock === target).map(crop => ({...crop,gift:cropGiftCaption(crop,state),learned:!!state.growth?.learned?.includes(crop.id)})),
  badges: maximum ? [] : GROWTH_RULES.badges.filter(badge => badge.kind==='level' && badge.threshold===target),
  newPlots: maximum ? 0 : unlockedPlots(target) - unlockedPlots(state.level),
  currentPlots: unlockedPlots(state.level), targetPlots: unlockedPlots(target),
  nextTier: !maximum && tierFor(target).min !== tierFor(state.level).min ? gardenTier(target) : null,
  button: maximum ? '已达最高等级' : xpMissing && coinsMissing ? '历练与铜钱尚未备齐' : xpMissing ? '还差' + xpMissing + '历练' : coinsMissing ? '还差' + coinsMissing + '铜钱' : '升级至' + target + '级'
 }
}
export const EXPERIENCE_SOURCES = [
 { id: 'field', title: '采收药材', amount: '每收获1份，历练＋1', action: '去药田' },
 { id: 'pharmacy', title: '领取加工成品', amount: '每领取1份，历练＋3', action: '去药坊' },
 { id: 'patients', title: '完成药堂订单', amount: '每单＋' + Math.min(...PATIENTS.map(order => order.xp)) + '～' + Math.max(...PATIENTS.map(order => order.xp)) + '，以订单标注为准', action: '看订单' }
]
export function tierUnlocks(tier, state) {
 return CROPS.filter(crop => crop.unlock >= tier.min && crop.unlock <= tier.max).map(crop => ({
  ...crop, title: seedName(crop), gift: crop.unlock === 1 ? '开园即可种植' : cropGiftCaption(crop,state)
 }))
}
