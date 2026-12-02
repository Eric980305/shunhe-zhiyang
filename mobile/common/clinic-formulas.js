// Independently worded, source-linked introductions to complete traditional formulas.
// Formula names and original material forms are preserved; no doses are supplied.
const t = (zh, en) => ({ zh, en })
const ingredient = (zh, en, herbId = '') => ({ name: t(zh, en), herbId })
const source = (id, titleZh, titleEn, url) => ({ id, title: t(titleZh, titleEn), url })
const hkbu = (id) => source(id, '香港浸会大学 · 中药方剂图像数据库', 'Hong Kong Baptist University · Chinese medicinal formulas', 'https://sys01.lib.hkbu.edu.hk/cmed/cmfid/detail.php?id=' + id + '&lang=chs')
const course = source('course', '国家高等教育智慧教育平台 · 中医方药课程', 'National Smart Education Platform · traditional formulas course', 'https://higher.smartedu.cn/course/68af73ead5f9b8b6cf75f039')
const choice = (id, zh, en) => ({ id, text: t(zh, en) })
export const FORMULA_LESSONS = [
 {
  id: 'sijunzi', name: t('四君子汤', 'Si Jun Zi Tang'), topic: t('脾胃 · 补气', 'Digestion · qi'), drawer: 'qi',
  summary: t('先认识一张益气健脾的基础方。', 'Meet a foundational formula traditionally used to support spleen qi.'),
  purpose: t('传统上用于脾胃气虚这一类情况。这里的“补气”，和吃多后的“消食”是两个方向。', 'Traditionally associated with spleen-stomach qi deficiency. Supporting qi and addressing retained food are different approaches.'),
  idea: t('人参为主，配白术、茯苓和炙甘草。重点是认识几味药合成一张方的思路。', 'Ren Shen leads the combination with Bai Zhu, Fu Ling and honey-processed Gan Cao. Learn how individual materials form a whole prescription.'),
  remember: t('四君子汤偏补气；四物汤偏养血。名字相近，学习重点不同。', 'Si Jun Zi Tang emphasizes qi; Si Wu Tang emphasizes blood. Similar names do not mean the same formula.'),
  caution: t('胃口差有不同原因，不能只凭一个表现就选用补气方。', 'Poor appetite has different causes; that symptom alone does not identify a suitable formula.'),
  traditional: t('补益剂 · 《太平惠民和剂局方》', 'Tonifying formula · Tai Ping Hui Min He Ji Ju Fang'),
  ingredients: [ingredient('人参', 'Ren Shen'), ingredient('白术', 'Bai Zhu', 'baizhu'), ingredient('茯苓', 'Fu Ling', 'fuling'), ingredient('炙甘草', 'Honey-processed Gan Cao', 'gancao')],
  sources: [course, hkbu('F00067')],
  question: { prompt: t('刚认识的四君子汤，主要学习哪个方向？', 'What does Si Jun Zi Tang emphasize?'), choices: [choice('qi', '益气健脾', 'Supporting spleen qi'), choice('food', '消食导滞', 'Addressing retained food')], answer: 'qi', explanation: t('记住“补气健脾”这个方向。消食的例子，可以接着看看保和丸。', 'Remember its qi-supporting emphasis. Bao He Wan offers a contrasting food-retention example.') }
 },
 {
  id: 'baohe', name: t('保和丸', 'Bao He Wan'), topic: t('脾胃 · 消食', 'Digestion · retained food'), drawer: 'food',
  summary: t('从山楂，认识一张完整的消食方。', 'Follow Shan Zha into a complete traditional food-retention formula.'),
  purpose: t('传统上从食物积滞的方向理解这张方，重点在消食、和胃。', 'Study this formula through its traditional food-retention and stomach-harmonizing roles.'),
  idea: t('山楂配神曲、莱菔子等，再与陈皮、茯苓等合用。它是一张复方，不能理解成单独一味山楂。', 'Shan Zha combines with Shen Qu, Lai Fu Zi and other materials, including Chen Pi and Fu Ling. The full formula is more than hawthorn alone.'),
  remember: t('保和丸偏消食；四君子汤偏补气。都谈脾胃，也需要分清方向。', 'Bao He Wan emphasizes retained food; Si Jun Zi Tang emphasizes qi. Both concern digestion but teach different principles.'),
  caution: t('消食方也不是日常零食。胃痛、腹胀等反复出现时，应先弄清原因。', 'A medicinal food-retention formula is not a daily snack. Recurring stomach pain or bloating needs assessment.'),
  traditional: t('消食剂 · 《丹溪心法》', 'Food-retention formula · Dan Xi Xin Fa'),
  ingredients: [ingredient('山楂', 'Shan Zha', 'shanzha'), ingredient('神曲', 'Shen Qu'), ingredient('半夏', 'Ban Xia'), ingredient('茯苓', 'Fu Ling', 'fuling'), ingredient('陈皮', 'Chen Pi', 'chenpi'), ingredient('连翘', 'Lian Qiao'), ingredient('莱菔子', 'Lai Fu Zi')],
  sources: [source('baohe-teaching', '遵义医学院 · 方剂学教学资料', 'Zunyi Medical College · formula teaching notes', 'https://1stci.zmu.edu.cn/__local/D/5B/28/77983D76408DBC0B5FEE822EC73_B7641FCA_36D1C0.pdf?e=.pdf'), hkbu('F00176')],
  question: { prompt: t('保和丸这张方，和下面哪个方向更相关？', 'Which traditional emphasis matches Bao He Wan?'), choices: [choice('blood', '养血调血', 'Nourishing blood'), choice('food', '消食和胃', 'Addressing retained food')], answer: 'food', explanation: t('这张方的学习重点是“消食和胃”。方里有山楂，但并不等于吃几片山楂。', 'Its traditional emphasis is retained food and stomach harmony. A formula containing Shan Zha is not equivalent to eating hawthorn slices.') }
 },
 {
  id: 'siwu', name: t('四物汤', 'Si Wu Tang'), topic: t('气血 · 养血', 'Blood · nourishment'), drawer: 'blood',
  summary: t('认识养血类方药的一个基础例子。', 'Meet a foundational example of a blood-nourishing formula.'),
  purpose: t('传统上偏“养血、调血”。先记住它和四君子汤的补气方向不同。', 'Traditionally emphasizes nourishing and regulating blood, in contrast to the qi emphasis of Si Jun Zi Tang.'),
  idea: t('当归、川芎、白芍、熟地黄相配，学习“养血”和“调血”一起考虑的思路。', 'Dang Gui, Chuan Xiong, Bai Shao and Shu Di Huang illustrate combining blood nourishment with regulation.'),
  remember: t('先把名字记成一对：四君子汤学补气，四物汤学养血。', 'Remember the pair: Si Jun Zi Tang for qi, Si Wu Tang for blood.'),
  caution: t('疲倦、头晕不等于一定血虚，也不等于适合这张方。出现这些表现应结合检查与辨证。', 'Fatigue or dizziness does not by itself establish this traditional pattern or select this formula; assessment matters.'),
  traditional: t('补益剂 · 《仙授理伤续断秘方》', 'Tonifying formula · Xian Shou Li Shang Xu Duan Mi Fang'),
  ingredients: [ingredient('当归', 'Dang Gui', 'danggui'), ingredient('川芎', 'Chuan Xiong', 'chuanxiong'), ingredient('白芍', 'Bai Shao', 'baishao'), ingredient('熟地黄', 'Shu Di Huang')],
  sources: [course, hkbu('F00073')],
  question: { prompt: t('四君子汤与四物汤，哪个配对记法正确？', 'Which pairing is correct?'), choices: [choice('pair', '四君子补气，四物养血', 'Si Jun Zi: qi; Si Wu: blood'), choice('same', '两张方完全一样', 'They are the same formula')], answer: 'pair', explanation: t('名字有点像，方向却不同。先记这一个区别，就有收获。', 'Their names sound similar, but their traditional emphases differ. Remembering this distinction is a useful first step.') }
 },
 {
  id: 'suanzaoren', name: t('酸枣仁汤', 'Suan Zao Ren Tang'), topic: t('睡眠 · 安神', 'Sleep · calming'), drawer: 'rest',
  summary: t('从一味酸枣仁，认识一张安神方。', 'Move from one material to a traditional calming formula.'),
  purpose: t('传统上偏“养血安神、清热除烦”。先认清：它是多味药配成的安神方。', 'Traditionally emphasizes nourishing blood and calming, with clearing of deficiency heat. It is a combined formula rather than one material.'),
  idea: t('炒酸枣仁配茯苓、知母、川芎、甘草，几味药各有分工，共同组成这张方。', 'Roasted Suan Zao Ren combines with Fu Ling, Zhi Mu, Chuan Xiong and Gan Cao, each with a role in the formula.'),
  remember: t('酸枣仁是一味本草；酸枣仁汤是一张复方。多了一个“汤”字，内容就不一样。', 'Suan Zao Ren names one material; Suan Zao Ren Tang names a multi-material formula.'),
  caution: t('睡不好有多种原因，这张方不是人人适用的助眠饮料。持续失眠应就诊评估。', 'Sleep problems have many causes. This is not a universal bedtime drink; persistent insomnia needs assessment.'),
  traditional: t('安神剂 · 《金匮要略》', 'Calming formula · Jin Gui Yao Lue'),
  ingredients: [ingredient('炒酸枣仁', 'Roasted Suan Zao Ren', 'suanzaoren'), ingredient('川芎', 'Chuan Xiong', 'chuanxiong'), ingredient('甘草', 'Gan Cao', 'gancao'), ingredient('知母', 'Zhi Mu'), ingredient('茯苓', 'Fu Ling', 'fuling')],
  sources: [hkbu('F00097'), source('suanzaoren-dayi', '中国医药信息查询平台 · 酸枣仁汤', 'China Medical Information Platform · Suan Zao Ren Tang', 'https://www.dayi.org.cn/prescriptions/901951')],
  question: { prompt: t('酸枣仁汤，是只有一味酸枣仁吗？', 'Does Suan Zao Ren Tang contain only one material?'), choices: [choice('one', '是，只有这一味', 'Yes, one material only'), choice('formula', '不是，是多味药组成的方', 'No, it is a combined formula')], answer: 'formula', explanation: t('它是几味药合成的方。“认识药材”和“看懂方药”，正好在这里接起来了。', 'It combines several materials. This is the link between knowing a material and understanding a formula.') }
 },
 {
  id: 'erchen', name: t('二陈汤', 'Er Chen Tang'), topic: t('痰湿 · 和中', 'Phlegm-dampness · harmony'), drawer: 'phlegm',
  summary: t('认识燥湿化痰类方药的一个例子。', 'Meet an example of a traditional phlegm-dampness formula.'),
  purpose: t('传统上从湿痰的方向理解，兼顾理气、和胃。不是看到“痰”字就都一样处理。', 'Traditionally studied for damp-phlegm, alongside qi and stomach harmony. Different phlegm patterns are distinguished.'),
  idea: t('半夏、橘红、白茯苓、炙甘草为原方主要组成，原资料另记配用生姜、乌梅。', 'The core list contains Ban Xia, Ju Hong, white Fu Ling and honey-processed Gan Cao; the source also records Sheng Jiang and Wu Mei.'),
  remember: t('橘红与陈皮的名字相近。读方时先看准具体药名，加工规格也要核对。', 'Distinguish Ju Hong from Chen Pi when reading the material names. The prepared form also matters.'),
  caution: t('本方偏燥，不能把所有咳嗽、所有痰都套进来。半夏等药材由专业药房按处方提供。', 'Its drying traditional character does not fit every cough or phlegm pattern. Materials such as Ban Xia require professional dispensing.'),
  traditional: t('祛痰剂 · 《太平惠民和剂局方》', 'Phlegm formula · Tai Ping Hui Min He Ji Ju Fang'),
  ingredients: [ingredient('半夏', 'Ban Xia'), ingredient('橘红', 'Ju Hong'), ingredient('白茯苓', 'White Fu Ling', 'fuling'), ingredient('炙甘草', 'Honey-processed Gan Cao', 'gancao'), ingredient('生姜（配用）', 'Sheng Jiang (also recorded)'), ingredient('乌梅（配用）', 'Wu Mei (also recorded)')],
  sources: [hkbu('F00165'), source('erchen-dayi', '中国医药信息查询平台 · 二陈汤', 'China Medical Information Platform · Er Chen Tang', 'https://www.dayi.org.cn/prescriptions/901828')],
  question: { prompt: t('原方写“橘红”，阅读时应该怎么做？', 'How should we read the name Ju Hong?'), choices: [choice('exact', '保留原名，核对具体药材', 'Keep the name and verify the material'), choice('replace', '直接当成陈皮', 'Treat it as Chen Pi')], answer: 'exact', explanation: t('看懂方药，先从看准药名开始。相近的名字也不能随手替换。', 'Understanding a formula starts with reading its exact material names. Similar names do not justify a substitution.') }
 },
 {
  id: 'guizhi', name: t('桂枝汤', 'Gui Zhi Tang'), topic: t('外感 · 解表', 'Exterior · wind-cold'), drawer: 'wind',
  summary: t('认识一张讲究调和的经典方。', 'Meet a classical formula emphasizing coordination.'),
  purpose: t('这是一张传统解表方，借它认识外感风寒这一类方药的配伍。', 'A traditional exterior-releasing formula, introducing combinations associated with an exterior wind-cold deficiency pattern.'),
  idea: t('桂枝与芍药相配，再合生姜、大枣、炙甘草。学习不同药物配合，而不只看方名里的一味药。', 'Gui Zhi pairs with Shao Yao, alongside Sheng Jiang, Da Zao and honey-processed Gan Cao. The formula is more than the material in its name.'),
  remember: t('桂枝是一味药；桂枝汤是一张方。方名里有桂枝，不代表只有桂枝。', 'Gui Zhi is one material; Gui Zhi Tang is a formula. Naming a formula after a material does not make it a single-material remedy.'),
  caution: t('不能把它当作所有感冒通用的方。风寒表实无汗等情况，原资料明确区分。', 'It is not a universal cold remedy. The source specifically distinguishes exterior excess without sweating.'),
  traditional: t('解表剂 · 《伤寒论》', 'Exterior-releasing formula · Shang Han Lun'),
  ingredients: [ingredient('桂枝', 'Gui Zhi', 'guizhi'), ingredient('芍药', 'Shao Yao'), ingredient('炙甘草', 'Honey-processed Gan Cao', 'gancao'), ingredient('生姜', 'Sheng Jiang'), ingredient('大枣', 'Da Zao')],
  sources: [hkbu('F00002'), source('guizhi-dayi', '中国医药信息查询平台 · 桂枝汤', 'China Medical Information Platform · Gui Zhi Tang', 'https://m.dayi.org.cn/prescriptions/901847')],
  question: { prompt: t('桂枝汤和单独一味桂枝，是一回事吗？', 'Is Gui Zhi Tang the same as Gui Zhi alone?'), choices: [choice('same', '是，名字一样就一样', 'Yes, the names mean the same thing'), choice('whole', '不是，汤方有完整配伍', 'No, the formula combines materials')], answer: 'whole', explanation: t('一味本草和一张方，要分开认识。看完整组成，才不会只凭名字猜。', 'A single material and a full formula are different learning subjects. Read the composition rather than guessing from the name.') }
 }
]
export const formulaById = id => FORMULA_LESSONS.find(item => item.id === id) || null
export const formulasForDrawer = id => FORMULA_LESSONS.filter(item => item.drawer === id)
export const formulasForHerb = id => FORMULA_LESSONS.filter(item => item.ingredients.some(material => material.herbId === id))
