import { itemFor, RECIPES } from './catalog.js'
import {herbUnlocked} from './growth.js'
import { sortByUnlockedValue } from './presentation.js'
import { jobEnd } from './workshop.js'
import { PHARMACY_RULES, pharmacyLimit } from './pharmacy-building.js'

// The reference's selector previews the same capped transaction the server accepts.
export function productionMaximum(state, recipe) {
 if (!recipe || !herbUnlocked(recipe,state)) return 0
 return Math.max(0, Math.min(pharmacyLimit(recipe), Math.floor(state.coins / PHARMACY_RULES.feePerUnit), ...Object.entries(recipe.ingredients).map(([id, n]) => Math.floor((state.items[id] || 0) / n))))
}
export function productionQuote(state, recipe, count) {
 const maximum = productionMaximum(state, recipe), number = Number(count)
 const valid = /^\d+$/.test(String(count)) && Number.isSafeInteger(number) && number > 0 && number <= maximum
 return { valid, count: valid ? number : 0, maximum, coins: valid ? number * PHARMACY_RULES.feePerUnit : 0, milliseconds: valid ? number * recipe.seconds * 1000 : 0 }
}
export const productionRecipes = state => sortByUnlockedValue(RECIPES, state)
export function productionMaterials(state, recipe, count) {
 return Object.entries(recipe?.ingredients || {}).map(([id, n]) => ({ item: itemFor(id), owned: state.items[id] || 0, needed: n * Math.max(1, Number(count) || 1) }))
}
export function pharmacyTime(milliseconds) {
 const seconds = Math.max(0, Math.ceil(milliseconds / 1000)), hours = Math.floor(seconds / 3600)
 return [hours, Math.floor(seconds % 3600 / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}
export function nextProductionEnd(jobs, recipe, now, count) {
 const ends = jobs.filter(job => job.item === recipe?.id).map(jobEnd)
 return Math.max(now, ...ends) + Math.max(0, Number(count) || 0) * (recipe?.seconds || 0) * 1000
}
