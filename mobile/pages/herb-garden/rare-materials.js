// Purchased game resources. No cultivation identities or clinical doses.
const definitions = [
 {id:'huashi',name:'滑石',en:'Talc',unlock:3,price:24,rarity:'common',source:'https://sys01.lib.hkbu.edu.hk/cmed/mmid/detail.php?pid=B00401',
  zh:'滑石是矿物来源材料，在园内没有药苗。商城购买的是待验收原料，药坊按对应规格整理、检验和分装。',
  english:'Talc is a mineral material with no garden seedling. Purchase the source material, then use the workshop for specification checks, preparation and packing.',
  purpose:{zh:'传统功用包括利水通淋、清热解暑。',en:'Traditional functions include promoting urination and relieving summer heat.'}},
 {id:'quanxie',name:'全蝎',en:'Scorpion',unlock:8,price:40,rarity:'rare',source:'https://sys01.lib.hkbu.edu.hk/cmed/mmid/detail.php?pid=B00386',
  zh:'全蝎是动物来源材料，药材取规定来源的干燥体；不是种植作物。药坊展示质量核验和规范整理，不演示自行处理活蝎。',
  english:'Scorpion is an animal material consisting of the dried body from its specified source. It has no garden seedling. The workshop models quality checks and professional preparation.',
  purpose:{zh:'传统功用包括息风镇痉、通络止痛；本品有毒性。',en:'Traditionally used to settle wind, relieve spasms and ease pain; it is a toxic medicinal material.'}},
 {id:'haima',name:'海马',en:'Seahorse',unlock:12,price:64,rarity:'rare',source:'https://sys01.lib.hkbu.edu.hk/cmed/mmid/detail.php?pid=B00377',
  zh:'海马是动物来源材料，药用来源为规定海马种类的干燥体。在园内通过原料商城采办，再由药坊验收整理。',
  english:'Seahorse is an animal material obtained from the dried bodies of specified seahorse species. In this garden it is purchased, then checked and prepared at the workshop.',
  purpose:{zh:'传统功用包括温肾助阳、散结消肿。',en:'Traditional functions include warming kidney yang and dispersing swelling.'}},
 {id:'lubian',name:'鹿鞭',en:'Lu Bian',unlock:16,price:80,rarity:'epic',source:'https://yjj.beijing.gov.cn/yjj/zwhd17/zjdc38/325866649/2022062414302068705.pdf',
  zh:'鹿鞭为鹿科动物规定药用部位的干燥品，属于动物来源材料。所引地方标准资料记为原品入药；这里的药坊环节是验收、检验和分装，不额外虚构炮制。',
  english:'Lu Bian is a dried deer-derived medicinal material. The cited local-standard material describes use in its original form. The game workshop performs acceptance, quality checks and packing without inventing an additional processing method.',
  purpose:{zh:'传统功用包括补肾阳、益精血。',en:'Traditional functions include supporting kidney yang and nourishing essence and blood.'}}
]
const steps=['核对采办来源','核验药材规格','专业整理与质量检验','合格原品分装入库']
export const RARE_RAW_MATERIALS=definitions.map((d,i)=>({
 id:'source_'+d.id,name:d.name+'原料',names:{zh:d.name+'原料',en:d.en+' source material'},
 sprite:900+i,stage:'raw',artStage:'mature',kind:'采办原料',acquisition:'source',unlock:d.unlock,price:d.price,rarity:d.rarity,
 overview:d.zh,explanations:{zh:d.zh,en:d.english},purpose:d.purpose,source:d.source,steps
}))
export const RARE_PREPARATIONS=definitions.map((d,i)=>({
 id:'prepared_'+d.id,name:d.name+'药材',names:{zh:d.name+'药材',en:d.en+' medicinal material'},
 sprite:904+i,stage:'prepared',artStage:'material',kind:'验收药材',acquisition:'processing',unlock:d.unlock,price:d.price+4,rarity:d.rarity,
 seconds:24+i*4,ingredients:{['source_'+d.id]:1},explanation:d.zh,explanations:{zh:d.zh,en:d.english},purpose:d.purpose,source:d.source,steps
}))
