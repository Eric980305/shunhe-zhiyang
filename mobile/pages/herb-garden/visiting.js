import { canStealCrop, cropState, matchesNeighborRules, nextNeighbor, visitPlots } from './neighbors.js'

const current = (view, epoch, owner) => view.visible && view.mode === 'online' && view.state.public && view.epoch === epoch && (view.user?.id || '') === owner
const validGarden = (result, id) => matchesNeighborRules(result?.neighborRules) && result.garden?.id === id && Array.isArray(result.garden.plots)
const syncClock = (view, result) => {
 if (Number.isFinite(result.serverNow)) { view.offset = result.serverNow - view.wallNow(); view.now = result.serverNow }
}

// These methods edit only the visit projection. Own inventory/save stays in state.
export const visitMethods = {
 async loadNeighbors() {
  const epoch = this.epoch, owner = this.user?.id || '', token = ++this.neighborsToken
  this.neighborsLoading = true
  try {
   const result = await this.neighborRequest('/herb-garden/neighbors')
   if (!current(this, epoch, owner) || token !== this.neighborsToken) return null
   this.neighbors = result.gardens || []; syncClock(this, result)
   return this.neighbors
  } catch (error) {
   if (current(this, epoch, owner) && token === this.neighborsToken) this.error = error.message || '暂时无法读取邻里药园。'
   return null
  } finally { if (token === this.neighborsToken) this.neighborsLoading = false }
 },
 async visitGarden(neighbor) {
  if (this.blocked || this.mode !== 'online' || !this.state.public) return false
  if (!this.neighborReady) { this.announce('邻里做客正在更新，稍后重新进入。'); return false }
  const epoch = this.epoch, owner = this.user?.id || '', token = ++this.visitToken, id = neighbor.id
  if (!this.visiting && !this.visitLoading) this.homeScene = { x: this.sceneX, y: this.sceneY }
  this.visitLoading = true; this.error = ''
  try {
   const result = await this.neighborRequest('/herb-garden/neighbors/' + encodeURIComponent(id))
   if (!current(this, epoch, owner) || token !== this.visitToken) return false
   if (!validGarden(result, id)) throw new Error('邻里药园暂时无法读取。')
   if (!this.visiting) this.homeScene = { x: this.sceneX, y: this.sceneY }
   this.visiting = { ...result.garden, plots: visitPlots(result.garden) }; syncClock(this, result)
   this.panel = ''; this.closeSeedPicker(); this.usageItem = null; this.saleItemId = ''; this.purchaseItemId = ''
   this.message = ''; this.messageUntil = 0; this.visitStale = false; this.visitRefreshing = false
   this.lastVisitRefresh = this.wallNow(); this.centerScene()
   if (this.recordGardenVisit) this.recordGardenVisit(id)
   return true
  } catch (error) {
   if (current(this, epoch, owner) && token === this.visitToken) this.error = error.message || '暂时无法进入这家药园。'
   return false
  } finally { if (token === this.visitToken) this.visitLoading = false }
 },
 async refreshVisit(force = false) {
  if (!this.visiting || this.visitLoading || !this.visible || this.mode !== 'online') return false
  if (this.visitRefreshing && !force) return false
  if (force) this.visitToken++
  const epoch = this.epoch, owner = this.user?.id || '', token = this.visitToken, id = this.visiting.id
  this.visitRefreshing = true; this.lastVisitRefresh = this.wallNow()
  try {
   const result = await this.neighborRequest('/herb-garden/neighbors/' + encodeURIComponent(id))
   if (!current(this, epoch, owner) || token !== this.visitToken || this.visiting?.id !== id) return false
   if (!validGarden(result, id)) throw new Error('邻里药园暂时无法读取。')
   this.visiting = { ...result.garden, plots: visitPlots(result.garden) }; this.visitStale = false; syncClock(this, result)
   return true
  } catch (error) {
   if (current(this, epoch, owner) && token === this.visitToken && this.visiting?.id === id) {
    if ([401,403,404,409].includes(error.status)) { this.returnHome(); this.announce('对方药园暂不可访问，已回家。') }
    else { if (!this.visitStale) this.announce('暂时无法刷新药园，稍后自动重试。'); this.visitStale = true }
   }
   return false
  } finally { if (token === this.visitToken) this.visitRefreshing = false }
 },
 returnHome(refresh = true) {
  const wasAway = !!this.visiting || this.visitLoading
  this.visitToken++; this.visitLoading = false; this.visitRefreshing = false; this.visiting = null; this.visitStale = false
  this.lastVisitRefresh = 0; this.panel = ''; this.closeSeedPicker()
  if (wasAway) { this.restoreHomeScene(this.homeScene); this.message = ''; this.messageUntil = 0 }
  this.homeScene = null
  if (refresh && wasAway && this.mode === 'online') this.refreshOwnGarden()
 },
 async refreshOwnGarden() {
  if (this.ownRefreshing) return
  const epoch = this.epoch, owner = this.user?.id || ''
  this.ownRefreshing = true; this.lastOwnRefresh = this.wallNow()
  try {
   const result = await this.neighborRequest('/herb-garden/state')
   if (this.visible && this.mode === 'online' && epoch === this.epoch && (this.user?.id || '') === owner && result.state?.revision >= this.state.revision) this.accept(result)
  } catch { /* Returning home never discards the last authoritative own state. */ }
  finally { if (epoch === this.epoch) this.ownRefreshing = false }
 },
 async continueVisit() {
  if (!this.visiting || this.blocked || this.visitLoading) return false
  const id = this.visiting.id, token = this.visitToken
  const gardens = await this.loadNeighbors()
  if (!gardens || !this.visiting || this.visiting.id !== id || token !== this.visitToken) return false
  const next = nextNeighbor(gardens, id)
  if (!next) { this.announce('暂时没有其他邻里药园，稍后再来。'); await this.refreshVisit(true); return false }
  return this.visitGarden(next)
 },
 async stealVisited(index) {
  if (!this.visiting || this.blocked || this.visitLoading || this.visitStale) return false
  const plot = this.visiting.plots[index], target = this.visiting.id
  if (!canStealCrop(plot, this.now)) { this.announce(cropState(plot, this.now) === 'stolen' ? '这一畦已被偷过，不能再偷。' : plot?.crop ? '药材还在生长，成熟后再来。' : '主人还没有种下药材。'); return false }
  if (this.viewState.energy < 20) { this.announce('体力不足，每次偷药需要20体力。'); return false }
  const ok = await this.act({ type: 'steal', target, plot: index, cropId: plot.cropId })
  const failure = this.error
  if (this.visiting?.id === target) await this.refreshVisit(true)
  if (!ok && !this.pendingCommand) {
   await this.refreshOwnGarden()
   if (this.visiting?.id === target && failure) { this.error = ''; this.announce(failure) }
  }
  return ok
 }
}
