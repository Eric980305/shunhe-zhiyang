// Public encounter facts, independently summarized for offline study.
const t = (zh, en) => ({ zh, en })
const drug = (zh, en, amount, unit = 'g', instruction = t('', '')) => ({ name: t(zh, en), amount, unit, instruction })
const late = t('后下', 'Add near the end')
const wrapped = t('包煎', 'Decoct in a cloth bag')

export const CASEBOOK_DOSE_GUIDE = {
 definition: t('1剂，就是按一张处方把各味药分别称好，合成的一整份药。每剂有多重，由这张处方决定。', 'One prescription set contains every listed ingredient, each weighed as prescribed. Its weight depends on that prescription.'),
 frequency: t('“剂”数的是整份药；“g”是每味药的克数；分几次服用，要另外看服法。', 'Sets count complete prescriptions; grams measure ingredients. How many times to take the prepared medicine is specified separately.'),
 example: t('举例：同一处方开3剂，就是照同样的用量配3份。每日1剂，就是每天用其中1份。', 'Example: three sets repeat the same ingredient amounts three times. One set per day means using one of those complete sets each day.'),
 reference: { title: t('香港卫生署 · 服用中药常识', 'Hong Kong Department of Health · Taking Chinese medicines'), url: 'https://www.cmro.gov.hk/html/gb/useful_information/public_health/pamphlet/General_Knowledge_of_Taking_Chinese_Medicines.html' }
}

export const CASEBOOK_PROCESSING_GUIDE = {
 definition: t(
  '炮制，就是药材配药前由专业人员进行的规范加工，如切片、炒制、蜜炙。加工后用于配方的药材称为饮片。',
  'Processing prepares medicinal materials before a prescription is dispensed. Trained staff may slice, roast or honey-process them. The prepared materials are called medicinal slices.'
 ),
 purpose: t(
  '加工会影响药材的使用形态和作用侧重，也可降低某些药材的毒性或刺激性。处方中的“炒”“炙”等字，就是在说明选用哪种加工规格。',
  'Processing can change a material’s form and traditional role, and reduce toxicity or irritation in some materials. Words such as “roasted” or “honey-processed” identify the form selected in the prescription.'
 ),
 references: [
  { title: t('安安网 · 中药炮制科普', 'An An · medicinal processing overview'), url: 'https://www.anan.gov.cn/anan/mrkpnew/202405/eb3a904949a14daa914358be40016e74.shtml' },
  { title: t('重庆市中药饮片炮制规范及标准', 'Chongqing medicinal-slice processing standards'), url: 'https://yaojianju.cq.gov.cn/zwgk_n2104/zfxxgkml/zcwjn2104/qtwjn2104/202204/P020260413393281388935.pdf' },
  { title: t('北京市药监局 · 炒白扁豆仁', 'Beijing drug administration · roasted white hyacinth bean'), url: 'https://yjj.beijing.gov.cn/yjj/zwhd17/zjdc38/10825915/2020070911555137012.pdf' },
  { title: t('湖南省林业局 · 淮山名称说明', 'Hunan forestry administration · Huai Shan naming'), url: 'https://lyj.hunan.gov.cn/tslm_71206/lykp/syjs/201512/t20151227_2592080.html' }
 ]
}

export const CASEBOOK_TOPICS = [
 { id: 'digestive', name: t('脾胃与肠腑', 'Digestion & bowels'), note: t('胃胀、便难与慢性腹泻', 'Fullness, difficult stools and diarrhea') },
 { id: 'sleep', name: t('睡眠与情志', 'Sleep & emotions'), note: t('同为不寐，辨肝郁与痰热', 'Compare constraint and phlegm-heat') },
 { id: 'dizziness', name: t('头晕与心悸', 'Dizziness & palpitations'), note: t('从气血与心脾读案', 'Read heart, spleen, qi and blood') },
 { id: 'dryness', name: t('津液与燥证', 'Fluids & dryness'), note: t('口鼻眼干与气阴不足', 'Dryness with qi-yin deficiency') },
 { id: 'skin', name: t('皮肤与湿疹', 'Skin & eczema'), note: t('皮疹之外，还看脾胃', 'Read digestive findings alongside rash') },
 { id: 'gynecology', name: t('经期与腹痛', 'Menstrual pain'), note: t('冷痛、瘀血与温经', 'Cold pain, stasis and warming') }
]

export const CASEBOOK_READINGS = [
 {
  id: 'fullness-20250307', topic: 'digestive', patternIds: ['phlegm-damp'],
  title: t('食后胃胀与便难', 'Fullness after meals and difficult stools'),
  patient: t('女性 · 52岁', 'Woman · 52'), diagnosis: t('胃痞 · 脾胃虚弱、痰湿中阻', 'Gastric fullness · spleen deficiency with phlegm-dampness'),
  teaser: t('胃胀一年，生冷后加重；生白术30g兼顾便难。', 'A year of fullness, worse after cold foods; raw Bai Zhu 30g addresses difficult stools.'),
  summary: t('食后胃胀反复一年，嗳气、反酸、烧心、纳差。多食生冷后一周加重，伴乏力、大便难解。', 'One year of post-meal fullness, belching, reflux, heartburn and poor appetite; worse for a week after cold foods, with fatigue and difficult stools.'),
  examination: t('舌淡、有齿痕，苔白腻；脉细弱。', 'Pale, tooth-marked tongue, greasy white coating; thin, weak pulse.'),
  reasoning: t('原案以乏力、淡舌、弱脉辨脾虚，以白腻苔、脘痞辨痰湿中阻；兼顾胃气上逆和便难。', 'Fatigue, pallor and weakness indicate spleen deficiency; the greasy coating and fullness suggest phlegm-damp obstruction, with counterflow and difficult stools.'),
  principle: t('健脾益气，化湿理气，和胃降逆。', 'Support spleen qi, transform dampness, regulate qi and settle stomach counterflow.'),
  formula: t('香砂六君子汤加减', 'Modified Xiang Sha Liu Jun Zi Tang'),
  prescription: [drug('木香', 'Mu Xiang', 6, 'g', late), drug('砂仁', 'Sha Ren', 6, 'g', late), drug('党参', 'Dang Shen', 15), drug('生白术', 'Raw Bai Zhu', 30), drug('茯苓', 'Fu Ling', 15), drug('半夏', 'Ban Xia', 9), drug('陈皮', 'Chen Pi', 10), drug('厚朴', 'Hou Po', 10), drug('苍术', 'Cang Zhu', 10), drug('藿香', 'Huo Xiang', 10), drug('海螵蛸', 'Hai Piao Xiao', 15), drug('炮姜', 'Pao Jiang', 6), drug('甘草', 'Gan Cao', 5)],
  compatibility: t('参、术、苓扶脾；半夏、陈皮化痰；木香、砂仁、厚朴行气消胀；海螵蛸制酸，炮姜温中。', 'Qi support combines with phlegm transformation and aromatic qi movement; Hai Piao Xiao addresses acid and Pao Jiang warms the middle.'),
  processing: t('生白术保留生品，原案取其兼通便；炮姜是干姜的炮制品，取温中之用。木香、砂仁后下，保留芳香行气之性。', 'The source explicitly chooses raw Bai Zhu with bowel function in mind and processed dried ginger for warmth. Mu Xiang and Sha Ren are added late to preserve their aromatic character.'),
  processingDetails: [
   {
    name: t("生白术", "Raw Bai Zhu"),
    meaning: t("“生”表示本案采用生品饮片规格。", "“Raw” identifies the unroasted medicinal-slice form selected here."),
    purpose: t("原案用它扶助脾胃，并兼顾排便困难。", "The source uses it for spleen support while also addressing difficult stools.")
   },
   {
    name: t("干姜 → 炮姜", "Dried ginger → Pao Jiang"),
    meaning: t("干姜再经规定的加热加工，成为炮姜。", "Pao Jiang is dried ginger further prepared by a prescribed heating process."),
    purpose: t("本案取其“温中”作用，即温暖脾胃、散寒的治疗方向。", "The source selects its traditional middle-warming role, aimed at digestive cold.")
   },
  ],
  decoctionNotes: [
   {
    name: t("木香、砂仁后下", "Mu Xiang and Sha Ren added late"),
    meaning: t("“后下”指在煎煮的较后阶段加入，原案借此保留芳香成分。", "“Added late” means inclusion near the end of decoction, preserving the aromatic character noted in the case.")
   },
  ],
  administration: t('首开5剂，每日1剂，水煎至400ml，早晚温服。', 'Five daily doses, each decocted to 400ml and divided morning/evening.'),
  followups: [
   { label: t('二诊 · 原方续5剂', 'Second visit · five more doses'), text: t('胀满、嗳气、反酸减少，食欲和排便改善，仍乏力。', 'Fullness, belching and reflux decreased; appetite and stools improved, with fatigue remaining.') },
   { label: t('三诊与一周后随访', 'Third visit and one-week follow-up'), text: t('三诊胃胀基本消失、乏力减轻；随访记症状基本消失。', 'Fullness largely resolved and fatigue eased; the phone report records near resolution.') }
  ],
  herbIds: ['baizhu', 'chenpi', 'gancao', 'fuling', 'ganjiang'],
  source: { date: '2025-03-07', published: '2025-11-05', publisher: t('泉州市中医院 · 张闽光工作室', 'Quanzhou TCM Hospital · Zhang Minguang studio'), title: t('胃痞医案2', 'Gastric fullness case 2'), url: 'https://www.qzzyy.org.cn/gwzz_mlzyccgzs_zmgfjsmlzyyzjccgzs_ylal/010040200002664.html', locator: t('仅52岁女性本案。处方写甘草，按语另称炙甘草；药单保留处方原名。', 'This woman only. The list retains Gan Cao as prescribed, despite processed Gan Cao in the discussion.') }
 },
 {
  id: 'insomnia-20180308', topic: 'sleep', patternIds: ['qi-stagnation'],
  title: t('生气后两周难入睡', 'Two weeks of insomnia after anger'),
  patient: t('女性 · 32岁', 'Woman · 32'), diagnosis: t('不寐 · 肝郁脾虚', 'Insomnia · liver constraint with spleen deficiency'),
  teaser: t('胸胁满闷、情绪低落，兼纳呆、腹胀、便溏。', 'Low mood and flank fullness with poor appetite, bloating and loose stools.'),
  summary: t('生气后入睡困难两周，晨起头昏倦怠，情绪低落、胸胁闷，纳呆腹胀，大便时溏。', 'Two weeks of difficulty falling asleep after anger, morning dizziness/fatigue, low mood, flank fullness, poor appetite, bloating and occasional loose stools.'),
  examination: t('舌淡胖，苔白腻；脉细弦。', 'Pale, enlarged tongue with greasy white coating; thin, wiry pulse.'),
  reasoning: t('情志诱发、胸胁满闷与弦脉提示肝郁；食少、腹胀、便溏与淡胖舌提示脾虚。原案两者同治。', 'The trigger, flank fullness and wiry pulse indicate constraint; digestive weakness and the pale enlarged tongue support spleen deficiency.'),
  principle: t('疏肝解郁，健脾安神。', 'Move constrained liver qi, support the spleen and calm the spirit.'),
  formula: t('逍遥散化裁', 'Modified Xiao Yao San'),
  prescription: [drug('柴胡', 'Chai Hu', 10), drug('当归', 'Dang Gui', 12), drug('白芍', 'Bai Shao', 15), drug('茯苓', 'Fu Ling', 12), drug('白术', 'Bai Zhu', 12), drug('薄荷', 'Bo He', 3, 'g', late), drug('甘草', 'Gan Cao', 6), drug('厚朴', 'Hou Po', 10), drug('枳壳', 'Zhi Qiao', 12), drug('陈皮', 'Chen Pi', 12), drug('远志', 'Yuan Zhi', 6), drug('炒山药', 'Roasted Shan Yao', 20)],
  compatibility: t('柴胡、薄荷疏肝；归芍养血柔肝；苓术、炒山药健脾；厚朴、枳壳、陈皮理气，远志安神。', 'Qi movement, blood nourishment and digestive support combine, with Yuan Zhi for calming.'),
  processing: t('首方用炒山药、白术，薄荷后下；二诊改用炒白术，并出现醋北柴胡、醋郁金、醋香附和盐知母等炮制名。各次处方保留各自规格。', 'The first prescription names roasted Shan Yao and late-added mint. The next uses roasted Bai Zhu and vinegar-/salt-processed products; each visit retains its own specifications.'),
  processingDetails: [
   {
    name: t("山药 → 炒山药", "Shan Yao → roasted Shan Yao"),
    meaning: t("山药在配方前经过炒制，药名中保留“炒”字。", "Shan Yao is roasted before dispensing. The prescription name records that form."),
   },
   {
    name: t("炒白术、醋制与盐制饮片", "Roasted, vinegar-processed and salt-processed forms"),
    phase: t("复诊时调整", "Changed at follow-up"),
    meaning: t("复诊出现炒白术、醋北柴胡、醋郁金、醋香附和盐知母。“醋”“盐”表示加工时使用了相应辅料。", "Follow-up names include roasted Bai Zhu, vinegar-processed Chai Hu, Yu Jin and Xiang Fu, and salt-processed Zhi Mu. The prefixes identify processing aids.")
   },
  ],
  decoctionNotes: [
   {
    name: t("薄荷后下", "Bo He added late"),
    meaning: t("薄荷在煎煮的较后阶段加入，以保留芳香成分。", "Bo He is added near the end of decoction to preserve its aromatic character.")
   },
  ],
  administration: t('6剂，每日1剂，水煎取400ml，早餐后30分钟及晚睡前温服。', 'Six daily doses, each 400ml, taken 30 minutes after breakfast and before bed.'),
  followups: [
   { label: t('2018-03-15 · 二诊', '2018-03-15 · second visit'), text: t('可入睡约5小时，醒后难续睡，仍困乏；情绪、纳食改善，头昏胸闷腹胀消失。', 'About five hours of sleep, with waking difficulty and residual fatigue; mood/appetite improved and dizziness/fullness resolved.') },
   { label: t('二诊调方 · 再6剂', 'Second prescription · six doses'), text: t('醋北柴胡10g、当归15g、白芍15g、炒白术15g、茯苓15g、甘草6g、厚朴10g、醋郁金15g、盐知母15g、砂仁6g（后下）、川芎10g、醋香附15g；水煎400ml，早晚饭后半小时服。', 'Vinegar Chai Hu 10g, Dang Gui 15g, Bai Shao 15g, roasted Bai Zhu 15g, Fu Ling 15g, Gan Cao 6g, Hou Po 10g, vinegar Yu Jin 15g, salt Zhi Mu 15g, Sha Ren 6g (late), Chuan Xiong 10g, vinegar Xiang Fu 15g; 400ml, morning/evening after meals.') }
  ],
  herbIds: ['baizhu', 'bohe', 'chenpi', 'gancao', 'fuling', 'danggui', 'baishao'],
  source: { date: '2018-03-08', published: '2021-08-25', publisher: t('西安市中医医院 · 高上林工作室', 'Xi’an TCM Hospital · Gao Shanglin studio'), title: t('典型医案 · 案31 不寐案—肝郁脾虚案', 'Typical cases · case 31: insomnia with liver constraint and spleen deficiency'), url: 'https://www.xazyy.com/gsl/info/1005/1199.htm', locator: t('仅案31，2018-03-08及03-15；不接入后续其他病人的2019年记录。', 'Case 31, March 8 and 15, 2018 only; later 2019 encounters are other patients.') }
 },
 {
  id: 'insomnia-20130823', topic: 'sleep', patternIds: ['phlegm-heat'],
  title: t('易醒、口苦与胸闷痰多', 'Broken sleep, bitter mouth and chest phlegm'),
  patient: t('女性 · 35岁', 'Woman · 35'), diagnosis: t('不寐 · 痰热扰神', 'Insomnia · phlegm-heat disturbing the spirit'),
  teaser: t('不寐六年加重一周，红舌黄腻苔，脉滑数。', 'Six years of recurrent insomnia, worse for a week, with heat/phlegm findings.'),
  summary: t('睡眠易醒且难再睡，心烦易怒，胸闷痰多、口干口苦，食后腹胀，大便干结、两三日一行。', 'Easy waking, difficult return to sleep, irritability, chest fullness/phlegm, dry bitter mouth, post-meal bloating and dry stools every two or three days.'),
  examination: t('舌红，苔薄黄稍腻；脉滑数。', 'Red tongue, thin yellow slightly greasy coating; slippery, rapid pulse.'),
  reasoning: t('痰多、胸闷、腻苔提示痰，口苦、烦躁、红舌与数脉提示热。原案据此清化痰热，兼顾阴液和心神。', 'Phlegm findings combine with heat signs, leading to phlegm-heat clearing alongside yin nourishment and calming.'),
  principle: t('清热化痰，养阴安神。', 'Clear heat/phlegm, nourish yin and calm the spirit.'),
  formula: t('加味温胆汤加减', 'Modified Jia Wei Wen Dan Tang'),
  prescription: [drug('黄连', 'Huang Lian', 6), drug('枳实', 'Zhi Shi', 10), drug('淡竹茹', 'Dan Zhu Ru', 15), drug('生甘草', 'Raw Gan Cao', 3), drug('茯苓', 'Fu Ling', 15), drug('陈皮', 'Chen Pi', 10), drug('法夏', 'Fa Xia', 10), drug('女贞子', 'Nü Zhen Zi', 15), drug('旱莲草', 'Han Lian Cao', 15), drug('肉桂', 'Rou Gui', 2), drug('夜交藤', 'Ye Jiao Teng', 15), drug('谷芽', 'Gu Ya', 20), drug('麦芽', 'Mai Ya', 20), drug('合欢皮', 'He Huan Pi', 15), drug('生姜', 'Sheng Jiang', 2, 'slice'), drug('红枣', 'Hong Zao', 3, 'fruit'), drug('荞麦花粉', 'Qiao Mai Hua Fen', 3)],
  compatibility: t('黄连、竹茹清热，法夏、陈皮、茯苓化痰和中；女贞子、旱莲草养阴，夜交藤、合欢皮安神，谷麦芽助运。', 'Heat-clearing and phlegm-transforming herbs combine with yin nourishment, calming herbs and digestive sprouts.'),
  processing: t('法夏是法半夏的简称，为配方前已炮制的饮片；甘草明确生用。谷麦芽“各20g”分别列出；姜片和枣枚保留原单位。', 'Fa Xia denotes processed Fa Ban Xia; licorice is explicitly raw. The two sprouts each weigh 20g; ginger slices and date fruits retain source units.'),
  processingDetails: [
   {
    name: t("半夏 → 法半夏（法夏）", "Ban Xia → Fa Ban Xia (Fa Xia)"),
    meaning: t("“法夏”是法半夏的简称，表示按规范加工过的半夏饮片。", "Fa Xia is short for Fa Ban Xia, a specifically processed form of Ban Xia."),
    purpose: t("这类加工用于降低半夏的刺激性。本案将它与陈皮、茯苓等配伍，取化痰和中之用。", "Such processing reduces Ban Xia’s irritancy. The case combines it with Chen Pi and Fu Ling for a traditional phlegm-transforming, digestive role.")
   },
   {
    name: t("生甘草", "Raw Gan Cao"),
    meaning: t("本案药单明确写“生甘草”，读案时保留这个加工规格。", "The prescription explicitly specifies raw Gan Cao. That recorded form matters when reading the case.")
   },
  ],
  decoctionNotes: [
  ],
  administration: t('7剂，每日1剂，水煎服。', 'Seven daily water-decocted doses.'),
  followups: [
   { label: t('2013-08-30 · 二诊', '2013-08-30 · second visit'), text: t('睡眠、精神和腹胀改善，大便改为一至两日一行，仍干；守方再14剂。', 'Sleep, alertness and bloating improved; stools every one or two days remained dry. Continue unchanged for 14 doses.') },
   { label: t('一月后随访 · 原案报告', 'One-month follow-up · source report'), text: t('原案记症状消退，随访期内未再反复。', 'The source reports resolution without recurrence during its follow-up.') }
  ],
  herbIds: ['gancao', 'chenpi', 'fuling', 'maiya', 'rougui'],
  source: { date: '2013-08-23', published: '2014-08-29', publisher: t('江西中医药大学 · 旴江医学', 'Jiangxi University of Chinese Medicine · Xujiang Medicine'), title: t('张小萍运用加味温胆汤治疗不寐验案', 'Zhang Xiaoping: modified Wen Dan Tang for insomnia'), url: 'https://xjyx.jxutcm.edu.cn/info/1028/1606.htm', locator: t('仅案例1，2013-08-23初诊；不与案例2合方。', 'Case 1, August 23, 2013 only; case 2 is a different patient.') }
 },
 {
  id: 'dizziness-20181120', topic: 'dizziness', patternIds: ['heart-spleen'],
  title: t('头重、心悸与食少', 'Dizziness, palpitations and poor appetite'),
  patient: t('女性 · 成人', 'Adult woman'), diagnosis: t('头晕 · 心脾两虚', 'Dizziness · heart-spleen deficiency'),
  teaser: t('头晕心悸一周，兼神疲脚酸；归脾汤加减。', 'A week of dizziness/palpitations with fatigue and aching legs; modified Gui Pi Tang.'),
  summary: t('一周来头晕头重、心悸、脚酸、神疲，食少、睡眠欠佳；心电图与肌钙蛋白未提示异常。原有慢性乙肝。', 'A week of dizziness, heavy head, palpitations, aching legs, fatigue, poor appetite/sleep. ECG/troponin were unremarkable; chronic hepatitis B was present.'),
  examination: t('面色略黄，舌淡、苔薄白；脉弦滑。', 'Slightly sallow complexion; pale tongue, thin white coating; wiry, slippery pulse.'),
  reasoning: t('原案以心血不足解释心悸睡差，以脾虚气血化生不足解释食少神疲；同补心脾，兼顾头晕。', 'The source links palpitations/sleep to insufficient heart nourishment and digestive weakness/fatigue to spleen deficiency, addressing both alongside dizziness.'),
  principle: t('益气养血，补益心脾。', 'Replenish qi and blood; support heart and spleen.'),
  formula: t('归脾汤加减', 'Modified Gui Pi Tang'),
  prescription: [drug('黄芪', 'Huang Qi', 15), drug('炒白术', 'Roasted Bai Zhu', 15), drug('党参', 'Dang Shen', 15), drug('当归', 'Dang Gui', 12), drug('甘草', 'Gan Cao', 3), drug('茯苓', 'Fu Ling', 15), drug('远志', 'Yuan Zhi', 6), drug('木香', 'Mu Xiang', 12), drug('山茱萸', 'Shan Zhu Yu', 15), drug('川芎', 'Chuan Xiong', 15), drug('钩藤', 'Gou Teng', 15), drug('天麻', 'Tian Ma', 15)],
  compatibility: t('芪、参、术、苓补脾气，当归养血、远志养心；木香使补而不滞，钩藤、天麻兼顾头晕。', 'Qi-supporting herbs combine with blood nourishment and calming; Mu Xiang moves qi and Gou Teng/Tian Ma address dizziness.'),
  processing: t('处方明确炒白术，取健脾之用；炒制为配方前的饮片加工。本案并未指定麸炒规格。', 'The prescription explicitly names roasted Bai Zhu for spleen support; roasting precedes dispensing. Bran-roasting is not specified.'),
  processingDetails: [
   {
    name: t("白术 → 炒白术", "Bai Zhu → roasted Bai Zhu"),
    meaning: t("白术在配方前经过炒制，成为处方中的炒白术。", "Bai Zhu is roasted before dispensing to produce the form named in the prescription."),
    purpose: t("本案取“健脾”作用，即帮助脾胃运化饮食。原案记载的名称为“炒白术”。", "The case selects its traditional spleen-supporting role in digestion. The source names roasted Bai Zhu.")
   },
  ],
  decoctionNotes: [
  ],
  administration: t('7剂，每日1剂，水煎服。原案同时继续既有恩替卡韦抗病毒治疗。', 'Seven daily decoctions; the record also continues the existing entecavir antiviral treatment.'),
  followups: [
   { label: t('二诊 · 再7剂', 'Second visit · seven further doses'), text: t('头晕、头重、心悸、脚酸明显改善，食欲增加，舌脉同前；续原方7剂后记症状平复。', 'Dizziness, palpitations and leg aching improved, appetite increased, tongue/pulse unchanged; resolution is reported after seven more doses.') }
  ],
  herbIds: ['huangqi', 'baizhu', 'dangshen', 'danggui', 'gancao', 'fuling', 'chuanxiong'],
  source: { date: '2018-11-20', published: '2019-06-18', publisher: t('龙岩市第二医院', 'Longyan Second Hospital'), title: t('头晕 · 病案分享', 'Dizziness · case discussion'), url: 'https://www.lydeyy.com/yxyj/mlzycc/bafx/201906/t20190618_5521.htm', locator: t('2018-11-20女性患者；原案年龄栏空白。', 'The woman seen November 20, 2018; no age is given.') }
 },
 {
  id: 'dryness-20160927', topic: 'dryness', patternIds: ['qi-yin'],
  title: t('四年口干、鼻干、眼干', 'Four years of dry mouth, nose and eyes'),
  patient: t('女性 · 48岁', 'Woman · 48'), diagnosis: t('燥痹 · 气阴两虚', 'Dryness obstruction · qi-yin deficiency'),
  teaser: t('干燥综合征，冬季明显，兼乏力与偏头痛。', 'Sjögren syndrome, worse in winter, with fatigue and occasional headache.'),
  summary: t('口鼻眼干四年，冬季加重，乏力倦怠，时偏头痛，大便两日一行，饮食尚可。', 'Four years of dry mouth/nose/eyes, worse in winter, with fatigue, occasional headache and stools every other day; appetite remained fair.'),
  examination: t('舌淡红，边紫暗，有裂纹而干；脉沉缓。', 'Pale-red tongue with dusky edges and dry fissures; deep, moderate pulse.'),
  reasoning: t('原案从肺脾肝肾气津不足、三焦气化失司解释津液不能濡润；紫暗舌边、头痛另兼顾血行。', 'The source attributes poor fluid nourishment to qi/fluid deficiency and impaired transformation, with dusky edges/headache prompting attention to blood flow.'),
  principle: t('益气滋阴生津。', 'Replenish qi, nourish yin and generate fluids.'),
  formula: t('益气滋阴生津方 · 原案配伍', 'The case’s qi-yin and fluid-supporting formula'),
  prescription: [drug('黄芪', 'Huang Qi', 15), drug('白术', 'Bai Zhu', 15), drug('茯苓', 'Fu Ling', 20), drug('沙参', 'Sha Shen', 20), drug('麦冬', 'Mai Dong', 20), drug('石斛', 'Shi Hu', 20), drug('玉竹', 'Yu Zhu', 15), drug('黄精', 'Huang Jing', 20), drug('天花粉', 'Tian Hua Fen', 15), drug('枸杞子', 'Gou Qi Zi', 20), drug('川芎', 'Chuan Xiong', 15), drug('香附', 'Xiang Fu', 20), drug('甘草', 'Gan Cao', 15)],
  separate: [drug('三七粉', 'San Qi powder', 3, 'g', t('每次3g，每日1次，另冲服', '3g once daily, taken separately as a powder'))],
  compatibility: t('黄芪、白术、茯苓、甘草益气；沙参、麦冬、石斛等养阴生津，黄精枸杞滋养，川芎、香附调气血。', 'Qi support combines with fluid nourishment and herbs regulating qi and blood.'),
  processing: t('本案三七用粉剂，另冲服，不进入汤剂合煎，也不计入汤剂配比。白术、黄精等保留原处方名。', 'San Qi is a separately administered powder, excluded from the decoction and its proportions. Other names retain their original specifications.'),
  processingDetails: [
   {
    name: t("三七 → 三七粉", "San Qi → San Qi powder"),
    meaning: t("三七加工成粉末，原案采用粉剂另行服用。", "San Qi is prepared as a powder and administered separately in the source case.")
   },
  ],
  decoctionNotes: [
   {
    name: t("三七粉另服", "San Qi powder taken separately"),
    meaning: t("原案记三七粉另外冲服，处方表把它单独列出，汤剂配比按其余药材计算。", "The source records separate administration of San Qi powder. It has its own entry, while the decoction ratio uses the other ingredients.")
   },
  ],
  administration: t('汤剂14剂，每日1剂，水煎400ml，早晚分服；三七粉按另服栏记录。', 'Fourteen daily decoctions, each 400ml divided morning/evening; San Qi is administered separately as listed.'),
  followups: [
   { label: t('2016-10-18 · 二诊', '2016-10-18 · second visit'), text: t('略有好转，仍口干；头痛消失，大便每日一次，舌脉同前。', 'Only slight improvement, with dry mouth remaining; no headache, daily stools and unchanged tongue/pulse.') },
   { label: t('二诊加味 · 7剂', 'Second prescription · seven doses'), text: t('原方加山茱萸20g、龙眼肉20g，继服7剂。', 'Add Shan Zhu Yu 20g and Long Yan Rou 20g for seven doses.') }
  ],
  herbIds: ['huangqi', 'baizhu', 'fuling', 'maidong', 'chuanxiong', 'gancao'],
  source: { date: '2016-09-27', published: '2023-04-20', publisher: t('辽宁中医药大学附属第四医院 · 郑洪新工作室', 'Fourth Affiliated Hospital of Liaoning University of TCM · Zheng Hongxin studio'), title: t('临床医案五 · 燥痹、气阴两虚证', 'Clinical case 5 · dryness with qi-yin deficiency'), url: 'https://www.lnzxy.com/news/458.html', locator: t('2016-09-27及10-18；保留原案“略有好转”的程度。', 'September 27 and October 18, 2016; retain the reported partial improvement.') }
 },
 {
  id: 'eczema-20111110', topic: 'skin', patternIds: ['spleen-damp'],
  title: t('湿疹渗液，兼食少便溏', 'Oozing eczema with poor appetite and loose stools'),
  patient: t('男性 · 42岁', 'Man · 42'), diagnosis: t('湿疹 · 脾虚湿蕴、血失濡养', 'Eczema · spleen deficiency with dampness and poor blood nourishment'),
  teaser: t('从皮疹与消化表现一起辨证，四次就诊逐步调整。', 'Skin and digestive findings guide a four-visit course.'),
  summary: t('全身丘疹、水疱、糜烂渗液，瘙痒剧烈。平素胃隐痛喜按、食少、食后腹胀，大便溏薄每日两三次。', 'Widespread itchy papules, vesicles and oozing erosions; mild stomach pain relieved by pressure, poor appetite, post-meal bloating and loose stools two or three times daily.'),
  examination: t('舌淡，边有齿痕，苔薄白腻；脉缓滑。', 'Pale, tooth-marked tongue with thin greasy white coating; moderate, slippery pulse.'),
  reasoning: t('胃痛喜按、食少便溏见脾胃虚弱，渗液、腻苔见湿；原案兼血失濡养，治从健脾祛湿养血入手。', 'Digestive weakness and damp oozing lead the source to spleen support, dampness treatment and blood nourishment.'),
  principle: t('健脾益气，祛湿养血。', 'Support spleen qi, dispel dampness and nourish blood.'),
  formula: t('补中益气汤加减', 'Modified Bu Zhong Yi Qi Tang'),
  prescription: [drug('黄芪', 'Huang Qi', 20), drug('当归', 'Dang Gui', 20), drug('陈皮', 'Chen Pi', 15), drug('升麻', 'Sheng Ma', 10), drug('白术', 'Bai Zhu', 10), drug('党参', 'Dang Shen', 10), drug('柴胡', 'Chai Hu', 10), drug('地肤子', 'Di Fu Zi', 10), drug('白鲜皮', 'Bai Xian Pi', 10), drug('苦参', 'Ku Shen', 10), drug('土茯苓', 'Tu Fu Ling', 10), drug('酸枣仁', 'Suan Zao Ren', 20), drug('远志', 'Yuan Zhi', 10), drug('甘草', 'Gan Cao', 6)],
  compatibility: t('芪参术草健脾，当归养血；柴胡升麻升提，陈皮理气；地肤子等处理湿痒，枣仁远志安神。', 'Qi support and blood nourishment combine with rising/regulating qi, damp-itching treatment and calming herbs.'),
  processing: t('二诊加炒扁豆10g以健脾祛湿；三诊去炒扁豆，改加茯苓、薏苡仁淡渗。首诊酸枣仁未冠“炒”字，药单保留原名。', 'Roasted Bian Dou 10g is added at visit two, then replaced with Fu Ling/Yi Yi Ren. Initial Suan Zao Ren retains its original name without an added roasting specification.'),
  processingDetails: [
   {
    name: t("扁豆 → 炒扁豆", "Bian Dou → roasted Bian Dou"),
    phase: t("二诊加入", "Added at the second visit"),
    meaning: t("扁豆在配方前经过炒制，二诊处方使用这一加工规格。", "Bian Dou is roasted before dispensing. This form appears at the second visit."),
    purpose: t("本案取“健脾祛湿”之用，即帮助脾胃运化饮食和水湿。三诊又调整了用药。", "Its traditional role supports digestion and fluid handling. The prescription changes again at the third visit.")
   },
  ],
  decoctionNotes: [
  ],
  administration: t('原案按内服方连续复诊，依皮损、渗液及脾胃表现调整；各次加减列在下方。', 'The oral prescription is adjusted across follow-ups using skin, exudation and digestive findings; changes are listed below.'),
  followups: [
   { label: t('二诊 · 湿象仍重', 'Second visit · dampness remains'), text: t('躯干渗液减少，四肢仍痒，食欲便溏改善；加苍术10g、炒扁豆10g。', 'Trunk oozing and digestion improved, limb itching remained; add Cang Zhu 10g and roasted Bian Dou 10g.') },
   { label: t('三诊 · 转淡渗', 'Third visit · draining residual dampness'), text: t('皮疹、渗液、瘙痒减轻；去炒扁豆，加茯苓20g、薏苡仁15g。', 'Rash, oozing and itching eased; remove roasted Bian Dou, add Fu Ling 20g and Yi Yi Ren 15g.') },
   { label: t('四诊 · 收尾健脾', 'Fourth visit · spleen support'), text: t('皮疹基本消退；去地肤子、白鲜皮、苦参、土茯苓、苍术，加山药20g。', 'Rash largely resolved; remove Di Fu Zi, Bai Xian Pi, Ku Shen, Tu Fu Ling and Cang Zhu, adding Shan Yao 20g.') }
  ],
  herbIds: ['huangqi', 'danggui', 'chenpi', 'baizhu', 'dangshen', 'gancao', 'suanzaoren', 'biandou'],
  source: { date: '2011-11-10', published: '2014-10-12', publisher: t('天津中医药大学第二附属医院', 'Second Hospital of Tianjin University of TCM'), title: t('经典医案23', 'Classic case 23'), url: 'https://www.tjzyefy.com/system/2014/10/12/011182805.shtml', locator: t('脾虚湿蕴治法，不标成湿热证；炒扁豆为复诊新增。', 'Spleen-deficiency/dampness reasoning; roasted Bian Dou is a follow-up addition.') }
 },
 {
  id: 'diarrhea-202205', topic: 'digestive', patternIds: ['cold-heat'],
  title: t('怕冷腹泻，却见红舌黄苔', 'Chilly diarrhea with red tongue and yellow coating'),
  patient: t('女性 · 45岁', 'Woman · 45'), diagnosis: t('泄泻 · 脾胃阳虚、寒热错杂', 'Diarrhea · yang deficiency with mixed cold and heat'),
  teaser: t('久泻两年，寒象与热象并见；连理汤寒温并用。', 'Two years of diarrhea with both cold/heat findings; warming and cooling are combined.'),
  summary: t('每日便溏五至八次，腹胀肠鸣、怕冷、消瘦、口淡，无黏液血便；既往胃肠镜等检查未发现异常。', 'Five to eight loose stools daily, bloating, bowel sounds, chilliness, weight loss and bland taste, without blood/mucus; prior investigations were unremarkable.'),
  examination: t('舌红、苔黄厚；腹软，无触痛；脉沉细。', 'Red tongue, thick yellow coating; soft non-tender abdomen; deep, thin pulse.'),
  reasoning: t('怕冷、久泻、沉细脉为虚寒一面；红舌黄厚苔为湿郁化热一面。寒温并用，随舌苔变化撤清热药。', 'Chilliness/chronic diarrhea suggest deficiency-cold; tongue/coating suggest retained dampness turning to heat. Treatment changes as heat recedes.'),
  principle: t('温中补虚，清热化湿。', 'Warm/support the middle while clearing heat and dampness.'),
  formula: t('连理汤加减', 'Modified Lian Li Tang'),
  prescription: [drug('黄连', 'Huang Lian', 10), drug('党参', 'Dang Shen', 15), drug('白术', 'Bai Zhu', 10), drug('干姜', 'Gan Jiang', 10), drug('炙甘草', 'Honey-processed Gan Cao', 5), drug('茯苓', 'Fu Ling', 15), drug('炒扁豆', 'Roasted Bian Dou', 15), drug('芡实', 'Qian Shi', 15), drug('薏苡仁', 'Yi Yi Ren', 30), drug('藿香', 'Huo Xiang', 10), drug('防风', 'Fang Feng', 10)],
  compatibility: t('干姜温中，黄连清热；参术草扶中，苓、扁豆、芡实、薏苡仁化湿，藿香醒脾，防风散寒。', 'Gan Jiang warms while Huang Lian clears heat; qi support combines with dampness treatment and aromatics.'),
  processing: t('炙甘草以炼蜜作辅料炒制，传统侧重补中和缓；炒扁豆取健脾化湿。三诊新增炒淮山，与首方区分。', 'Gan Cao is processed with refined honey for middle support; roasted Bian Dou supports digestion. Roasted Huai Shan is a later addition.'),
  processingDetails: [
   {
    name: t("甘草 → 炙甘草", "Gan Cao → honey-processed Gan Cao"),
    meaning: t("甘草以蜂蜜加工后，成为处方中的炙甘草。", "Gan Cao is processed with honey to produce the form named in this prescription."),
    purpose: t("传统用途侧重“补中益气”，可以理解为扶助脾胃之气。", "Its traditional role emphasizes supporting middle qi, referring here to spleen and stomach qi.")
   },
   {
    name: t("扁豆 → 炒扁豆", "Bian Dou → roasted Bian Dou"),
    meaning: t("扁豆在配方前经过炒制，药单用“炒扁豆”标明。", "Bian Dou is roasted before dispensing, as recorded by the prescription name."),
    purpose: t("本案取“健脾化湿”之用，即帮助脾胃运化饮食和水湿。", "The case uses its traditional digestive and fluid-handling role, termed spleen support and dampness transformation.")
   },
   {
    name: t("淮山（山药）→ 炒淮山", "Huai Shan (Shan Yao) → roasted Huai Shan"),
    phase: t("三诊才加入", "Added at the third visit"),
    meaning: t("淮山是山药的常用名称，炒淮山是其炒制后的饮片。原案在第三次就诊时才加入它。", "Huai Shan is a common name for Shan Yao. The roasted form is added only at the third visit in this case.")
   },
  ],
  decoctionNotes: [
  ],
  administration: t('初诊3剂，每日1剂，水煎服；原案另嘱服后啜热稀粥。', 'Initially three daily decoctions; the source also records warm thin rice porridge afterward.'),
  followups: [
   { label: t('二诊 · 原方5剂', 'Second visit · five unchanged doses'), text: t('便次降至每日3次，较成形，腹胀减轻，仍怕冷；苔转薄黄。', 'Stools decreased to three daily and became more formed; less bloating, still chilly, coating thin yellow.') },
   { label: t('三诊 · 热退后调方', 'Third visit · heat recedes'), text: t('仍每日3次成形便；去黄连、防风，加砂仁5g、炒淮山15g，5剂。', 'Three formed stools daily; remove Huang Lian/Fang Feng, add Sha Ren 5g and roasted Huai Shan 15g for five doses.') },
   { label: t('四诊 · 温中善后', 'Fourth visit · warming consolidation'), text: t('每日成形便一两次，腹胀消除，仍怕冷；原案转理中丸善后。', 'One or two formed stools daily, no bloating, still chilly; the source transitions to Li Zhong Wan.') }
  ],
  herbIds: ['dangshen', 'baizhu', 'ganjiang', 'gancao', 'fuling', 'biandou', 'yiyiren'],
  source: { date: '2022-05', published: '2026-04-29', publisher: t('泉州市中医院 · 张闽光工作室', 'Quanzhou TCM Hospital · Zhang Minguang studio'), title: t('泄泻案3', 'Diarrhea case 3'), url: 'https://www.qzzyy.org.cn/gwzz_mlzyccgzs_zmgfjsmlzyyzjccgzs_ylal/010040200002964.html', locator: t('2022年5月初诊及四次就诊；初诊日期保留月份精度。', 'May 2022 and four visits; no initial day is given.') }
 },
 {
  id: 'dysmenorrhea-20230715', topic: 'gynecology', patternIds: ['cold-stasis'],
  title: t('经期冷痛，得热则舒', 'Cold menstrual pain relieved by warmth'),
  patient: t('女性 · 28岁', 'Woman · 28'), diagnosis: t('痛经 · 寒凝血瘀', 'Menstrual pain · cold-congealing blood stasis'),
  teaser: t('经量少色暗、四肢不温，温经散寒配合活血。', 'Scant dark flow and cold limbs; warming combines with blood movement.'),
  summary: t('经期小腹冷痛数月，得热缓解，经量少色暗，平素四肢不温；已诊断子宫内膜异位症。', 'Months of cold menstrual pain relieved by warmth, scant dark flow and cold limbs; diagnosed endometriosis.'),
  examination: t('舌淡紫，苔白；脉沉紧。', 'Pale-purple tongue, white coating; deep, tight pulse.'),
  reasoning: t('冷痛、得热则舒及沉紧脉提示寒；经色暗、淡紫舌提示瘀。原案温经与活血同用。', 'Warmth-relieved pain and a tight deep pulse indicate cold; dark flow and purplish tongue indicate stasis.'),
  principle: t('活血化瘀，温经散寒。', 'Move blood and dispel stasis, warm the channels and scatter cold.'),
  formula: t('温经化瘀方 · 含失笑散药对', 'Warming blood-moving formula with the Shi Xiao San pair'),
  prescription: [drug('小茴香', 'Xiao Hui Xiang', 6), drug('干姜', 'Gan Jiang', 6), drug('肉桂', 'Rou Gui', 3, 'g', late), drug('当归', 'Dang Gui', 15), drug('川芎', 'Chuan Xiong', 10), drug('蒲黄', 'Pu Huang', 10, 'g', wrapped), drug('五灵脂', 'Wu Ling Zhi', 10, 'g', wrapped), drug('乌药', 'Wu Yao', 10), drug('艾叶', 'Ai Ye', 6)],
  compatibility: t('小茴香、干姜、肉桂温经；归芎养血活血；蒲黄、五灵脂为失笑散药对，乌药、艾叶温经止痛。', 'Warming herbs combine with Dang Gui/Chuan Xiong and the Pu Huang/Wu Ling Zhi pair, alongside Wu Yao and Ai Ye.'),
  processing: t('肉桂后下；蒲黄、五灵脂按包煎记录。包煎是装入煎药袋同煎，属于煎法；本方不把它改写成炒炭等炮制规格。', 'Rou Gui is added late; Pu Huang/Wu Ling Zhi are bag-decocted. Bag-decocting is an administration technique, not a roasting/carbonizing specification.'),
  processingDetails: [
  ],
  decoctionNotes: [
   {
    name: t("肉桂后下", "Rou Gui added late"),
    meaning: t("“后下”是煎煮时较后加入，原案借此保留芳香成分。", "“Added late” means inclusion near the end of decoction to preserve the aromatic character in this record.")
   },
   {
    name: t("蒲黄、五灵脂包煎", "Pu Huang and Wu Ling Zhi decocted in a bag"),
    meaning: t("“包煎”是装入煎药袋后，与其余药材同煎，便于过滤药液。", "“Bag-decocted” means these ingredients are placed in a decoction bag and cooked with the other materials, helping keep particles out of the liquid.")
   },
  ],
  administration: t('经前5天至经期第3天，连8剂，每日1剂，水煎分早晚服。', 'Eight daily decoctions, from five days before menstruation through day three, split morning/evening.'),
  followups: [
   { label: t('2023-08-18 · 二诊', '2023-08-18 · second visit'), text: t('原案记腹痛减轻50%、经色转红；加吴茱萸3g、丹参15g，煎服同前。', 'The source reports 50% less pain and redder flow; add Wu Zhu Yu 3g and Dan Shen 15g with the same administration.') },
   { label: t('2023-10-23 · 三诊', '2023-10-23 · third visit'), text: t('原案记症状基本消失、月经规律，转入调养。', 'The source reports near resolution and regular cycles, then a transition to maintenance.') }
  ],
  herbIds: ['ganjiang', 'rougui', 'danggui', 'chuanxiong'],
  source: { date: '2023-07-15', published: '2025-10-31', publisher: t('中国中医药报', 'China TCM News'), title: t('从瘀血论治子宫内膜异位症四例', 'Four endometriosis cases treated through blood-stasis reasoning'), url: 'https://www.cntcm.com.cn/m/content/202510/31/c286712.html', locator: t('仅案二寒凝血瘀型；不并入其他三位患者的处方。', 'Case 2 only; the other three patients’ formulas are excluded.') }
 }
]

export const CASEBOOK_PATTERNS = [
 { id: 'phlegm-damp', name: t('痰湿中阻', 'Phlegm-damp obstruction'), note: t('胃胀、白腻苔，兼脾虚便难', 'Fullness, greasy coating and spleen weakness'), keywords: '痰湿型 痰饮 湿痰', background: t('脾运不足，水湿停聚，阻碍中焦气机。本簿这一案兼脾虚，不能只看有无痰。', 'Weak transformation allows dampness/phlegm to obstruct digestive qi; this case also has spleen deficiency.'), clues: t('与痰热区别看舌苔颜色、热象与脉；本案淡舌白腻苔、脉细弱。', 'Compare heat signs and tongue/pulse with phlegm-heat: this case has a pale tongue, white coating and weak pulse.') },
 { id: 'qi-stagnation', name: t('肝郁脾虚', 'Liver constraint, spleen deficiency'), note: t('情绪诱发失眠，兼腹胀便溏', 'Emotion-linked insomnia and digestive weakness'), keywords: '结郁型 气郁 气滞 肝气郁结 liver qi stagnation', background: t('肝气不舒，气机郁滞，兼脾失健运；情志、胸胁与消化线索合看。', 'Constrained liver qi combines with weak digestion; emotional, flank and digestive findings are read together.'), clues: t('胸胁闷、情绪低落偏肝郁，纳差便溏、淡胖舌偏脾虚；并非所有失眠都属此类。', 'Flank fullness/low mood suggest constraint; loose stools and a pale enlarged tongue suggest spleen deficiency.') },
 { id: 'phlegm-heat', name: t('痰热扰神', 'Phlegm-heat disturbing the spirit'), note: t('易醒烦躁，口苦胸闷痰多', 'Broken sleep, irritability and bitter mouth'), keywords: '痰热型 失眠', background: t('痰与热相结，上扰心神；较单纯痰湿，更见口苦烦躁、红舌黄苔、脉数等热象。', 'Phlegm and heat disturb the spirit; bitterness, irritability, redness and a rapid pulse distinguish the heat component.'), clues: t('胸闷痰多、滑脉见痰，口苦、红舌、数脉见热，故温胆汤加清热养阴安神药。', 'Phlegm and heat findings explain the modified Wen Dan Tang with heat-clearing, nourishing and calming herbs.') },
 { id: 'heart-spleen', name: t('心脾两虚', 'Heart-spleen deficiency'), note: t('心悸睡差，兼食少神疲', 'Palpitations, poor sleep and fatigue'), keywords: '气血不足 心血虚', background: t('心血失养与脾气不足并见，心悸睡差和食少乏力相互关联。', 'Insufficient heart nourishment combines with spleen weakness, linking sleep/palpitations with appetite/fatigue.'), clues: t('本案以归脾汤补气养血，同时加天麻钩藤处理头晕；原有乙肝治疗仍继续。', 'Gui Pi Tang reasoning combines with Tian Ma/Gou Teng for dizziness; hepatitis treatment continues.') },
 { id: 'qi-yin', name: t('气阴两虚', 'Qi-yin deficiency'), note: t('口鼻眼干，兼倦怠乏力', 'Dryness alongside fatigue'), keywords: '阴虚型 津亏 气津两虚 yin deficiency', background: t('既有气的推动化生不足，又有阴津不足；干燥与乏力并见，补气与生津同用。', 'Weak qi transformation and insufficient fluids coexist, so fatigue and dryness are addressed together.'), clues: t('干裂舌配乏力，另有紫暗舌边及头痛，故方中兼调气血；复诊仅记略好转。', 'Dry fissures/fatigue coexist with dusky edges/headache; qi/blood regulation is included, and only partial improvement is reported.') },
 { id: 'spleen-damp', name: t('脾虚湿蕴', 'Spleen deficiency with dampness'), note: t('湿疹渗液，兼胃痛便溏', 'Oozing eczema and loose stools'), keywords: '脾虚型 湿疹 血虚', background: t('脾失健运，湿邪停留，兼气血化生不足。皮肤表现与饮食、排便、舌脉合看。', 'Weak transformation allows dampness and poor nourishment; skin findings are read with digestion and tongue/pulse.'), clues: t('淡舌白腻苔、食少便溏，以健脾祛湿养血入手，复诊随余湿和脾虚调整。', 'Pale tongue, white greasy coating and digestive weakness guide spleen support, dampness treatment and nourishment.') },
 { id: 'cold-heat', name: t('寒热错杂', 'Mixed cold and heat'), note: t('久泻怕冷，红舌黄苔', 'Chilly diarrhea with heat signs'), keywords: '虚寒 寒湿 湿热 腹泻', background: t('虚寒为本，湿郁化热为标，寒热线索可以同见；辨证需说明两面如何组成。', 'Underlying deficiency-cold coexists with heat from retained dampness; reasoning must account for both.'), clues: t('怕冷、沉细脉与红舌黄厚苔同见，故干姜与黄连并用；热退后再撤黄连。', 'Cold and heat findings explain Gan Jiang plus Huang Lian and later removal of Huang Lian.') },
 { id: 'cold-stasis', name: t('寒凝血瘀', 'Cold-congealing blood stasis'), note: t('经期冷痛，经少色暗', 'Cold menstrual pain and dark scant flow'), keywords: '血瘀型 寒凝 痛经', background: t('寒使血行不畅而成瘀，温经散寒与活血化瘀同时考虑。', 'Cold impairs blood movement, leading to combined warming and blood movement.'), clues: t('得热则舒、沉紧脉提示寒，暗色经血、紫舌提示瘀；该案不与其他痛经分型混用。', 'Warmth-relieved pain and tight pulse indicate cold; dark flow and purple tongue indicate stasis.') }
].map(pattern => ({ ...pattern, references: CASEBOOK_READINGS.filter(reading => reading.patternIds.includes(pattern.id)).map(reading => ({ title: reading.source.publisher, url: reading.source.url })) }))

// Reading links use encounter findings; they do not assign constitution diagnoses to patients.
export const CASEBOOK_CONSTITUTIONS = [
 { id: 'qi-deficiency', name: t('气虚质', 'Qi deficiency'), note: t('容易疲乏，气短懒言', 'Tires easily; low energy'), background: t('常见气力不足、容易疲倦、气短和自汗等特点。人物用坐下歇息、手持手帕的姿态作示意。', 'Often associated with fatigue, low energy, shortness of breath and spontaneous sweating. The seated visitor pauses to rest with a handkerchief.'), portraitAlt: t('气虚质卡通人物：坐在矮凳上歇息，手拿手帕的疲倦男子', 'Qi-deficiency illustration: a tired man resting on a stool with a handkerchief'), patternIds: ['heart-spleen', 'spleen-damp', 'phlegm-damp', 'qi-yin'] },
 { id: 'yang-deficiency', name: t('阳虚质', 'Yang deficiency'), note: t('畏寒怕冷，手足不温', 'Feels cold; cold hands and feet'), background: t('常见怕冷、手足不温和疲倦等特点。人物穿厚衣、围围巾，双手捧着暖手炉。', 'Often associated with sensitivity to cold, cold hands or feet and tiredness. The bundled visitor holds a hand warmer.'), portraitAlt: t('阳虚质卡通人物：穿厚衣、围围巾，双手抱暖手炉的女子', 'Yang-deficiency illustration: a bundled woman holding a hand warmer'), patternIds: ['cold-heat', 'cold-stasis'] },
 { id: 'yin-deficiency', name: t('阴虚质', 'Yin deficiency'), note: t('口干咽燥，手足心热', 'Dry mouth; warm palms and soles'), background: t('常见口干咽燥、皮肤偏干和手足心热等特点。人物拿水杯、轻摇扇子，表现干燥与偏热的感受。', 'Often associated with dryness and warmth in the palms or soles. The visitor holds water and a fan to suggest these sensations.'), portraitAlt: t('阴虚质卡通人物：一手拿水杯、一手摇折扇的男子', 'Yin-deficiency illustration: a man holding water and a folding fan'), patternIds: ['qi-yin'] },
 { id: 'phlegm-dampness', name: t('痰湿质', 'Phlegm-dampness'), note: t('身体困重，痰多口黏', 'Heavy limbs; phlegm and stickiness'), background: t('常见身体困重、痰湿偏盛和困倦等特点。人物体形圆润、坐姿松缓，轻扶腹部。', 'Often associated with heaviness, phlegm and drowsiness. The round-bodied visitor rests a hand on the abdomen.'), portraitAlt: t('痰湿质卡通人物：身形圆润，坐着轻扶腹部的男子', 'Phlegm-dampness illustration: a round-bodied man seated with a hand on his abdomen'), patternIds: ['phlegm-damp'] },
 { id: 'damp-heat', name: t('湿热质', 'Damp-heat'), note: t('面部油腻，口苦身重', 'Oily skin; bitter mouth and heaviness'), background: t('常见面部油腻、口苦、身体困重和怕湿热等特点。人物用手帕拭汗，表现闷热不适。', 'Often associated with oily skin, a bitter mouth, heaviness and discomfort in humid heat. The visitor dabs the forehead.'), portraitAlt: t('湿热质卡通人物：略显闷热，用手帕擦额头的女子', 'Damp-heat illustration: a warm, uncomfortable woman dabbing her forehead'), patternIds: ['phlegm-heat', 'cold-heat'] },
 { id: 'blood-stasis', name: t('血瘀质', 'Blood stasis'), note: t('肤色晦暗，口唇偏暗', 'Dull complexion; dusky lips'), background: t('常见肤色、口唇偏暗等特点。人物用偏暗的唇色和轻扶前臂的姿态作温和示意。', 'Often associated with a dull complexion and dusky lips. Muted lip color and a hand on the forearm provide gentle illustrative cues.'), portraitAlt: t('血瘀质卡通人物：穿紫色衣衫，轻扶前臂、唇色偏暗的女子', 'Blood-stasis illustration: a woman in plum clothing holding her forearm, with muted lip color'), patternIds: ['cold-stasis'] },
 { id: 'qi-stagnation', name: t('气郁质', 'Qi stagnation'), note: t('容易郁闷，时常叹气', 'Low mood; frequent sighing'), background: t('常见情绪郁闷、胸胁不舒和叹气等特点。人物托腮静坐、轻轻叹气，表现情志不舒。', 'Often associated with low mood, chest or flank discomfort and sighing. The seated visitor rests her chin in her hand and sighs.'), portraitAlt: t('气郁质卡通人物：坐在矮凳上托腮、轻轻叹气的女子', 'Qi-stagnation illustration: a seated woman resting her chin on her hand and sighing'), patternIds: ['qi-stagnation'] },
 { id: 'special', name: t('特禀质', 'Special constitution'), note: t('容易过敏，鼻痒喷嚏', 'Allergy tendency; itchy nose and sneezing'), background: t('特禀质包括过敏等先天禀赋相关的特点，不只限于过敏。这里用花粉旁拿纸巾打喷嚏的人物作示意。', 'Special constitution includes allergic and other inherited tendencies, not allergies alone. A visitor with a tissue near pollen illustrates the allergic tendency.'), portraitAlt: t('特禀质卡通人物：花粉旁拿纸巾掩住口鼻打喷嚏的男子', 'Special-constitution illustration: a man sneezing into a tissue near pollen'), patternIds: [] }
].map(constitution => ({
 ...constitution, image: '/static/clinic/constitutions/' + constitution.id + '.jpg',
 clues: t('体质描述相对稳定的身心特点，证候描述就诊时的状态。下方医案按相关辨证线索关联，原案未作相应体质判定；人物不代表原案患者。', 'Constitution describes longer-term tendencies; a pattern describes an encounter. Linked cases share relevant findings, without an assigned constitution diagnosis. Characters do not portray the recorded patients.'),
 references: [
  { title: t('香港卫生署中医药规管办公室 · 中医体质分类与养生', 'Hong Kong Department of Health · Body constitution'), url: 'https://www.cmro.gov.hk/html/gb/useful_information/public_health/exhibit_boards/Body_Constitution_and_Relevant_Health_Maintenance.html' },
  { title: t('中华医学会 · 体质科普', 'Chinese Medical Association · Constitution overview'), url: 'https://www.cma.org.cn/art/2024/8/22/art_4584_58196.html' }
 ]
}))

/** Literal bilingual search of cases, ingredients and public source locators. */
export function findCasebookReadings(query = '', topic = 'all', pattern = 'all', constitution = 'all') {
 const needle = String(query).slice(0, 64).trim().toLowerCase()
 const constitutionPatterns = CASEBOOK_CONSTITUTIONS.find(item => item.id === constitution)?.patternIds || []
 return CASEBOOK_READINGS.filter(reading => (topic === 'all' || reading.topic === topic) && (pattern === 'all' || reading.patternIds.includes(pattern)) && (constitution === 'all' || reading.patternIds.some(id => constitutionPatterns.includes(id))) && (!needle || [
  reading.id, reading.source.date, reading.source.url,
  ...[reading.title, reading.patient, reading.diagnosis, reading.teaser, reading.summary, reading.examination, reading.reasoning, reading.principle, reading.formula, reading.compatibility, reading.processing, reading.administration, reading.source.title, reading.source.publisher, ...reading.followups.flatMap(visit => [visit.label, visit.text]), ...reading.prescription.map(item => item.name), ...(reading.separate || []).map(item => item.name)].flatMap(value => [value.zh, value.en]),
  ...CASEBOOK_PATTERNS.filter(item => reading.patternIds.includes(item.id)).flatMap(item => [item.name.zh, item.name.en, item.keywords]),
  ...CASEBOOK_CONSTITUTIONS.filter(item => item.patternIds.some(id => reading.patternIds.includes(id))).flatMap(item => [item.name.zh, item.name.en])
 ].some(value => value.toLowerCase().includes(needle))))
}

/** Count one complete listed set; never convert slices/fruits or fold in separate powders. */
export function casebookDoseSummary(reading) {
 return {
  ingredientCount: reading.prescription.length,
  grams: reading.prescription.filter(item => item.unit === 'g').reduce((total, item) => total + item.amount, 0),
  otherUnits: reading.prescription.filter(item => item.unit !== 'g')
 }
}

/** Relative gram parts for the decoction; other units and separate powders stay separate. */
export function casebookProportions(reading) {
 const gcd = (a, b) => b ? gcd(b, a % b) : a
 const gramsPerPart = reading.prescription.filter(item => item.unit === 'g').reduce((part, item) => gcd(part, item.amount), 0)
 return { gramsPerPart, parts: reading.prescription.map(item => item.unit === 'g' ? item.amount / gramsPerPart : null) }
}

/** Native routes give hardware and in-page Back one shared history. */
export function casebookRoute({ constitution = '', pattern = '', topic = '', query = '', reading = '' } = {}) {
 const params = []
 if (CASEBOOK_CONSTITUTIONS.some(item => item.id === constitution)) params.push('constitution=' + encodeURIComponent(constitution))
 if (CASEBOOK_PATTERNS.some(item => item.id === pattern)) params.push('pattern=' + encodeURIComponent(pattern))
 if (topic === 'all' || CASEBOOK_TOPICS.some(item => item.id === topic)) params.push('topic=' + encodeURIComponent(topic))
 if (String(query).trim()) params.push('query=' + encodeURIComponent(String(query).slice(0, 64).trim()))
 if (CASEBOOK_READINGS.some(item => item.id === reading)) params.push('reading=' + encodeURIComponent(reading))
 return '/pages/casebook/casebook' + (params.length ? '?' + params.join('&') : '')
}

/** Keep encounter and publication dates distinct in a copyable public reference. */
export function casebookReference(reading, locale = 'zh-CN') {
 const en = locale === 'en-US', words = value => en ? value.en : value.zh, source = reading.source
 return [words(source.publisher), words(source.title), `${en ? 'Case ID' : '本簿编号'}: ${reading.id}`, `${en ? 'Encounter' : '初诊'}: ${source.date}`, `${en ? 'Published' : '发表'}: ${source.published}`, words(source.locator), source.url, en ? 'De-identified factual study notes; outcomes are source reports.' : '脱敏医案学习整理；复诊变化为原案记载。'].join('\n')
}
