// Physical plot IDs stay fixed so existing crops and neighbor links survive.
// Follow the four screenshot arrows: right, left, right, left.
export const LAND = Object.freeze({
 revision: 2,
 order: Object.freeze([0, 1, 2, 5, 4, 3, 6, 7, 8, 11, 10, 9]),
 stages: Object.freeze([
  Object.freeze({ level: 1, total: 3 }),
  Object.freeze({ level: 3, total: 5 }),
  Object.freeze({ level: 6, total: 8 }),
  Object.freeze({ level: 10, total: 12 })
 ])
})
export const unlockedPlots = level => LAND.stages.reduce((n, stage) => level >= stage.level ? stage.total : n, 0)
export const unlockedPlotIndices = level => LAND.order.slice(0, unlockedPlots(level))
export const plotNumber = index => LAND.order.indexOf(index) + 1
export function plotUnlockLevel(index) {
 const number = plotNumber(index)
 return number ? LAND.stages.find(stage => stage.total >= number).level : Infinity
}
export const plotUnlocked = (index, level) => Number.isInteger(index) && plotNumber(index) > 0 && level >= plotUnlockLevel(index)
export function matchesLandRules(rules) {
 return !!rules && rules.revision === LAND.revision &&
  Array.isArray(rules.order) && rules.order.join(',') === LAND.order.join(',') &&
  Array.isArray(rules.stages) && rules.stages.length === LAND.stages.length &&
  rules.stages.every((stage, i) => stage.level === LAND.stages[i].level && stage.total === LAND.stages[i].total)
}
