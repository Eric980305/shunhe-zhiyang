// These names describe the existing source encounters, not a new prescription catalog.
const t = (zh, en) => ({ zh, en })
export const CASE_FORMULA_NAMES = {
 'fullness-20250307': { kind: 'modified', name: t('香砂六君子汤', 'Xiang Sha Liu Jun Zi Tang') },
 'insomnia-20180308': { kind: 'modified', name: t('逍遥散', 'Xiao Yao San') },
 'insomnia-20130823': { kind: 'modified', name: t('加味温胆汤', 'Jia Wei Wen Dan Tang') },
 'dizziness-20181120': { kind: 'modified', name: t('归脾汤', 'Gui Pi Tang') },
 'dryness-20160927': { kind: 'encounter', name: t('益气滋阴生津方', 'The case’s qi-yin and fluid-supporting formula') },
 'eczema-20111110': { kind: 'modified', name: t('补中益气汤', 'Bu Zhong Yi Qi Tang') },
 'diarrhea-202205': { kind: 'modified', name: t('连理汤', 'Lian Li Tang') },
 'dysmenorrhea-20230715': { kind: 'pair', name: t('温经化瘀方 · 含失笑散药对', 'Warming blood-moving formula with the Shi Xiao San pair') }
}

export function caseFormulaContext(reading) {
 const identity = CASE_FORMULA_NAMES[reading?.id]
 if (!identity || !Array.isArray(reading.prescription)) return null
 const names = reading.prescription.slice(0, 3).map(item => item.name)
 const count = reading.prescription.length
 return {
  name: reading.formula, familiarName: identity.name, kind: identity.kind, ingredientCount: count,
  explanation: identity.kind === 'modified'
   ? t('“加减、化裁”是医生围绕这个方意，按这位病人的情况调整药味、规格和用量。接下来的药单，就是本案实际使用的版本。', 'Modified means the clinician adjusted ingredients, prepared forms and amounts for this encounter. The following prescription is the version actually recorded.')
   : identity.kind === 'pair'
    ? t('原案是一张温经化瘀的配伍，其中蒲黄、五灵脂构成失笑散药对。整张药单仍按原案阅读。', 'The recorded warming, blood-moving prescription includes Pu Huang and Wu Ling Zhi as the Shi Xiao San pair. Read the entire encounter prescription as recorded.')
    : t('这是原案的具体配伍，按其益气、滋阴、生津的思路阅读；方名与药单一起看。', 'This is the encounter’s own combination, read through its qi, yin and fluid-supporting reasoning. Keep its name together with its ingredient list.'),
  steps: [
   { id: 'materials', title: t('认药材，看炮制规格', 'Materials and prepared forms'), body: t(names.map(item => item.zh).join('、') + '等；点下方药名，看这一味怎样准备。', names.map(item => item.en).join(', ') + ' and others. Tap a material below for its preparation details.') },
   { id: 'set', title: t('多味配伍，合成1剂', 'Combine one complete set'), body: t('本案' + count + '味药按这张处方配齐，就是1剂；各味规格与配比见药单。', 'All ' + count + ' listed materials, in their recorded forms and proportions, make one complete prescription set.') },
   { id: 'decoction', title: t('按本案流程，煎成汤药', 'Prepare the case’s decoction'), body: reading.formula.zh.includes('散') ? t('方名里有“散”，本案记录的服法是水煎服。看下方煎煮和服法，分清方名与实际剂型。', 'The name includes San, but this encounter records a decoction. The boiling sequence and administration show the actual prepared form.') : t('本案记录的服法是水煎服。下方煎煮顺序讲怎样得到这份汤药，再接着看本案服法。', 'This encounter records a decoction. The following sequence explains the prepared liquid, followed by its recorded administration.') }
  ],
  compatibility: reading.compatibility, source: reading.source
 }
}
