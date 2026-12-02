import { CROPS, seedName } from './catalog.js'
import { GROWTH_RULES_SHA256 } from './growth-rules.js'
import { GROWTH_RULES, allBadges, ensureGrowth, enterGarden, leaveGarden, acknowledgeNotice, selectedBadge, badgeProgress, buildingTier, rarityName, herbUnlocked } from './growth.js'
import { confirmLegacyStudy, platformStudyStorage } from '../../common/clinic-workshop-storage.js'
import { readArrivalReceipts, rememberArrivalNotice, finishArrivalAcknowledgement, rememberGardenDeparture, finishGardenDeparture } from './arrival-receipts.js'

export const growthData = () => ({ serverGrowthReady: false, growthVisitId: '', arrivalNotice: null, growthNoticeOpen: false, growthSyncError: '', growthSyncing: false, badgeFilter: 'all', ownerAvatar: '' })
const legacyCrops = new Set(['bohe','zisuye','juhua','shanzha','gouqi','gancao','huangqi','baizhu','fuling','fangfeng','maidong','wuweizi','renshen'])
export const matchesGrowthRules = rules => rules?.version === 1 && rules.catalogVersion === 2 && rules.badgeSlots === 1 && rules.badgeCount === GROWTH_RULES.badges.length && rules.rulesHash === GROWTH_RULES_SHA256
export const growthComputed = {
 displayedBadge() { return this.visiting ? this.visiting.badge || null : selectedBadge(this.state) },
 displayedOwner() { return this.visiting ? this.gardenAlias(this.visiting.alias) : this.user?.nickname || this.user?.username || (this.isGardenEnglish ? 'My garden' : '我的药园') },
 displayedOwnerInitial() { return this.displayedOwner.replace(/^药友-/, '').slice(0, 1) || '园' },
 displayedBuildingTier() { return buildingTier(this.displayLevel) },
 growthAvailable() { return this.mode === 'local' || this.serverGrowthReady },
 arrivalHerbs() { return (this.arrivalNotice?.displayHerbs || this.arrivalNotice?.herbs || []).map(id => CROPS.find(item => item.id === id)).filter(Boolean) },
 badgeRows() {
  const earned = id=>Object.prototype.hasOwnProperty.call(this.state.growth?.badges || {},id)
  const choices=[...GROWTH_RULES.badges]
  for(const old of allBadges().filter(b=>earned(b.id) && !GROWTH_RULES.badges.some(active=>active.id===b.id)))choices.push({...old,historical:true})
  return choices.map(badge=>({...badge,prerequisiteMissing:GROWTH_RULES.badges.some(b=>b.kind===badge.kind && b.rank<badge.rank && !earned(b.id)),earned:earned(badge.id),dateLabel:this.achievementDate(this.state.growth?.badges?.[badge.id]),conditionLabel:this.badgeCondition(badge),progress:Math.min(badge.threshold,badgeProgress(this.state,badge)),selected:this.state.growth?.selectedBadge===badge.id}))
 },
 earnedBadgeCount() { return new Set(GROWTH_RULES.badges.filter(b=>Object.prototype.hasOwnProperty.call(this.state.growth?.badges || {},b.id)).map(b=>b.kind)).size }
}
export const growthMethods = {
 herbUnlocked(item) { if (item && CROPS.includes(item) && this.mode === 'online' && !this.serverGrowthReady && !legacyCrops.has(item.id)) return false; return herbUnlocked(item, this.state) },
 unlockCaption(item) { if (!this.growthAvailable && !legacyCrops.has(item.id)) return this.isGardenEnglish?'Service update needed':'待药园更新';if (this.herbUnlocked(item)) return this.state.growth?.learned?.includes(item.id) && item.unlock>this.state.level ? (this.isGardenEnglish?'Unlocked by learning':'识草已解锁') : (this.isGardenEnglish?'Unlocked':'已解锁');return this.isGardenEnglish?'Level '+item.unlock+' or learn this herb':item.unlock+'级或识草解锁' },
 rarityName(value) { return rarityName(value, this.isGardenEnglish) },
 badgeName(badge) { return badge ? badge.name[this.isGardenEnglish ? 'en' : 'zh'] : this.isGardenEnglish ? 'Achievements' : '我的成就' },
 badgeCondition(badge) {
  const n = badge.threshold
  if(badge.kind==='rarity_harvest')return this.isGardenEnglish?'Harvest '+n+' different '+badge.target+' herbs':'亲自采收'+n+'种'+rarityName(badge.target)+'药材'
  if(badge.kind==='rarity_delivery')return this.isGardenEnglish?'Deliver '+n+' '+badge.target+' orders':'成功交付'+n+'张'+rarityName(badge.target)+'订单' 
  if (this.isGardenEnglish) return { level:'Reach garden level '+n, learned:'Collect '+n+' materials in learning', harvest:'Harvest '+n+' different species', delivery:'Successfully deliver '+n+' orders', herb:'Harvest this material yourself', order:'Complete this order type' }[badge.kind]
  return { level:'药园达到'+n+'级', learned:'寻百草收集'+n+'种本草', harvest:'亲自采收'+n+'种药材', delivery:'成功交付'+n+'张订单', herb:'亲自收获这味药材', order:'成功交付一次该订单' }[badge.kind]
 },
 achievementDate(value) { return Number.isFinite(value) ? new Date(value + 8 * 3600000).toISOString().slice(0, 10) : '' },
 openAchievements() { if (this.visiting) this.panel = 'badge-info'; else { this.badgeFilter = 'all'; this.openPanel('achievements') } },
 async wearBadge(badge) { if (!badge.earned || this.visiting || !this.growthAvailable) return; await this.act({ type: 'select_badge', item: badge.selected ? '' : badge.id }) },
 presentGrowthNotice() {
  if (!this.arrivalNotice || this.growthNoticeOpen || !this.entryReady || !this.visible || this.visiting || this.guideOpen || this.panel || this.rewardReceipt || this.busy || this.pendingCommand) return
  this.growthNoticeOpen = true
  const notice = this.arrivalNotice, owner = this.owner, epoch = this.epoch
  this.$nextTick(() => this.commitEntryFrame(rendered => {
   if (!rendered || !this.visible || this.epoch !== epoch || this.owner !== owner || this.user?.id !== owner || !this.growthNoticeOpen || this.arrivalNotice?.id !== notice.id) return
   this.rememberGrowthNoticeShown(notice, owner)
  }))
 },
 rememberGrowthNoticeShown(notice, owner) {
  try { rememberArrivalNotice(platformStudyStorage, owner, notice) } catch { /* Server acknowledgement remains a second durable record. */ }
  if (this.mode === 'local') { acknowledgeNotice(this.state, notice.id); this.saveLocal() }
  else this.sendArrivalAcknowledgement(owner, notice.id)
 },
 async loadGrowthState(epoch, owner) {
  const current = () => this.visible && this.epoch === epoch && this.user?.id === owner
  let progress={collected:[]},receipts={seen:[],acknowledgements:[],departure:null},storageError=false
  try { progress=await confirmLegacyStudy(platformStudyStorage,owner,options=>uni.showModal(options),this.isGardenEnglish,current);receipts=readArrivalReceipts(platformStudyStorage,owner) }
  catch { storageError=true }
  if (!current()) throw Error('Garden entry changed.')
  try {
   const result=await this.growthRequest('/herb-garden/arrival',{method:'POST',data:{visitId:this.growthVisitId,collected:progress.collected,acknowledgedNotices:receipts.acknowledgements,...(receipts.departure?{departureVisitId:receipts.departure.visitId}:{})}})
   return {...result,_growthArrival:true,_growthReceipts:receipts,_growthStorageError:storageError}
  } catch(error) {
   // Keep the old garden usable while its separately installed extension is
   // updated. New identities stay unavailable until the capabilities match.
   if (error.status===404) return this.growthRequest('/herb-garden/state')
   throw error
  }
 },
 acceptGrowthArrival(result,owner) {
  if (!result._growthArrival || this.user?.id!==owner) return
  const receipts=result._growthReceipts
  try { for(const id of receipts.acknowledgements)finishArrivalAcknowledgement(platformStudyStorage,owner,id);if(receipts.departure)finishGardenDeparture(platformStudyStorage,owner,receipts.departure.visitId) }
  catch { /* Their server-side handling is idempotent on the next entry. */ }
  this.growthSyncError=result._growthStorageError?(this.isGardenEnglish?'Learning records could not be read. Tap to retry.':'学习记录暂时无法读取，点此重试。'):''
  const notice=result.arrivalNotice
  if (notice?.herbs?.length) {
   const displayHerbs=notice.herbs.filter(id=>!receipts.seen.includes(id))
   if(displayHerbs.length)this.arrivalNotice={...notice,displayHerbs}
   else {try{rememberArrivalNotice(platformStudyStorage,owner,notice)}catch{}this.sendArrivalAcknowledgement(owner,notice.id)}
  } else this.arrivalNotice=null
 },
 async syncGardenKnowledge(epoch = this.epoch, owner = this.user?.id) {
  if (!owner || this.mode!=='online' || !this.serverGrowthReady || this.growthSyncing)return
  const current=()=>this.visible && this.epoch===epoch && this.user?.id===owner
  this.growthSyncing=true;this.growthSyncError=''
  try {const result=await this.loadGrowthState(epoch,owner);if(!current())return;this.accept(result);this.acceptGrowthArrival(result,owner)}
  catch {if(current())this.growthSyncError=this.isGardenEnglish?'Learning unlocks have not synced. Tap to retry.':'识草解锁暂未同步，点此重试。'}
  finally {if(current())this.growthSyncing=false}
 },
 async sendArrivalAcknowledgement(owner, noticeId) {
  if (this.user?.id !== owner) return
  try {
   await this.growthRequest('/herb-garden/arrival/ack', { method:'POST', data:{noticeId} })
   finishArrivalAcknowledgement(platformStudyStorage, owner, noticeId)
  } catch { /* The account-scoped outbox is included in the next arrival. */ }
 },
 acknowledgeGrowthNotice(openShop = false) {
  const notice = this.arrivalNotice, owner = this.user?.id
  if (!notice || !owner || this.owner !== owner) return
  this.rememberGrowthNoticeShown(notice, owner)
  this.growthNoticeOpen = false; this.arrivalNotice = null
  if (openShop) this.goSeedShop(notice.herbs[0])
 },
 recordGrowthDeparture() {
  const owner = this.owner, visitId = this.growthVisitId
  if (!owner || this.user?.id !== owner || !visitId) return
  if (this.mode === 'local') { ensureGrowth(this.state, this.now); leaveGarden(this.state, visitId, this.now); this.saveLocal(); return }
  if (this.mode !== 'online' || !this.serverGrowthReady) return
  try { rememberGardenDeparture(platformStudyStorage, owner, visitId, Date.now()) } catch { /* Server departure still has its own durable snapshot. */ }
  this.growthRequest('/herb-garden/departure', {method:'POST',data:{visitId}}).then(() => {
   try { finishGardenDeparture(platformStudyStorage, owner, visitId) } catch { /* Safe to replay on arrival. */ }
  }).catch(() => {})
 },
 async syncLocalGardenKnowledge() {
  const owner = this.user?.id, epoch = this.epoch
  if (!owner || this.mode !== 'local') return
  const progress = await confirmLegacyStudy(platformStudyStorage, owner, options=>uni.showModal(options), this.isGardenEnglish, ()=>this.visible && this.epoch===epoch && this.user?.id===owner)
  if (!this.visible || this.epoch !== epoch || this.user?.id !== owner || this.mode !== 'local') return
  this.arrivalNotice = enterGarden(this.state, progress.collected, this.growthVisitId, this.now, this.newGrowthId()); this.saveLocal()
 }
}
