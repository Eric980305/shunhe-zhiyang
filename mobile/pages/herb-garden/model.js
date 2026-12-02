import { ensureGrowth, herbUnlocked, awardBadges, recordHarvest, recordDelivery, levelGift } from './growth.js'
import { toolFor } from './shop.js'
import { ensureGardenLife, applyGardenLife, LIFE_ACTIONS, orderIngotReward } from './garden-life.js'
import { refreshOrders, fulfillOrder, spendOrderEnergy } from './orders.js'
import { groupJobs, jobEnd, jobReady, jobAreaKey } from './workshop.js'
import { PHARMACY_RULES, freshPharmacy, materialFor, pharmacyStage, nextPharmacyStage, pharmacyLimit, pharmacyCanStart, pharmacyUpgradeMaterials, syncPharmacyPositions, firstFreePharmacyArea, pharmacyAreaFree, pharmacyZone, pharmacyZoneCount, pharmacyZoneCapacity, normalizePharmacy } from './pharmacy-building.js'
export { jobReady } from './workshop.js'
import { rawId } from './processing.js'
import { canonicalMaterialId, normalizeMaterialState } from './material-state.js'
import { CROPS, RECIPES, RULES, PATIENTS, itemFor, recipeFor, unlockedPlots, unlockedPlotIndices, plotUnlocked, upgradeCost, upgradeXP } from './catalog.js'

export const GAME_VERSION = 1
export const emptyPlot = () => ({ crop: null, plantedAt: 0, readyAt: 0, harvestLeft: 0, cropId: '' })
const clone = value => JSON.parse(JSON.stringify(value))
const count = (value, maximum = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= 0 && value <= maximum
export function freshGarden(now = Date.now()) {
 const plots = Array.from({ length: RULES.maxPlots }, emptyPlot)
 plots[0] = { crop: 'bohe', plantedAt: now, readyAt: now + 8000, harvestLeft: 5, cropId: 'starter-' + now }
 const state = { version: 1, level: 1, coins: 280, xp: 0, energy: 120, energyAt: now, seeds: { bohe: 6, zisuye: 4 }, items: {}, reserved: {}, tools: {}, pharmacy: freshPharmacy(), plots, jobs: [], orders: [0, 1, 2], fulfilled: 0, nextJob: 1, public: false, logs: [], adDay: '', adsToday: 0, revision: 0 }
 ensureGardenLife(state)
 ensureGrowth(state, now)
 return normalizeMaterialState(state)
}
export function restoreGarden(raw, now = Date.now()) {
 if (!raw || raw.version !== 1 || !count(raw.level, 30) || raw.level < 1 || !count(raw.coins) || !count(raw.xp) || !count(raw.energy, 120) || !Array.isArray(raw.plots) || raw.plots.length !== 12 || !Array.isArray(raw.jobs)) return freshGarden(now)
 for (const bag of [raw.seeds, raw.items, raw.reserved]) if (!bag || Object.values(bag).some(x => !count(x))) return freshGarden(now)
 if (raw.tools && Object.values(raw.tools).some(x => !count(x))) return freshGarden(now)
 return refreshGarden(clone(raw), now)
}
export function refreshGarden(state, now = Date.now()) {
 normalizeMaterialState(state)
 ensureGardenLife(state)
 ensureGrowth(state, now)
 state.tools = state.tools || {}
 normalizePharmacy(state)
 syncPharmacyPositions(state)
 const elapsed = Math.max(0, now - state.energyAt), interval = RULES.energySeconds * 1000
 if (state.energy >= 120) state.energyAt = Math.max(now, state.energyAt)
 else {
  const gained = Math.floor(elapsed / interval)
  state.energy = Math.min(120, state.energy + gained)
  state.energyAt = state.energy === 120 ? Math.max(now, state.energyAt) : state.energyAt + gained * interval
 }
 const day = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
 if (state.adDay !== day) { state.adDay = day; state.adsToday = 0 }
 return state
}
export function energyWait(state, now) { return state.energy >= 120 ? 0 : Math.max(0, RULES.energySeconds * 1000 - (now - state.energyAt)) }
export function orderFor(state, slot) { return PATIENTS[state.orders[slot] % PATIENTS.length] }
export function orderValue(order) { return itemFor(order.item).price * order.count }
export function formatTime(milliseconds) {
 const n = Math.max(0, Math.ceil(milliseconds / 1000)), h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60
 return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
}
export function localAction(original, action, now = Date.now()) {
 const state = refreshGarden(clone(original), now)
 if (LIFE_ACTIONS.includes(action.type)) {
  const notice = applyGardenLife(state,action)
  state.revision++; state.logs.unshift({ type:action.type, text:notice, at:now }); state.logs = state.logs.slice(0,30)
  return { state,notice }
 }
 let notice = '已完成'
 const ensure = (ok, message) => { if (!ok) throw new Error(message) }
 const quantity = action.count == null ? 1 : action.count
 const purchasing = ['buy', 'buy_tool', 'buy_material', 'buy_supply', 'start_area'].includes(action.type)
 ensure(count(quantity, purchasing ? Number.MAX_SAFE_INTEGER : RULES.maxBatch) && quantity > 0, purchasing ? '请输入大于0的整数。' : '请选择1至30份。')
 const crop = CROPS.find(x => x.id === action.item)
 const item = itemFor(action.item)
 const change = (bag, id, n) => { id=(bag===state.items || bag===state.reserved)?canonicalMaterialId(id):id; bag[id] = (bag[id] || 0) + n }
 const harvest = index => {
  const plot = state.plots[index]
  ensure(plot?.crop && now >= plot.readyAt, '药材还未成熟。')
  const amount = plot.harvestLeft
  change(state.items, rawId(plot.crop), amount); recordHarvest(state, plot.crop, amount); state.xp += amount
  state.plots[index] = emptyPlot(); return amount
 }
 const plant = (index, seed = crop) => {
  ensure(herbUnlocked(seed, state), '该药苗尚未解锁。')
  ensure(seed.acquisition !== 'source', '该材料通过采办获得，不种植药苗。')
  ensure(plotUnlocked(index, state.level), '该土地尚未解锁。')
  ensure(!state.plots[index].crop, '这块地正在生长，请先采收。')
  ensure((state.seeds[seed.id] || 0) > 0, '药苗不足，可去商城购买。')
  change(state.seeds, seed.id, -1)
  state.plots[index] = { crop: seed.id, plantedAt: now, readyAt: now + seed.seconds * 1000, harvestLeft: seed.yield, cropId: 'local-' + now + '-' + index }
 }
 if (action.type === 'buy_supply') {
  ensure(item?.stage==='other' && item.acquisition==='source' && herbUnlocked(item,state), '商城只出售其他药材；成熟药草由药苗种植获得，饮片在药坊加工。')
  ensure(state.coins >= item.price*quantity, '铜钱不足。')
  state.coins -= item.price*quantity; change(state.items,item.id,quantity)
  notice='已采办'+quantity+'份'+item.name
 } else if (action.type === 'buy_material') {
  const material = materialFor(action.item)
  ensure(material, '建材不存在。')
  ensure(state.coins >= material.price * quantity, '铜钱不足。')
  state.coins -= material.price * quantity; change(state.pharmacy.materials, material.id, quantity); state.pharmacy.active = true
  notice = '已购入' + quantity + '份' + material.name
 } else if (action.type === 'upgrade_pharmacy') {
  const next = nextPharmacyStage(state)
  ensure(quantity === 1 && next, '药坊已达最高等级。')
  const bill = pharmacyUpgradeMaterials(state)
  for (const row of bill) ensure(row.owned >= row.needed, row.item.name + '不足，可去商城购买建材。')
  for (const row of bill) change(state.pharmacy.materials, row.item.id, -row.needed)
  state.pharmacy.level = next.level; state.pharmacy.active = true
  notice = '药坊升至' + next.level + '级，加工区域扩至' + next.areas + '个'
 } else if (action.type === 'start_area') {
  const recipe = RECIPES.find(item => item.id === action.item)
  ensure(herbUnlocked(recipe, state), '配方尚未解锁。')
  if (action.area == null) ensure(pharmacyCanStart(state), '加工区域已满，请先领取或升级药坊。')
  const area = action.area == null ? firstFreePharmacyArea(state) : action.area
  ensure(Number.isInteger(area) && area >= 0 && area < pharmacyStage(state).areas, '该加工区尚未开放。')
  ensure(pharmacyAreaFree(state, area), '该加工区已被占用，请选择空闲加工区。')
  const zone=pharmacyZone(recipe)
  ensure(pharmacyZoneCount(state,zone)<pharmacyZoneCapacity(state,zone),(zone==='medicine'?'药物加工区':'药材加工区')+'已满，请先领取或扩建。')
  const limit = pharmacyLimit(recipe)
  ensure(quantity <= limit, recipe.name + '每个加工区最多' + limit + '份。')
  for (const [id, n] of Object.entries(recipe.ingredients)) ensure((state.items[id] || 0) >= n * quantity, itemFor(id).name + '不足')
  ensure(state.coins >= quantity * PHARMACY_RULES.feePerUnit, '加工费用不足。')
  for (const [id, n] of Object.entries(recipe.ingredients)) change(state.items, id, -n * quantity)
  state.coins -= quantity * PHARMACY_RULES.feePerUnit; state.pharmacy.active = true
  const id = 'job-' + state.nextJob++
  state.jobs.push({ id, areaId: id, capacity: limit, item: recipe.id, count: quantity, collected: 0, startedAt: now, seconds: recipe.seconds })
  state.pharmacy.positions[id] = area
  notice = '加工区' + (area + 1) + '开始制作' + quantity + '份' + recipe.name
 } else if (action.type === 'buy_tool') {
  const tool = toolFor(action.item)
  ensure(tool && tool.unlock <= state.level, '该道具尚未解锁。')
  ensure(state.coins >= tool.price * quantity, '铜钱不足。')
  state.coins -= tool.price * quantity; change(state.tools, tool.id, quantity); notice = '已购入' + quantity + '份' + tool.name
 } else if (action.type === 'use_tool') {
  const tool = toolFor(action.item)
  ensure(tool && quantity === 1 && (state.tools[tool.id] || 0) > 0, '道具数量不足。')
  if (tool.target === 'plot') {
   const plot = state.plots[action.plot]
   ensure(Number.isInteger(action.plot) && plot?.crop && plot.readyAt > now, '请选择正在生长的药材。')
   plot.readyAt = Math.max(now, plot.readyAt - tool.seconds * 1000)
  } else {
   const job = state.jobs.find(job => job.id === action.job)
   ensure(job && job.startedAt + job.count * job.seconds * 1000 > now, '请选择未完成的加工任务。')
   job.startedAt -= Math.min(tool.seconds * 1000, job.startedAt + job.count * job.seconds * 1000 - now)
  }
  change(state.tools, tool.id, -1); notice = '已使用' + tool.name
 } else if (action.type === 'plant') { plant(action.plot); notice = '已种下' + (crop.seedName || crop.name + '苗') }
 else if (action.type === 'plant_all') {
  let n = 0
  const seeds = CROPS.filter(seed => herbUnlocked(seed, state) && seed.acquisition !== 'source' && state.seeds[seed.id] > 0).sort((a, b) => b.seedPrice - a.seedPrice)
  for (const i of unlockedPlotIndices(state.level)) if (!state.plots[i].crop) {
   const seed = seeds.find(seed => state.seeds[seed.id] > 0)
   if (!seed) break
   plant(i, seed); n++
  }
  ensure(n, '没有可种的空地或药苗不足。'); notice = '已种植' + n + '畦'
 } else if (action.type === 'harvest') notice = '收获' + harvest(action.plot) + '份成熟药草'
 else if (action.type === 'harvest_all') {
  let n = 0
  for (let i = 0; i < 12; i++) if (state.plots[i].crop && now >= state.plots[i].readyAt) n += harvest(i)
  ensure(n, '尚无成熟药材。'); notice = '收获' + n + '份成熟药草'
 } else if (action.type === 'buy') {
  ensure(herbUnlocked(crop, state), '该药苗尚未解锁。')
  ensure(state.coins >= crop.seedPrice * quantity, '铜钱不足。')
  state.coins -= crop.seedPrice * quantity; change(crop.acquisition === 'source' ? state.items : state.seeds, crop.acquisition==='source'?rawId(crop.id):crop.id, quantity); notice = crop.acquisition === 'source' ? '已采办规范材料' : '已补充药苗'
 } else if (action.type === 'reserve') {
  ensure(item, '物品不存在。'); state.reserved[item.id] = quantity; notice = '已保留' + quantity + '份，出售时会留在背包'
 } else if (action.type === 'unreserve') { ensure(item, '物品不存在。'); state.reserved[item.id] = 0; notice = '已取消保留' }
 else if (action.type === 'sell') {
  ensure(item, '物品不存在。')
  ensure((state.items[item.id] || 0) - (state.reserved[item.id] || 0) >= quantity, '可出售数量不足，保留的物品不会卖出。')
  change(state.items, item.id, -quantity); state.coins += item.price * quantity; notice = '出售获得' + item.price * quantity + '铜钱'
 } else if (action.type === 'produce') {
  ensure(!state.pharmacy.active && !state.jobs.some(job => job.areaId), '药坊已启用独立加工区，请更新客户端后从＋添加制作。')
  const recipe = RECIPES.find(x => x.id === action.item)
  ensure(herbUnlocked(recipe, state), '配方尚未解锁。')
  const queue = state.jobs.filter(job => job.item === recipe.id)
  const tail = queue.reduce((last, job) => !last || jobEnd(job) > jobEnd(last) ? job : last, null)
  ensure(tail || pharmacyCanStart(state,pharmacyZone(recipe)),(pharmacyZone(recipe)==='medicine'?'药物加工区':'药材加工区')+'已满，请先领取或扩建。')
  ensure(tail || groupJobs(state.jobs).length < 6, '药坊工位已满，请先领取。')
  ensure(!tail || Number.isSafeInteger(tail.count + quantity), '队列数量过多，请先领取。')
  for (const [id, n] of Object.entries(recipe.ingredients)) ensure((state.items[id] || 0) >= n * quantity, itemFor(id).name + '不足')
  ensure(state.coins >= quantity * 2, '加工费用不足。')
  for (const [id, n] of Object.entries(recipe.ingredients)) change(state.items, id, -n * quantity)
  state.coins -= quantity * 2
  if (tail) {
   tail.startedAt = Math.max(tail.startedAt, now - tail.count * tail.seconds * 1000)
   tail.count += quantity
  } else state.jobs.push({ id: 'job-' + state.nextJob++, item: recipe.id, count: quantity, collected: 0, startedAt: now, seconds: recipe.seconds })
  notice = (tail ? '已追加' : '开始加工') + quantity + '份' + recipe.name
 } else if (action.type === 'cancel_job') {
  const target = state.jobs.find(job => job.id === action.job), recipe = recipeFor(target?.item)
  ensure(target && recipe && quantity === 1, '加工任务不存在。')
  let refunded = 0
  for (const job of state.jobs.filter(job => jobAreaKey(job) === jobAreaKey(target))) {
   const produced = Math.max(job.collected, Math.min(job.count, Math.max(0, Math.floor((now - job.startedAt) / (job.seconds * 1000)))))
   const unfinished = job.count - produced
   refunded += unfinished
   for (const [id, n] of Object.entries(recipe.ingredients)) change(state.items, id, n * unfinished)
   state.coins += unfinished * 2; job.count = produced
  }
  const pending = new Set(state.jobs.filter(job => job.collected < job.count).map(jobAreaKey))
  state.jobs = state.jobs.filter(job => pending.has(jobAreaKey(job)))
  ensure(refunded, '任务已完成，请直接领取药物。')
  notice = '已停止' + refunded + '份制作，原料与加工费已退回'
 } else if (action.type === 'collect' || action.type === 'collect_all') {
  let n = 0
  const target = state.jobs.find(job => job.id === action.job)
  for (const job of state.jobs) if (action.type === 'collect_all' || target && jobAreaKey(job) === jobAreaKey(target)) {
   const ready = jobReady(job, now)
   if (ready) { change(state.items, job.item, ready); job.collected += ready; n += ready; state.xp += ready * 3 }
  }
  const pending = new Set(state.jobs.filter(job => job.collected < job.count).map(jobAreaKey))
  state.jobs = state.jobs.filter(job => pending.has(jobAreaKey(job)))
  ensure(n, '暂时没有已完成的药物。'); notice = n + '份药物已收入背包'
 } else if (action.type === 'refresh_orders' || action.type === 'fulfill_order') {
  ensure(quantity === 1, '每次只能处理一张订单或刷新一次。')
  notice = action.type === 'refresh_orders' ? refreshOrders(state, action.generation, ensure) : fulfillOrder(state, action.offerId, ensure, now)
 } else if (action.type === 'order') {
  ensure(!state.clinicOrders?.active, '药堂已更新，请更新客户端后按新清单交付。')
  ensure(Number.isInteger(action.slot) && action.slot >= 0 && action.slot < 3, '订单不存在。')
  ensure(action.order == null || action.order === state.orders[action.slot], '订单已更新，请查看新订单。')
  const order = orderFor(state, action.slot), needed = itemFor(order.item)
  const legacyIndex = state.orders[action.slot] % PATIENTS.length
  ensure(herbUnlocked(needed, state), '该学习订单需要更高药园等级。')
  ensure((state.items[order.item] || 0) >= order.count, needed.name + '数量不足')
  spendOrderEnergy(state,ensure,now)
  change(state.items, order.item, -order.count); state.coins += orderValue(order) + order.bonus; state.ingots += orderIngotReward(order); state.xp += order.xp
  state.orders[action.slot] = (state.orders[action.slot] + 1) % PATIENTS.length; state.fulfilled++
  recordDelivery(state, 'legacy-' + legacyIndex)
  notice = '获得基础价' + orderValue(order) + ' + 奖励' + order.bonus + '铜钱'
 } else if (action.type === 'upgrade') {
  ensure(state.level < 30, '已达当前最高等级。')
  ensure(state.xp >= upgradeXP(state.level), '历练不足，采收、加工和完成订单可获得历练。')
  ensure(state.coins >= upgradeCost(state.level), '铜钱不足。')
  state.coins -= upgradeCost(state.level); state.level++; state.coins += 30
  const gifts = CROPS.filter(c => c.unlock === state.level).map(c => levelGift(state, c)).filter(Boolean)
  state.growth.lastLevelGifts = gifts
  const compensation = gifts.filter(gift => gift.compensated).reduce((sum, gift) => sum + gift.value, 0)
  notice = '升至' + state.level + '级，奖励30铜钱和本级礼包' + (compensation ? '；重复解锁礼包已等价补偿' + compensation + '铜钱价值' : '')
  const expanded = unlockedPlots(state.level) - unlockedPlots(state.level - 1)
  if (expanded) notice += '，新增' + expanded + '畦土地'
 } else if (action.type === 'select_badge') {
  ensure(quantity === 1 && (action.item === '' || Object.prototype.hasOwnProperty.call(state.growth.badges, action.item)), '请先获得这枚徽章。')
  state.growth.selectedBadge = action.item; state.growth.badgeHidden = action.item === ''; notice = action.item === '' ? '已取消佩戴，徽章仍在收藏中' : '已佩戴这枚成就徽章'
 } else if (action.type === 'public') { state.public = !!action.enabled; notice = state.public ? '已加入邻里药园，成熟药材可被互偷' : '已关闭邻里互访' }
 else throw new Error('该功能需要联网药园服务。')
 syncPharmacyPositions(state)
 awardBadges(state, now)
 state.revision++; state.logs.unshift({ type: action.type, text: notice, at: now }); state.logs = state.logs.slice(0, 30)
 return { state, notice }
}
