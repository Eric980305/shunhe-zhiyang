// Initial-prescription reading aids. The original record is never rewritten.
const t = (zh, en) => ({ zh, en })

export const DECOCTION_REFERENCES = [
 { id: 'sequence', title: t('北京市卫健委 · 中药房药师讲煎服顺序', 'Beijing Health Commission · pharmacist guide to decoction'), url: 'https://wjw.beijing.gov.cn/bmfw_20143/jkzs/jksh/202608/t20260825_4835811.html' },
 { id: 'standard', title: t('辽宁省卫健委 · 煎药方法与特殊煎法', 'Liaoning Health Commission · standard and special handling'), url: 'https://wsjk.ln.gov.cn/wsjk/index/syxwxx/zwgk/D38CFC778E0D4544AC539B76EE7F9B12/index.shtml' },
 { id: 'sharen', title: t('国家中药饮片炮制规范 · 砂仁', 'National medicinal-slice processing standard · Sha Ren'), url: 'https://yjj.gansu.gov.cn/yjj/zyypbzgf/202301/68443043/files/2c01f47e792b4999b7899f23a5333d82.pdf' },
 { id: 'suanzaoren', title: t('国家医保局 · 酸枣仁用时捣碎', 'National Healthcare Security Administration · Suan Zao Ren preparation'), url: 'https://www.nhsa.gov.cn/art/2025/7/13/art_14_17219.html' }
]

// Values explicitly recorded in the initial administration, not guessed from a formula.
const INITIAL_COURSES = {
 'fullness-20250307': { doses: 5, daily: 1, volumeMl: 400 },
 'insomnia-20180308': { doses: 6, daily: 1, volumeMl: 400 },
 'insomnia-20130823': { doses: 7, daily: 1, volumeMl: null },
 'dizziness-20181120': { doses: 7, daily: 1, volumeMl: null },
 'dryness-20160927': { doses: 14, daily: 1, volumeMl: 400 },
 'eczema-20111110': { doses: null, daily: null, volumeMl: null },
 'diarrhea-202205': { doses: 3, daily: 1, volumeMl: null },
 'dysmenorrhea-20230715': { doses: 8, daily: 1, volumeMl: null }
}

function preparationFor(drug, index) {
 const name = drug.name.zh, instruction = drug.instruction.zh
 const method = instruction.includes('后下') ? 'late' : instruction.includes('包煎') ? 'bag' : 'unmarked'
 let preparation = t('按原名配药房合格饮片，核对净制、切制及药袋标识。', 'Use the dispensed medicinal slices under this exact name; check their preparation and bag label.')
 let summary = t('药房饮片', 'Dispensed slices'), confirm = false, referenceIds = []
 if (/^(炒|炙|炮)/.test(name)) {
  summary = t('取已加工的' + name, 'Use the named prepared form')
  preparation = t('由药房提供“' + name + '”饮片，煎前无需再自行炒、炙或炮制；不能按原料名替换。', 'Obtain the exact prepared form from the dispensary. It is already processed; do not roast or otherwise reprocess it at home or replace it with its starting material.')
 } else if (name.startsWith('生')) {
  summary = t('保留“生”品规格', 'Keep the specified raw form')
  preparation = t('按原方取“' + name + '”饮片。“生”是规格名，不另行改炒；按药袋要求入煎。', 'Use the exact raw-form medicinal slices named in the record. Do not change them to a roasted form; follow the dispensing instructions.')
 }
 if (name === '法夏') {
  summary = t('法半夏饮片', 'Prepared Fa Ban Xia')
  preparation = t('法夏即法半夏，使用药房已按规范炮制的饮片；煎前不再自行加工，也不换成生半夏。', 'Fa Xia means Fa Ban Xia. Use the professionally processed medicinal slices; no home processing or substitution with raw Ban Xia.')
 }
 if (name === '半夏') {
  summary = t('炮制规格须核对', 'Confirm the prepared form')
  preparation = t('原方只写“半夏”，请药师明确应付的炮制规格及煎法，再按药袋使用；本页不擅自改写为某一种半夏。', 'The source names only Ban Xia. Have the pharmacist identify the intended processed form and handling before use; this page does not select a substitute form.')
  confirm = true
 }
 if (name === '砂仁') {
  summary = t('临用捣碎，另放', 'Crush shortly before use; set aside')
  preparation = t('按药房给付规格准备：完整果实临用捣碎、去壳取仁，已处理的不再重复；原方用量按药袋核对。本案注明后下，先与普通药分开放。', 'Check the dispensed form: whole fruits are crushed shortly before use and kernels freed from the shell as specified; already prepared kernels need no repeated processing. Confirm the labelled amount. This case marks late addition, so keep it separate initially.')
  referenceIds = ['sharen']
 }
 if (name === '酸枣仁') {
  summary = t('临用捣碎', 'Crush shortly before use')
  preparation = t('原方写酸枣仁，保留该名称，不能自动换成炒酸枣仁。用时捣碎；若药房已经捣碎，不重复研成细粉。', 'Keep the recorded Suan Zao Ren form rather than substituting the roasted form. Crush shortly before use; if already crushed by the dispensary, do not grind it into a fine powder.')
  referenceIds = ['suanzaoren']
 }
 if (name === '海螵蛸') {
  summary = t('核对块片与分包标识', 'Check slices and handling label')
  preparation = t('取药房处理好的海螵蛸饮片，核对是否另包、是否标注打碎或先煎。原案未注明这些要求，本页不因其为贝壳类就自动添加先煎时间。', 'Use the dispensed Hai Piao Xiao slices. Check any separate packaging, crushing or pre-decoction instructions. The case does not specify these, so no pre-boiling time is invented.')
  confirm = true
 }
 if (['藿香', '木香', '肉桂', '钩藤', '石斛'].includes(name) && method === 'unmarked') {
  summary = t('特殊煎法按药袋核对', 'Confirm special handling on the label')
  preparation = t('原案未给“' + name + '”注明特殊煎法。是否后下或有其他处理，请按处方与药袋向药师核对，不把通用经验补写成原医嘱。', 'The record does not specify special handling for this ingredient. Confirm late addition or other requirements with the dispensing pharmacist; a general convention is not treated as the original instruction.')
  confirm = true
 }
 if (name === '荞麦花粉') {
  summary = t('给药方式须核对', 'Confirm the administration method')
  preparation = t('原案未明确花粉的包装及给药方式。请药师核对是否包煎、冲服或其他用法，不能仅凭“粉”字擅自决定。', 'The source does not clarify the pollen’s packaging or administration. Have the pharmacist confirm bag-decoction, separate administration or another method rather than inferring it from the name.')
  confirm = true
 }
 if (drug.unit === 'slice' || drug.unit === 'fruit') {
  summary = t(drug.unit === 'slice' ? '按片准备' : '按枚准备', drug.unit === 'slice' ? 'Count slices' : 'Count fruits')
  preparation = t('按原方的片、枚计数，不折算成克；使用药房已配好的药材，其他处理按药袋标识。', 'Keep the recorded slice or fruit count without converting it to grams. Use the dispensed material and follow its handling label.')
 }
 if (method === 'bag') {
  summary = t('药用煎药袋包好', 'Close in a medicinal decoction bag')
  preparation = t('除去不用于煎煮的外包装，按药房标识装入药用包煎袋并闭合，连袋与普通药同煎；一、二煎均保留药袋。', 'Remove non-decoction outer packaging, close the ingredient in the medicinal bag specified by the dispensary, and decoct the closed bag with the regular materials in both boils.')
  referenceIds = ['sequence', 'standard']
 }
 if (method === 'late' && name !== '砂仁') {
  summary = t('先分开放，末段加入', 'Set aside for late addition')
  preparation = t('使用药房配好的“' + name + '”饮片，按后下标识另放，不与普通药同时开始煎煮。', 'Use the dispensed material and set it aside under its late-addition label rather than starting it with the regular ingredients.')
 }
 return { index, drug, method, summary, preparation, confirm, referenceIds }
}

/** Explain the recorded initial set and clearly label supplementary timing. */
export function casebookDecoction(reading) {
 const materials = reading.prescription.map(preparationFor)
 const late = materials.filter(item => item.method === 'late'), bag = materials.filter(item => item.method === 'bag')
 const confirm = materials.filter(item => item.confirm)
 const course = { ...(INITIAL_COURSES[reading.id] || { doses: null, daily: null, volumeMl: null }) }
 course.days = course.doses && course.daily ? course.doses / course.daily : null
 const names = items => t(items.map(item => item.drug.name.zh).join('、'), items.map(item => item.drug.name.en).join(', '))
 const steps = [
  { id: 'prepare', title: t('备好器具，按标识分药', 'Prepare the pot and separate labelled materials'), time: t('煎前', 'Before heating'), body: t('备洁净砂锅或不锈钢煎药锅、饮用水及药房要求的药用袋。使用上表列出的饮片规格，核对药袋。' + (late.length ? '后下药先另放：' + names(late).zh + '。' : '') + (bag.length ? '包煎药先装好药用袋：' + names(bag).zh + '。' : ''), 'Prepare a clean ceramic or stainless-steel decoction pot, drinking water and any medicinal bags specified by the dispensary. Use the recorded medicinal forms and check their labels.' + (late.length ? ' Set aside for late addition: ' + names(late).en + '.' : '') + (bag.length ? ' Close the bag-decocted materials in their medicinal bags: ' + names(bag).en + '.' : '')) },
  { id: 'soak', title: t('普通药先浸泡', 'Soak the regular materials'), time: t('一般≥30分钟', 'Usually ≥30 min'), body: t('用洁净饮用水，水面一般高出饮片2–5厘米，以泡透为准。通常无需反复冲洗药房饮片；浸泡水保留用于头煎。特殊药按药袋分别处理。', 'Use clean drinking water, generally 2–5 cm above the medicinal slices, until soaked through. Dispensed slices usually need no repeated rinsing. Keep the soaking water for the first boil; handle special packets as labelled.') },
  { id: 'first', title: t('第一煎：煮开，再转小火', 'First boil: bring to the boil, then simmer'), time: t('沸后参考20–30分钟', 'Reference: 20–30 min after boiling'), body: t('普通药连浸泡水加热，煮沸后转小火、保持微沸，留意水位勿烧干。煎糊的药液不要服用。' + (late.length ? names(late).zh + '在头煎将结束前5–10分钟加入；这是头煎的末段，不是在煎好后再额外加一轮20–30分钟。' : '药袋若另有先煎、后下等要求，先按其标识执行。'), 'Heat the regular materials in their soaking water, then simmer gently. Watch the water level; do not take a scorched decoction.' + (late.length ? ' Add ' + names(late).en + ' during the final 5–10 minutes of the first boil. This is the closing part of that boil, not another full 20–30-minute cycle.' : 'Follow any additional pre-boiling or late-addition instructions on the dispensing labels.')) },
  { id: 'second', title: t('滤出头煎，再煎同一份药渣', 'Strain, then boil the same materials again'), time: t('沸后参考15–20分钟', 'Reference: 15–20 min after boiling'), body: t('头煎药汁先留好。原药渣加适量温水，再煮沸、转小火。' + (late.length ? '按所列北京市卫健委科普示意，头煎已加入的后下药随药渣同煎；药房若另行分份或另标后下，按其方案。' : '') + (bag.length ? '包煎袋保持闭合，继续随药渣煎。' : '') + '二煎不是重新取一剂新药。', 'Keep the first liquid. Add suitable warm water to the same spent materials, bring to the boil and simmer.' + (late.length ? ' In the cited Beijing guide, late-added materials from the first boil remain with the residue for the second. Follow a different separately portioned late-addition plan if the dispensary supplies one.' : '') + (bag.length ? ' Keep medicinal bags closed during the second boil.' : '') + ' Do not start a new prescription set.') },
  { id: 'combine', title: t('滤净、合并两次药汁', 'Strain and combine both liquids'), time: t('两煎完成后', 'After both boils'), body: course.volumeMl ? t('将两次药汁滤净、合并混匀。原案记每剂取药液' + course.volumeMl + 'mL，这是药液记录，不是每味药的加水量；具体取汁和分装量按药房医嘱核对。', 'Strain and mix both liquids. The case records ' + course.volumeMl + 'mL per set, a final-liquid record rather than water added to each ingredient. Confirm collection and portioning with the dispensing instructions.') : t('将两次药汁滤净、合并混匀。原案没有写明最终药液毫升数，本页不补定固定容量；按处方或药房标识分装。', 'Strain and mix both liquids. The source gives no final volume in millilitres, so none is invented here. Portion it according to the prescription and dispensing label.') }
 ]
 const summaries = {
  prepare: t('备洁净砂锅或不锈钢煎药锅、饮用水。' + (late.length ? '后下先另放：' + names(late).zh + '。' : '逐味按上表和药袋备好。') + (bag.length ? '包煎：' + names(bag).zh + '，闭合药用袋。' : ''), 'Use a clean ceramic or stainless-steel pot and drinking water. ' + (late.length ? 'Set aside: ' + names(late).en + '.' : 'Check each material against the table and label.') + (bag.length ? ' Close medicinal bags for: ' + names(bag).en + '.' : '')),
  soak: t('普通饮片用凉水泡透，水面一般高出药面2–5厘米；留浸泡水煎药，特殊药按标识分开。', 'Soak regular materials in cool water, generally 2–5 cm above them. Keep that water; handle special packets separately as labelled.'),
  first: t('大火煮沸后转小火。' + (late.length ? names(late).zh + '在最后5–10分钟加入，计入头煎末段。' : '无特殊标识的按常规参考；有特殊医嘱先按医嘱。'), 'Bring to the boil, then simmer.' + (late.length ? ' Add ' + names(late).en + ' in the final 5–10 minutes of this boil.' : 'Follow labelled exceptions before the general reference.')),
  second: t('先滤出头煎药汁，原药渣加适量温水，再煮沸转小火；' + (late.length ? '本参考中后下药随原渣同煎，另分份者按药袋。' : '使用同一份药渣，不重新取一剂。'), 'Keep the first liquid; add suitable warm water to the same spent materials and boil again.' + (late.length ? ' This guide retains late-added material in the residue; follow separately portioned labels if supplied.' : ' Do not use a new set.')),
  combine: course.volumeMl ? t('两次药汁滤净、混匀；原案记每剂取药液' + course.volumeMl + 'mL，再按下方服法分服。', 'Strain and mix both liquids. The case records' + course.volumeMl + 'mL per set; follow its administration below.') : t('两次药汁滤净、混匀。原案未记具体毫升数，按药房医嘱分装，不补定固定容量。', 'Strain and mix both liquids. No final volume is recorded; follow dispensing instructions rather than an invented volume.')
 }
 return {
  materials, late, bag, confirm, course, steps: steps.map(step => ({ ...step, summary: summaries[step.id] })), separate: reading.separate || [],
  timingBasis: 'general-reference',
  timingNote: t('以下为常压水煎参考，原案未详记分钟数；从沸后转小火计时。解表、滋补等方剂可不同，以处方和药袋要求为准。', 'These are general open-pot, normal-pressure decoction references, not minute-by-minute instructions from the case. Count simmering time after boiling; the prescription, medicinal forms and dispensing labels take priority, and different formula types can need different times.'),
  preparationNote: t('饮片按原方规格由药房配好；煎前只做逐味标明的分包、泡润或临用捣碎等处理。', 'The dispensary supplies the prescribed processed forms. Before heating, perform only the labelled separation, soaking or crushing steps for each material, rather than reprocessing raw materials from a generic example.')
 }
}
