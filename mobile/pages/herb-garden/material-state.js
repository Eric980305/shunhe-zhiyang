// Aliases change presentation/source identities, never quantities or earned money.
export const MATERIAL_RULES = {
 revision: 2,
 capability: 'cultivated-herbs-and-other-materials-v2',
 aliases: {
  mint_leaf: 'bohe', chrysanthemum: 'juhua', hawthorn_slice: 'shanzha', astragalus_slice: 'huangqi',
  raw_jineijin: 'jineijin', source_haipiaoxiao: 'prepared_haipiaoxiao', source_wulingzhi: 'prepared_wulingzhi',
  source_huashi: 'prepared_huashi', source_quanxie: 'prepared_quanxie', source_haima: 'prepared_haima', source_lubian: 'prepared_lubian'
 }
}
export const canonicalMaterialId = id => MATERIAL_RULES.aliases[id] || id
function combine(bag) {
 if (!bag) return
 for (const [oldId, id] of Object.entries(MATERIAL_RULES.aliases)) {
  if (!Object.prototype.hasOwnProperty.call(bag, oldId)) continue
  bag[id] = (bag[id] || 0) + bag[oldId]
  delete bag[oldId]
 }
}
export function normalizeMaterialState(state) {
 combine(state.items)
 combine(state.reserved)
 // Saved prices, rewards, offer IDs and refresh generations stay exactly as quoted.
 for (const offer of state.clinicOrders?.offers || []) combine(offer.needs)
 state.materialRevision = MATERIAL_RULES.revision
 return state
}
