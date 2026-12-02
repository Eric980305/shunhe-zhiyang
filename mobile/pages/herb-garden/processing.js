import { HERB_CATALOG } from './herb-catalog.js'
import { FORMULA_SUPPLIES } from './case-recipes.js'
import { CULTIVATED_SUPPLIES, NONPLANT_SUPPLY_IDS } from './cultivated-supplies.js'
import { RARE_RAW_MATERIALS, RARE_PREPARATIONS } from './rare-materials.js'
import { MATERIAL_RULES } from './material-state.js'

const cultivation = [...HERB_CATALOG, ...CULTIVATED_SUPPLIES]
export const rawId = id => cultivation.find(crop => crop.id === id)?.harvestId || (id === 'jineijin' ? 'jineijin' : 'raw_' + id)
const harvestNames={chenpi:'成熟橘果',ganjiang:'采收鲜姜',suanzaoren:'成熟酸枣果',baiziren:'成熟侧柏果',zhuru:'采收竹茎',hehuanpi:'采收合欢皮',houpo:'采收厚朴皮',tianhuafen:'采收栝楼根'}
const harvestEnglish={chenpi:'Fresh tangerine fruit',ganjiang:'Fresh ginger harvest',suanzaoren:'Fresh sour jujube fruit',baiziren:'Fresh arborvitae cones',zhuru:'Harvested bamboo stems',hehuanpi:'Harvested Albizia bark',houpo:'Harvested Magnolia bark',tianhuafen:'Harvested Trichosanthes root'}
export const RAW_MATERIALS = cultivation.filter(crop => crop.acquisition !== 'source').map(crop => ({
 id: rawId(crop.id), herbId: crop.id, name: harvestNames[crop.id] || '成熟' + crop.name,
 names: { zh: harvestNames[crop.id] || '成熟' + crop.name, en: harvestEnglish[crop.id] || 'Mature ' + crop.names.en },
 sprite: crop.sprite, artStage: 'mature', stage: 'raw', kind: '成熟药草', rarity: crop.rarity,
 unlock: crop.unlock, price: crop.rawPrice ?? Math.max(1, crop.price - 4), acquisition: 'harvest',
 overview: '由药苗种植成熟后采收，尚未加工为药材饮片。到药坊按对应药用部位加工。',
 source: crop.source, part: crop.part, processing: crop.processing
}))
const localSources = { prepared_paojiang: 'ganjiang', prepared_biandou: 'biandou' }
// Retained only for old stock and unfinished-job refunds, never for new purchases.
const oldSources = FORMULA_SUPPLIES.filter(s => !localSources[s.id] && !s.baseItem).map((s, index) => ({
 id: s.sourceId || 'source_' + s.id.slice(9), name: (s.sourceName || s.name.replace('饮片', '').replace('粉（另包）', '')) + '原料',
 names: s.sourceNames || { zh: s.name.replace('饮片', '') + '原料', en: s.names.en + ' source' },
 sprite: s.sourceSprite ?? 300 + index, artStage: 'material', stage: 'other', kind: '其他药材',
 unlock: s.unlock, price: s.price, acquisition: 'source', rarity: s.rarity, source: s.source
}))
const baseMaterials = HERB_CATALOG.filter(crop => !crop.preparedId).map(crop => ({ ...crop,
 herbId: crop.id, stage: 'prepared', artStage: 'material', kind: '药材饮片', ingredients: { ['raw_' + crop.id]: 1 },
 acquisition: 'processing', seconds: 12 + Math.min(crop.unlock, 18),
 explanation: crop.name + '的成熟药草，经药坊净选、整理和规范加工后成为药材饮片。' + (crop.id === 'dihuang' ? '这里产出干燥的生地黄，不把鲜地黄直接当作生地黄。' : ''),
 steps: ['核对成熟药草', '按药用部位净选整理', '规范加工与检验', '药材饮片入库']
}))
const supplies = FORMULA_SUPPLIES.map((s, index) => ({ ...s,
 herbId: cultivation.find(c => c.preparedId === s.id || c.harvestId === s.baseItem)?.id || s.id,
 price: (HERB_CATALOG.find(c => c.id === localSources[s.id])?.price || s.price) + 4,
 sprite: s.sprite >= 600 ? s.sprite : 400 + index, stage: 'prepared', artStage: 'material', acquisition: 'processing', kind: '炮制饮片',
 seconds: 24, ingredients: { [localSources[s.id] || s.baseItem || s.sourceId || 'source_' + s.id.slice(9)]: 1 },
 explanation: '将对应成熟药草或药材，按' + s.name + '的规格加工；完成后领取，用于读案配伍。',
 steps: ['核对药草或药材与规格', '药坊专业制备', '检验合格', '分类入库']
}))
export const LEGACY_MATERIAL_RECIPES = [
 ...baseMaterials.filter(r => r.id === 'jineijin'),
 ...supplies.filter(r => NONPLANT_SUPPLY_IDS.includes(r.id)), ...RARE_PREPARATIONS
]
const otherNames={jineijin:'Ji Nei Jin',prepared_haipiaoxiao:'Cuttlebone',prepared_wulingzhi:'Wu Ling Zhi',prepared_huashi:'Talc',prepared_quanxie:'Scorpion',prepared_haima:'Seahorse',prepared_lubian:'Lu Bian'}
export const OTHER_MATERIALS = LEGACY_MATERIAL_RECIPES.map(item => {
 const { ingredients, seconds, ...resource } = item
 const name = item.name.replace('饮片', '').replace('药材', '')
 return { ...resource, name, names: { zh: name, en: otherNames[item.id] || item.names?.en || name },
  stage: 'other', kind: '其他药材', acquisition: 'source', artStage: 'material',
  explanation: '动物、矿物等非种植来源的其他药材，在商城购买合格药用规格，可直接用于对应配方或订单。',
  overview: '园内不能通过种植获得的其他药材，从商城购买合格药用规格，可直接用于对应配方或订单。',
  explanations: { zh: '属于动物、矿物等非种植来源材料，购买后进入“其他药材”。配方需要进一步加工时，按该配方规格加工。', en: 'A noncultivated material. Buy the required medicinal form in the shop; it enters Other materials and can be used in matching recipes or orders. Further preparation is required only for a distinct recipe form.' },
  steps: ['核对购买的药用规格', '其他药材入库', '用于对应配方或订单'] }
})
export const MATERIAL_RECIPES = baseMaterials.filter(r => r.id !== 'jineijin')
export const SUPPLY_RECIPES = supplies.filter(r => !NONPLANT_SUPPLY_IDS.includes(r.id))
// Pao Jiang is made from the Lv26 Gan Jiang preparation. Its old Lv12 label
// preceded its own input; retain the recipe/stock IDs and correct only this gate.
SUPPLY_RECIPES.find(r=>r.id==='prepared_paojiang').unlock=HERB_CATALOG.find(c=>c.id==='ganjiang').unlock
const chicken = HERB_CATALOG.find(c => c.id === 'jineijin')
export const LEGACY_RAW_ITEMS = [
 ...oldSources.filter(r => Object.prototype.hasOwnProperty.call(MATERIAL_RULES.aliases, r.id)),
 { ...chicken, id: 'raw_jineijin', stage: 'other', kind: '其他药材' }, ...RARE_RAW_MATERIALS
]
export const SOURCED_MATERIALS = OTHER_MATERIALS
export const RAW_ITEMS = [...RAW_MATERIALS, ...OTHER_MATERIALS]
export const PREPARED_ITEMS = [...MATERIAL_RECIPES, ...SUPPLY_RECIPES]
export const PROCESSING_CAPABILITY = MATERIAL_RULES.capability
