import {EXTRA_SUPPLIES,EXTRA_CASE_RECIPES} from './case-expansion.js'
// Reading-linked game resources. Counts are game units, never prescription doses.
const base='https://www.qzzyy.org.cn/gwzz_mlzyccgzs_zmgfjsmlzyyzjccgzs_ylal/'
const supply=(id,name,en,unlock,price=18)=>({id,name,names:{zh:name,en},unlock,price,sprite:15,kind:'配方饮片',acquisition:'prepared',rarity:'common',part:'专业制备饮片',overview:'按读案处方规格采办的合格饮片；由药坊加工后入库，用于相应的游戏配伍。',processing:['核对品名与规格','专业制备与检验','采办入库'],source:base+'010040200002664.html'})
export const FORMULA_SUPPLIES=[
 supply('prepared_muxiang','木香饮片','Mu Xiang slices',12),supply('prepared_banxia','半夏饮片','Prepared Ban Xia',12),
 supply('prepared_houpo','厚朴饮片','Hou Po slices',12),supply('prepared_cangzhu','苍术饮片','Cang Zhu slices',12),
 supply('prepared_huoxiang','藿香饮片','Huo Xiang',12),supply('prepared_haipiaoxiao','海螵蛸饮片','Hai Piao Xiao',12),
 supply('prepared_paojiang','炮姜','Pao Jiang',12),supply('prepared_huanglian','黄连饮片','Huang Lian',15,24),
 supply('prepared_biandou','炒扁豆','Roasted Bian Dou',15),supply('prepared_shashen','沙参饮片','Sha Shen',18),
 supply('prepared_shihu','石斛饮片','Shi Hu',18,24),supply('prepared_yuzhu','玉竹饮片','Yu Zhu',18),
 supply('prepared_huangjing','黄精饮片','Huang Jing',18),supply('prepared_tianhuafen','天花粉饮片','Tian Hua Fen',18),
 supply('prepared_xiangfu','香附饮片','Xiang Fu',18),supply('prepared_sanqi','三七粉（另包）','San Qi powder (separate pack)',18,24)
]
const units=ids=>ids.reduce((result,id)=>{result[id]=1;return result},{})
const formula=(id,name,en,unlock,seconds,ids,caseId,source,explanation,steps)=>({id,name,names:{zh:name,en},sprite:13,unlock,seconds,price:0,ingredients:units(ids),kind:'读案配伍',rarity:unlock>=18?'epic':'rare',caseId,source,explanation,steps,pattern:'结合读案学习配伍与加工规格；每份只代表游戏产物。'})
export const CASE_RECIPES=[
 formula('case_xiangsha','香砂六君子汤（读案加减）','Xiang Sha Liu Jun Zi Tang (case)',12,70,
  ['prepared_muxiang','sharen','dangshen','baizhu','fuling','prepared_banxia','chenpi','prepared_houpo','prepared_cangzhu','prepared_huoxiang','prepared_haipiaoxiao','prepared_paojiang','gancao'],
  'fullness-20250307',base+'010040200002664.html',
  '对应读案“食后胃胀与便难”的原案加减，并非所有香砂六君子汤都固定这13味。保留生白术、炮姜和甘草原名；木香、砂仁按原案后下。',
  ['核对原案13味及加工规格','分别备妥合格饮片','模拟煎制，木香与砂仁后下','检验汤液，作为游戏产物入库']),
 formula('case_lianli','连理汤（读案加减）','Lian Li Tang (case)',15,80,
  ['prepared_huanglian','dangshen','baizhu','ganjiang','roasted_licorice','fuling','prepared_biandou','qianshi','yiyiren','prepared_huoxiang','fangfeng'],
  'diarrhea-202205',base+'010040200002964.html',
  '对应读案“怕冷腹泻，却见红舌黄苔”首诊的11味加减。比较干姜与黄连寒温并用，炙甘草和炒扁豆必须按处方规格选择；三诊才加入的炒淮山不混入首方。',
  ['核对首诊11味','备好炙甘草与炒扁豆','按原案配伍模拟煎制','检验汤液，作为游戏产物入库']),
 formula('case_qiyin','益气滋阴生津方（读案配伍）','Qi-yin and fluid formula (case)',18,90,
  ['huangqi','baizhu','fuling','prepared_shashen','maidong','prepared_shihu','prepared_yuzhu','prepared_huangjing','prepared_tianhuafen','gouqi','chuanxiong','prepared_xiangfu','gancao','prepared_sanqi'],
  'dryness-20160927','https://www.lnzxy.com/news/458.html',
  '对应读案“四年口干、鼻干、眼干”的个案配伍，不是固定成药名。13味汤剂与另包三七粉共同组成游戏交付套装；三七粉保持另包，不混入合煎。',
  ['核对原案13味汤剂与另包粉剂','汤剂饮片分别备妥','模拟合煎13味，三七粉另包','汤液与另包粉剂配套入库'])
]
CASE_RECIPES[2].separateIngredients=['prepared_sanqi']
FORMULA_SUPPLIES.forEach(s=>{if(['prepared_huanglian','prepared_biandou'].includes(s.id))s.source=CASE_RECIPES[1].source;if(s.unlock===18)s.source=CASE_RECIPES[2].source})

CASE_RECIPES.forEach((r,i)=>{r.shortName=['香砂六君子汤','连理汤','益气滋阴生津方'][i]})

Object.assign(CASE_RECIPES.find(r=>r.id==="case_xiangsha"),{"purpose":{"zh":"健脾益气，化湿理气，和胃降逆。","en":"Support spleen qi, transform dampness, regulate qi and settle stomach counterflow."},"readingTitle":{"zh":"食后胃胀与便难","en":"Fullness after meals and difficult stools"}})

Object.assign(CASE_RECIPES.find(r=>r.id==="case_lianli"),{"purpose":{"zh":"温中补虚，清热化湿。","en":"Warm/support the middle while clearing heat and dampness."},"readingTitle":{"zh":"怕冷腹泻，却见红舌黄苔","en":"Chilly diarrhea with red tongue and yellow coating"}})

Object.assign(CASE_RECIPES.find(r=>r.id==="case_qiyin"),{"purpose":{"zh":"益气滋阴生津。","en":"Replenish qi, nourish yin and generate fluids."},"readingTitle":{"zh":"四年口干、鼻干、眼干","en":"Four years of dry mouth, nose and eyes"}})

FORMULA_SUPPLIES.push(...EXTRA_SUPPLIES)
CASE_RECIPES.push(...EXTRA_CASE_RECIPES)
