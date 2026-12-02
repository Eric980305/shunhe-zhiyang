import {itemFor} from './catalog.js'
import { PHARMACY_RULES } from './pharmacy-rules.js'
import { groupAreaJobs, jobAreaKey } from './workshop.js'
import { recordFromPairs } from './runtime-compat.js'
export { PHARMACY_RULES }
export const freshPharmacy = () => ({ level: 1, materials: {}, active: false, positions: {} })
export const pharmacyState = state => state.pharmacy || freshPharmacy()
export const materialFor = id => PHARMACY_RULES.materials.find(item => item.id === id)
export const pharmacyStage = state => PHARMACY_RULES.levels.find(stage => stage.level === (PHARMACY_RULES.retiredLevels[String(pharmacyState(state).level)]?.level || pharmacyState(state).level)) || PHARMACY_RULES.levels[0]
export const nextPharmacyStage = state => PHARMACY_RULES.levels.find(stage => stage.level === pharmacyStage(state).level + 1)
export const pharmacyLimit = item => PHARMACY_RULES.limits[typeof item === 'string' ? item : item?.id] || 0
export const pharmacyAreaKey = jobAreaKey
export const occupiedPharmacyAreas = state => new Set(state.jobs.map(pharmacyAreaKey)).size
// Keep positions separately so old raw batches retain every clock and claim.
export function pharmacyPositions(state) {
 const keys = [...new Set(state.jobs.map(pharmacyAreaKey))], previous = pharmacyState(state).positions || {}, assigned = new Map(), used = new Set()
 for (const key of keys) {
  const position = previous[key]
  if (Number.isSafeInteger(position) && position >= 0 && !used.has(position)) { assigned.set(key, position); used.add(position) }
 }
 for (const key of keys) if (!assigned.has(key)) {
  let position = 0
  while (used.has(position)) position++
  assigned.set(key, position); used.add(position)
 }
 return recordFromPairs(assigned)
}
export function syncPharmacyPositions(state) {
 state.pharmacy = state.pharmacy || freshPharmacy()
 state.pharmacy.positions = pharmacyPositions(state)
 return state
}
export function normalizePharmacy(state) {
 state.pharmacy ||= freshPharmacy()
 const pharmacy=state.pharmacy, retired=PHARMACY_RULES.retiredLevels[String(pharmacy.level)]
 if(retired){
  const oldLevel=pharmacy.level
  pharmacy.materials ||= {}
  for(const [id,n] of Object.entries(retired.refund))pharmacy.materials[id]=(pharmacy.materials[id] || 0)+n
  pharmacy.level=retired.level
  pharmacy.retiredUpgrade={level:oldLevel,refund:{...retired.refund}}
 }
 return state
}
export const pharmacyAreaFree = (state, area) => Number.isInteger(area) && area >= 0 && area < pharmacyStage(state).areas && !Object.values(pharmacyPositions(state)).includes(area)
export const firstFreePharmacyArea = state => Array.from({ length: pharmacyStage(state).areas }, (_, area) => area).find(area => pharmacyAreaFree(state, area))
export const pharmacyCanStart = (state,kind) => firstFreePharmacyArea(state) !== undefined && (!kind || pharmacyZoneCount(state,kind)<pharmacyZoneCapacity(state,kind))
export function pharmacyAreaRows(state, jobs = groupAreaJobs(state.jobs)) {
 const positions = pharmacyPositions(state), byPosition = new Map(jobs.map(job => [positions[pharmacyAreaKey(job)], job])), total = pharmacyStage(state).areas
 const rows = Array.from({ length: total }, (_, index) => ({ index, job: byPosition.get(index) || null, legacy: false }))
 for (const [index, job] of [...byPosition].sort((a, b) => a[0] - b[0])) if (index >= total) rows.push({ index, job, legacy: true })
 return rows
}
export function pharmacyUpgradeMaterials(state) {
 return Object.entries(nextPharmacyStage(state)?.cost || {}).map(([id, needed]) => ({ item: materialFor(id), needed, owned: pharmacyState(state).materials[id] || 0 }))
}
export const pharmacyCanUpgrade = state => !!nextPharmacyStage(state) && pharmacyUpgradeMaterials(state).every(row => row.owned >= row.needed)
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? recordFromPairs(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
export const matchesPharmacyRules = rules => !!rules && JSON.stringify(stable(rules)) === JSON.stringify(stable(PHARMACY_RULES))

// Classification is independent of saved physical positions. Old batches keep
// their original IDs/positions/clocks and appear as retained overflow in a zone.
export const pharmacyZone = item => (typeof item==='string'?itemFor(item):item)?.stage==='medicine'?'medicine':'material'
export const pharmacyZoneCapacity = (state,kind) => pharmacyStage(state)[kind==='medicine'?'medicineAreas':'materialAreas']
export const pharmacyZoneCount = (state,kind) => new Set(state.jobs.filter(j=>pharmacyZone(j.item)===kind).map(pharmacyAreaKey)).size
export function pharmacyZoneRows(state,jobs,kind){
 const all=pharmacyAreaRows(state,jobs), quota=pharmacyZoneCapacity(state,kind)
 const rows=all.filter(r=>r.job && pharmacyZone(r.job.item)===kind).map((r,i)=>({...r,legacy:r.legacy || i>=quota}))
 const free=all.filter(r=>!r.job && !r.legacy).slice(0,Math.max(0,quota-rows.length))
 return [...rows,...free]
}
