/** Bounded same-session navigation only; learning records keep their existing stores. */
export const clinicReadingContext = { origin: null, restore: null, parent: null }
const page = '/pages/casebook/casebook'
const keys = ['view', 'formula', 'constitution', 'pattern', 'topic', 'query', 'reading']
const booleanFields = ['formulaContextExpanded', 'ratioExpanded', 'doseHelpExpanded', 'flowDetailsExpanded', 'processingGlossaryExpanded', 'followupProcessingExpanded', 'guideExpanded', 'sourceExpanded']
const textFields = ['selectedProcessingMethodId', 'extraProcessingName', 'expandedFollowupKey', 'selectedHerbId', 'browseMode']
export function normalizeReadingReturn(value, depth = 0) {
 if (!value || typeof value !== 'object' || value.version !== undefined && value.version !== 1 || typeof value.route !== 'string' || value.route.length > 1800) return null
 const [path, query, extra] = value.route.split('?')
 if (path !== page || extra !== undefined || value.route.includes('#')) return null
 const seen = []
 if (query !== undefined) for (const item of query.split('&')) {
  const index = item.indexOf('='), key = item.slice(0, index)
  if (index < 1 || !keys.includes(key) || seen.includes(key)) return null
  try { decodeURIComponent(item.slice(index + 1)) } catch { return null }
  seen.push(key)
 }
 const view = {}, input = value.view || {}
 for (const key of booleanFields) view[key] = input[key] === true
 for (const key of textFields) view[key] = typeof input[key] === 'string' ? input[key].slice(0, 80) : ''
 view.browseMode = input.browseMode === 'patterns' ? 'patterns' : 'constitutions'
 if (!view.selectedProcessingMethodId) view.selectedProcessingMethodId = 'clean'
 view.expandedPreparationIndex = Number.isInteger(input.expandedPreparationIndex) && input.expandedPreparationIndex >= -1 && input.expandedPreparationIndex <= 100 ? input.expandedPreparationIndex : -1
 const title = value.title || {}, formula = value.formulaView || {}
 return { version: 1, route: value.route, kind: value.kind === 'formula' ? 'formula' : 'casebook',
  title: { zh: typeof title.zh === 'string' ? title.zh.slice(0, 120) : '医案簿', en: typeof title.en === 'string' ? title.en.slice(0, 160) : 'Casebook' },
  scrollTop: Number.isFinite(value.scrollTop) && value.scrollTop >= 0 ? Math.min(1000000, value.scrollTop) : 0, view,
  formulaView: { ingredientsOpen: formula.ingredientsOpen === true, moreOpen: formula.moreOpen === true, showAll: formula.showAll === true },
  parent: depth === 0 ? normalizeReadingReturn(value.parent, 1) : null }
}
