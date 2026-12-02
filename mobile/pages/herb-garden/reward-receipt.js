import { CROPS, itemFor, seedName, upgradeCost } from './catalog.js'
import { rawId } from './processing.js'
import { canonicalMaterialId, normalizeMaterialState } from './material-state.js'
import { jobAreaKey } from './workshop.js'
import { GROWTH_RULES } from './growth-rules.js'

const sources = { collect: '药坊领取', collect_all: '一键领取', fulfill_order: '清单交付', deliver_friend_order: '清单交付', upgrade: '药园升级', upgrade_pharmacy: '药坊升级', harvest:'药材采收',harvest_all:'一键采收' }
const isUpgrade = action => action.type === 'upgrade' || action.type === 'upgrade_pharmacy'
const amount = value => Number.isSafeInteger(value) && value >= 0 ? value : 0
const gain = (after, before) => Math.max(0, amount(after) - amount(before))

// Keep this small snapshot with a pending command, including through a network
// retry. Never use clocks, displayed quotes or a freshly refreshed state to
// guess what a collection awarded. This module cannot mutate game resources.
export function rewardSnapshot(state, action) {
 if (!sources[action?.type] || !state) return null
 state=normalizeMaterialState(JSON.parse(JSON.stringify(state)))
 const target = state.jobs?.find(job => job.id === action.job)
 const ids = new Set((state.jobs || []).filter(job => action.type === 'collect_all' || target && jobAreaKey(job) === jobAreaKey(target)).map(job => canonicalMaterialId(job.item)))
 if (action.type === 'harvest' || action.type === 'harvest_all') for (const [index,plot] of (state.plots || []).entries()) if (plot.crop && (action.type === 'harvest_all' || index === action.plot)) ids.add(rawId(plot.crop))
 if (isUpgrade(action)) for (const crop of CROPS) if (crop.acquisition === 'source') ids.add(crop.id)
 const items = {}
 for (const id of ids) if (itemFor(id)) items[id] = amount(state.items?.[id])
 const seeds = {}
 if (isUpgrade(action)) for (const crop of CROPS) seeds[crop.id] = amount(state.seeds?.[crop.id])
 return { materialRevision:state.materialRevision, type: action.type, revision: state.revision, items, seeds, level: state.level, pharmacyLevel: state.pharmacy?.level || 1,
  badges:Object.keys(state.growth?.badges || {}), coinsDebit: action.type === 'upgrade' ? upgradeCost(state.level) : 0, coins: amount(state.coins), ingots: amount(state.ingots), xp: amount(state.xp) }
}

export function rewardReceipt(action, before, result) {
 const after = result?.state, source = sources[action?.type]
 if(after?.materialRevision===2 && before?.materialRevision!==2)return null
 // A newer multi-command state cannot attribute its whole balance change to
 // this one action. Keep the server's normal notice instead of inventing a
 // reward breakdown from intervening actions on another device.
 if (!source || !before || before.type !== action.type || !after || !Number.isSafeInteger(after.revision) || after.revision !== before.revision + 1) return null
 const upgrading = isUpgrade(action), level = action.type === 'upgrade_pharmacy' ? after.pharmacy?.level : after.level
 if (upgrading && level !== (action.type === 'upgrade_pharmacy' ? before.pharmacyLevel : before.level) + 1) return null
 const entries = []
 const badges = Array.isArray(before.badges) ? GROWTH_RULES.badges.filter(badge => !before.badges.includes(badge.id) && Object.prototype.hasOwnProperty.call(after.growth?.badges || {},badge.id)) : []
 if ((action.type === 'harvest' || action.type === 'harvest_all') && !badges.length) return null
 if (['collect','collect_all','harvest','harvest_all'].includes(action.type)) {
  for (const [id, owned] of Object.entries(before.items)) {
   const count = gain(after.items?.[id], owned), item = itemFor(id)
   if (count && item) entries.push({ id, kind: action.type.startsWith('harvest')?'material':'medicine', name: item.name, sprite: item.sprite, artStage:item.artStage || 'material', count })
  }
  // A receipt must contain an actual collected product, not an unrelated XP
  // change in a later account refresh or a repeated already-accepted response.
  if (!entries.length) return null
 } else {
  for (const [id, name] of [['coins', '铜钱'], ['ingots', '元宝']]) {
   // Upgrade rewards are gross credits: the same atomic operation first pays
   // the existing canonical upgrade cost. A negative wallet delta is not zero
   // rewards. Never include the debit in what the player receives.
   const count = gain(amount(after[id]) + (id === 'coins' && upgrading ? before.coinsDebit : 0), before[id])
   if (count) entries.push({ id, kind: id, name, count })
  }
  if (upgrading) for (const crop of CROPS) {
   const count = gain(after.seeds?.[crop.id], before.seeds[crop.id])
   if (count) entries.push({ id:'seed-'+crop.id, kind:'seed', name:seedName(crop), sprite:crop.sprite, count })
   const supplied = crop.acquisition === 'source' ? gain(after.items?.[crop.id],before.items[crop.id]) : 0
   if (supplied) entries.push({id:'material-'+crop.id,kind:'material',name:itemFor(crop.id).name,sprite:crop.sprite,artStage:'material',count:supplied})
  }
 }
 const xp = gain(after.xp, before.xp)
 if (xp) entries.push({ id: 'xp', kind: 'xp', name: '历练', count: xp })
 for (const badge of badges) entries.push({id:'badge-'+badge.id,kind:'badge',name:badge.name.zh,badge,count:1})
 if (!entries.length) return null
 return { title: upgrading ? '升级啦' : '恭喜获得', source, ...(upgrading ? {level,levelLabel:action.type === 'upgrade_pharmacy'?'药坊升至{0}级':'药园升至{0}级'} : {}), entries, compensation:action.type==='upgrade'?(after.growth?.lastLevelGifts || []).filter(gift=>gift.compensated):[] }
}
