// Legacy parallel batches retain their clocks; new work appends to the tail.
export const WORKSHOP_RULES = { revision: 1, queue: 'same-item-sequential', collection: 'completed-units', maxWorkstations: 6, maxAppend: 30 }
export const matchesWorkshopRules = rules => !!rules && Object.keys(WORKSHOP_RULES).every(key => rules[key] === WORKSHOP_RULES[key])
const batches = job => job.batches || [job]
const unitWork = (job, now) => Math.max(job.collected || 0, Math.min(job.count, (now - job.startedAt) / (job.seconds * 1000)))
export const jobProduced = (job, now) => batches(job).reduce((n, batch) => n + Math.floor(unitWork(batch, now)), 0)
export const jobReady = (job, now) => Math.max(0, jobProduced(job, now) - job.collected)
export const jobEnd = job => Math.max(...batches(job).map(batch => batch.startedAt + batch.count * batch.seconds * 1000))
export const jobWork = (job, now) => batches(job).reduce((n, batch) => n + (batch.seconds > 0 ? unitWork(batch, now) : 0), 0)
export function nextJobUnit(job, now) {
 const times = batches(job).filter(batch => jobProduced(batch, now) < batch.count)
  .map(batch => batch.startedAt + (jobProduced(batch, now) + 1) * batch.seconds * 1000)
 return times.length ? Math.max(0, Math.min(...times) - now) : 0
}
export const jobAreaKey = job => job.areaId || 'legacy:' + job.item
export function groupJobs(jobs, independentAreas = false) {
 const groups = new Map()
 for (const job of jobs) {
  const key = independentAreas ? jobAreaKey(job) : job.item
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(job)
 }
 return [...groups.values()].map(parts => {
  const tail = parts.reduce((last, job) => jobEnd(job) > jobEnd(last) ? job : last)
  return { ...tail, ...(independentAreas ? { areaId: jobAreaKey(tail) } : {}), count: parts.reduce((n, job) => n + job.count, 0), collected: parts.reduce((n, job) => n + job.collected, 0), batches: parts }
 })
}
export const groupAreaJobs = jobs => groupJobs(jobs, true)
