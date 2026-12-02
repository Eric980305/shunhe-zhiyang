import { FORMULA_SUPPLIES } from './case-recipes.js'

export const NONPLANT_SUPPLY_IDS = ['prepared_haipiaoxiao', 'prepared_wulingzhi']
const local = ['prepared_paojiang', 'prepared_biandou']
// Keep the existing harvested-stock IDs and artwork when adding cultivation.
// A second processing form (roasted yam, for example) is never a new plant.
const sources = FORMULA_SUPPLIES.filter(item => !local.includes(item.id) && !item.baseItem)
const seedNames = { zhuru: '竹苗', guya: '谷芽育芽包', qiaomaihuafen: '荞麦种子', puhuang: '香蒲苗', hehuanpi:'合欢树苗', houpo:'厚朴树苗', hongzao:'枣树苗', nvzhenzi:'女贞树苗', tianhuafen:'栝楼苗（取根）', aiye:'艾草苗', difuzi:'地肤苗', zhiqiao:'酸橙树苗（取枳壳）', zhishi:'酸橙树苗（取枳实）' }
export const CULTIVATED_SUPPLIES = sources.flatMap((item, index) => {
 if (NONPLANT_SUPPLY_IDS.includes(item.id)) return []
 const id = item.id.slice(9), name = item.sourceName || item.name.replace('饮片', '').replace('粉（另包）', '')
 return [{ id, name, names: { zh: name, en: (item.sourceNames?.en || item.names.en.replace(' slices', '').replace(' (separate pack)', '')).replace(/ raw source$| source material$/, '') },
  preparedId: item.id, harvestId: item.sourceId || 'source_' + id,
  sprite: item.sourceSprite ?? 300 + index, unlock: item.unlock, acquisition: 'grow',
  seedName: seedNames[id] || name + '苗', seedUnit: seedNames[id]?.endsWith('包') || seedNames[id]?.endsWith('种子') ? '包' : '株',
  seedPrice: item.price * 4, seconds: item.unlock <= 12 ? 360 : 360 + (item.unlock - 12) * 24, yield: 5,
  price: item.price + 4, rawPrice: item.price, rarity: item.rarity,
  part: '对应药用部位', cultivation: '将药苗种入空畦，成熟后采收对应药用部位；游戏生长时间经过压缩。',
  overview: '种植获得成熟药草，在药坊加工为' + item.name + '，再用于游戏配伍。',
  processing: item.processing || ['对应药用部位采收', '药坊净选加工', '检验入库'], source: id === 'shanyao' ? 'https://nyncw.sh.gov.cn/bwbdzzl/20190215/0009-114508.html' : item.source,
  supplyCrop: true }]
})
