// Game quantities and timers are fictional. No clinical doses are encoded here.
import { canonicalMaterialId } from './material-state.js'
import { auditRecipeValues, auditEconomy } from './economy.js'
import { HERB_CATALOG } from './herb-catalog.js'
import { CULTIVATED_SUPPLIES } from './cultivated-supplies.js'
import { FORMULA_SUPPLIES, CASE_RECIPES } from './case-recipes.js'
import { RAW_ITEMS, RAW_MATERIALS, SOURCED_MATERIALS, MATERIAL_RECIPES, SUPPLY_RECIPES, OTHER_MATERIALS, LEGACY_MATERIAL_RECIPES, LEGACY_RAW_ITEMS } from './processing.js'
export { FORMULA_SUPPLIES, RAW_ITEMS, RAW_MATERIALS, SOURCED_MATERIALS, OTHER_MATERIALS }
export { MATERIAL_RULES, canonicalMaterialId } from './material-state.js'
export const CROPS = [...HERB_CATALOG, ...CULTIVATED_SUPPLIES]

const recipe = (id, name, sprite, unlock, seconds, price, ingredients, kind, pattern, explanation, steps, source) => ({ id, name, sprite, unlock, seconds, price, ingredients, kind, pattern, explanation, steps, source })
export const RECIPES = [
 recipe('mint_leaf', '薄荷饮片', 0, 1, 12, 22, { bohe: 2 }, '饮片', '风热类的课堂比较情境', '收获的药材需要净制、干燥并检验，不能把鲜苗直接当合格饮片。薄荷的芳香特点也是认识后下概念的线索。', ['收料净选', '整理切制', '规范干燥', '检验分装'], 'https://wjw.beijing.gov.cn/bmfw_20143/jkzs/jksh/202307/t20230714_3162915.html'),
 recipe('chrysanthemum', '菊花饮片', 2, 2, 16, 40, { juhua: 2 }, '饮片', '风热与目部不适的课堂比较', '药用部分是花序。游戏药坊展示采花、整理、干燥、检验的流程；不能凭花色识别实物或判断适用。', ['花序净选', '按品种加工', '规范干燥', '检验分装'], 'https://herbaltcm.sn.polyu.edu.hk/tc/herbal/chrysanthemum-flower'),
 recipe('hawthorn_slice', '山楂片', 3, 3, 20, 50, { shanzha: 2 }, '饮片', '食积类的课堂比较情境', '原料成熟果实经净选、切片、干燥成为饮片。炒制、炒焦属于进一步加工，不能把几种规格混用。', ['净选成熟果实', '切片', '干燥', '检验包装'], 'https://zyj.beijing.gov.cn/sy/ccjy/202103/t20210316_2308936.html'),
 recipe('roasted_licorice', '炙甘草', 14, 5, 30, 70, { gancao: 2 }, '炮制饮片', '脾气虚等传统学习情境', '取甘草饮片按规范以炼蜜辅助炒制，认识蜜炙后传统上补中益气等侧重。辅料与专业加工成本已计入游戏药坊费用；图示并非居家操作参数。', ['甘草片净选', '炼蜜拌润', '依规范蜜炙', '冷却检验'], 'https://shennongalpha.westlake.edu.cn/knowledge/nmm-00n2'),
 recipe('astragalus_slice', '黄芪片', 6, 6, 24, 80, { huangqi: 2 }, '饮片', '益气固表的课堂比较情境', '根类药材的净选、洗润、切片和干燥，均是由原药材成为饮片的环节。生用与蜜炙是不同规格。', ['净选分档', '洗润切片', '干燥', '检验包装'], 'https://zyj.beijing.gov.cn/sy/wxxw/201912/t20191219_1322328.html'),
 recipe('yupingfeng', '玉屏风散', 13, 9, 45, 240, { huangqi: 2, baizhu: 2, fangfeng: 1 }, '经典方剂', '表虚自汗的虚构辨证情境', '黄芪、白术、防风构成经典配伍。传统思路为益气固表止汗；并非所有多汗或感冒都适合。游戏数量只用于资源消耗，不是实际配方比例。', ['分别制备饮片', '干燥粉碎过筛', '按游戏配方混合', '检验分装'], 'https://sys01.lib.hkbu.edu.hk/cmed/cmfid/detail.php?id=F00071'),
 recipe('shengmai', '生脉散', 13, 12, 55, 380, { renshen: 2, maidong: 2, wuweizi: 1 }, '经典方剂', '气阴两虚的虚构辨证情境', '以人参、麦冬、五味子认识益气、养阴与收敛的配伍关系。不能把气短、口渴等单个表现直接等同于气阴两虚。', ['核对三味饮片', '按游戏配方合料', '药坊模拟煎制', '滤出汤液入库'], 'https://sys01.lib.hkbu.edu.hk/cmed/cmfid/detail.php?id=F00070'),
 recipe('sijunzi', '四君子汤', 13, 12, 60, 480, { renshen: 2, baizhu: 2, fuling: 2, roasted_licorice: 1 }, '经典方剂', '脾胃气虚的虚构辨证情境', '本条采用《太平惠民和剂局方》学习版本：人参、白术、茯苓、炙甘草。不同文献或制剂规格可有差异。传统重在益气健脾；真实用药需辨证，游戏制作份数不是服药剂数。', ['分别备好饮片', '核对炙甘草规格', '药坊模拟煎制', '滤出汤液入库'], 'https://sys01.lib.hkbu.edu.hk/cmed/cmfid/detail.php?id=F00067')
]
export const TIERS = [{ min: 1, max: 5, name: '初识药圃' }, { min: 6, max: 10, name: '百草新园' }, { min: 11, max: 20, name: '药香田庄' }, { min: 21, max: 30, name: '本草桃源' }]
export const RULES = { energyCap: 120, stealCost: 20, energySeconds: 180, adEnergy: 10, adDailyLimit: 10, maxLevel: 30, maxPlots: 12, maxBatch: 30 }
RECIPES.forEach((r,i)=>{r.stage=i<5?'prepared':'medicine';r.artStage='material';r.sprite=i>=5?500+i-5:506+i})
for(const [id,zh,en] of [['yupingfeng','益气固表止汗。','Support qi, secure the exterior and reduce sweating in its traditional pattern.'],['shengmai','益气养阴。','Support qi and nourish yin.'],['sijunzi','益气健脾。','Support qi and the spleen.']])RECIPES.find(r=>r.id===id).purpose={zh,en}
RECIPES.push(...MATERIAL_RECIPES,...SUPPLY_RECIPES)
CASE_RECIPES.forEach((r,i)=>{r.stage='medicine';if(i<3)r.sprite=503+i})
CASE_RECIPES.forEach(recipe => { recipe.price = Object.entries(recipe.ingredients).reduce((sum,[id,n])=>sum+n*([...CROPS,...RECIPES,...FORMULA_SUPPLIES].find(item=>item.id===id)?.price || 0),0)+24; RECIPES.push(recipe) })
auditRecipeValues(RECIPES,RAW_ITEMS,CROPS)
// Consolidate duplicate forms while retaining their exact old recipes for jobs/refunds.
export const LEGACY_RECIPES = [...LEGACY_MATERIAL_RECIPES]
for (const [id, canonical] of Object.entries({mint_leaf:'bohe',chrysanthemum:'juhua',hawthorn_slice:'shanzha',astragalus_slice:'huangqi'})) {
 const index=RECIPES.findIndex(r=>r.id===id), old=RECIPES[index], target=RECIPES.find(r=>r.id===canonical)
 target.name=old.name;target.names={zh:old.name,en:{bohe:'Bo He prepared herb',juhua:'Ju Hua prepared flowers',shanzha:'Shan Zha slices',huangqi:'Huang Qi slices'}[canonical]}
 target.price=Math.max(target.price,old.price);target.sprite=old.sprite;target.explanation=old.explanation;target.steps=old.steps
 LEGACY_RECIPES.push({...old,retired:true});RECIPES.splice(index,1)
}
for(const recipe of RECIPES)if(recipe.stage==='prepared' && !recipe.name.endsWith('片') && CROPS.some(c=>c.id===recipe.id)){
 recipe.name=(recipe.id==='dihuang'?'生地黄':recipe.name)+'饮片';recipe.names={zh:recipe.name,en:(recipe.names?.en || recipe.id)+' prepared herb'}
}
export const recipeFor = id => RECIPES.find(x=>x.id===id) || LEGACY_RECIPES.find(x=>x.id===id)
export const itemFor = id => RECIPES.find(x => x.id === id) || RAW_ITEMS.find(x=>x.id===id) || LEGACY_RECIPES.find(x=>x.id===id) || LEGACY_RAW_ITEMS.find(x=>x.id===id) || CROPS.find(x => x.id === id)
export const ECONOMY_RULES = auditEconomy(RECIPES,RAW_ITEMS,CROPS)
export const PREPARED_ITEMS = RECIPES.filter(r=>r.stage==='prepared')
export const MEDICINES = RECIPES.filter(r=>r.stage==='medicine')
export const tierFor = level => TIERS.find(x => level >= x.min && level <= x.max) || TIERS[0]
export { LAND, unlockedPlots, unlockedPlotIndices, plotNumber, plotUnlockLevel, plotUnlocked, matchesLandRules } from './land.js'
export const upgradeCost = level => 80 + level * level * 15
export const upgradeXP = level => level * 20
export const seedName = crop => crop.seedName || (crop.id === 'fuling' ? '茯苓菌种包' : crop.name + '苗')
export const PATIENTS = [
 { name: '采药人 · 阿青', sprite: 0, text: '上山归来有些咽痒、头胀。故事里的师傅已辨为风热外感，请备薄荷这味药材。', item: 'bohe', count: 3, bonus: 18, xp: 15, note: '剧情辨证：风热外感。薄荷在配伍中偏于疏散风热、清利头目。' },
 { name: '药堂访客 · 林伯', sprite: 2, text: '近日头胀、眼涩。师傅在这则故事中辨为风热上扰，药单需要菊花饮片。', item: 'chrysanthemum', count: 2, bonus: 35, xp: 20, note: '剧情辨证：风热上扰。认识菊花疏散风热、平肝明目的传统用途。' },
 { name: '街坊药师 · 沈娘', sprite: 3, text: '节日吃得过多，脘腹饱胀。故事里的师傅已辨为食积，药单需要山楂片。', item: 'hawthorn_slice', count: 2, bonus: 45, xp: 22, note: '剧情辨证：食积。山楂片用于认识消食化积，生片与炒制规格有别。' },
 { name: '师傅门诊 · 周先生', sprite: 13, text: '平日容易自汗、怕风。故事中的师傅已辨为表虚自汗，请按药单备玉屏风散。', item: 'yupingfeng', count: 1, bonus: 100, xp: 45, note: '配伍讲解：黄芪、白术益气，配防风，学习益气固表止汗的传统思路。' },
 { name: '师傅门诊 · 许先生', sprite: 13, text: '劳累后气短、口渴。故事中的师傅已辨为气阴两虚，药单需要生脉散。', item: 'shengmai', count: 1, bonus: 120, xp: 50, note: '配伍讲解：人参益气、麦冬养阴，五味子收敛，三味共同认识益气生津。' },
 { name: '师傅门诊 · 柳姑娘', sprite: 13, text: '近来食少、乏力。故事中的师傅已辨为脾胃气虚，请备一份四君子汤。', item: 'sijunzi', count: 1, bonus: 150, xp: 55, note: '配伍讲解：人参、白术、茯苓、炙甘草，学习益气健脾的传统思路。' }
]

PATIENTS.forEach(order=>{order.item=canonicalMaterialId(order.item)})
