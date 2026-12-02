import { CLINIC_HERBS, HERB_DRAWERS, CLINIC_CASES } from './clinic-herbs.js'
import { HERB_TRANSFER_CLUES, gatheringQuestionIds } from './clinic-herb-practice.js'
import { GARDEN_HERB_CLUES } from './clinic-garden-herbs.js'

export const WORKSHOP_STORAGE_KEY = 'shunhe_clinic_workshop_v1'
const t = (zh, en) => ({ zh, en })
export const CLINIC_LEVELS = [
 { xp: 0, name: t('初入药馆', 'New apprentice') },
 { xp: 120, name: t('识草学徒', 'Herb explorer') },
 { xp: 300, name: t('采药能手', 'Skilled gatherer') },
 { xp: 600, name: t('百草知友', 'Herbal companion') },
 { xp: 1000, name: t('小馆守艺人', 'Keeper of the hall') }
]
export const GATHERING_ROUTES = [
 { id: 'bamboo', name: t('青竹谷', 'Bamboo valley'), drawers: ['qi', 'food'], x: 25, y: 80 },
 { id: 'stream', name: t('溪水湾', 'Jade stream'), drawers: ['blood', 'damp'], x: 73, y: 60 },
 { id: 'cloud', name: t('云雾岭', 'Misty ridge'), drawers: ['wind', 'heat'], x: 30, y: 43 },
 { id: 'pine', name: t('松风坡', 'Pine hillside'), drawers: ['move', 'rest', 'phlegm'], x: 72, y: 28 },
 { id: 'meadow', name: t('百草原', 'Herbal meadow'), drawers: ['flow', 'warm', 'astringent'], x: 35, y: 16 }
]

// Each recognition clue paraphrases a distinction in the source-backed herb entry.
export const HERB_CLUES = {
 baizhu: t('同一味药，生品偏燥湿利水，麸炒品偏健脾和胃。它是？', 'Its raw form emphasizes dampness and water; bran-roasting emphasizes digestive support. Which herb?'),
 huangqi: t('生品传统上偏益气固表，蜜炙后偏补中益气。它是？', 'Its raw form supports exterior qi; honey processing emphasizes middle qi. Which herb?'),
 gancao: t('常说它能调和诸药，生品与蜜炙品的传统侧重不同。它是？', 'Known for harmonizing formulas, its raw and honey-processed forms have different roles. Which herb?'),
 dihuang: t('生品偏清热凉血、养阴生津，熟品偏补血滋阴。它是？', 'The dried raw form cools blood and supports fluids; the prepared form emphasizes blood and yin nourishment. Which herb?'),
 shanzha: t('这种果实可作生品、炒品或焦品；学习它时，要分清消食与兼顾便溏的侧重。它是？', 'This fruit has raw, roasted and deep-roasted forms; compare food-stagnation and loose-stool roles. Which herb?'),
 biandou: t('这种豆类的生品与炒品都谈健脾化湿，炒后更偏健脾止泻。它是？', 'This bean has raw and roasted forms; roasting emphasizes spleen support with loose stools. Which herb?'),
 chenpi: t('它是理气药的例子，兼有燥湿化痰的传统用途，不能当作补气药替用。它是？', 'A qi-moving example with a traditional dampness/phlegm role; it does not replace a qi-supporting herb. Which herb?'),
 bohe: t('清凉芳香，传统上疏散风热、清利头目；它不是补益体力的药。它是？', 'Cool and aromatic, it traditionally disperses wind-heat and benefits the head and eyes. Which herb?'),
 suanzaoren: t('这种种仁传统上养心安神、敛汗生津，生品与炒品可作比较。它是？', 'This kernel traditionally nourishes the heart, calms the spirit and restrains sweating; compare raw and roasted forms. Which herb?'),
 dangshen: t('它与陈皮作对照：重点是补中益气、健脾益肺，而不是理气。它是？', 'Compared with Chen Pi, it emphasizes supporting middle qi, spleen and lung rather than moving qi. Which herb?'),
 danggui: t('它不只补血，还兼活血、润肠，不能与白芍简单互换。它是？', 'It nourishes and also moves blood, with a bowel-moistening role; it is not interchangeable with Bai Shao. Which herb?'),
 baishao: t('它偏养血敛阴，兼有柔肝止痛的传统用途，与当归的活血润肠侧重不同。它是？', 'It emphasizes nourishing blood and restraining yin, unlike Dang Gui’s additional blood movement and bowel moistening. Which herb?'),
 maidong: t('它偏养阴生津、润肺清心，与党参补气的学习方向不同。它是？', 'It emphasizes yin, fluids and lung moistening, rather than Dang Shen’s qi-supporting direction. Which herb?'),
 maiya: t('生品偏健脾和胃，炒品兼消食回乳；不是炒得越焦越好。它是？', 'Its raw form supports digestion; the roasted form also has food-stagnation and lactation-related roles. Which herb?'),
 jineijin: t('它并非植物，药用部位是鸡砂囊的内壁。它是？', 'Not a plant: the medicinal part is the inner lining of a chicken’s gizzard. Which material?'),
 foshou: t('它与陈皮同柜，传统上更侧重疏肝理气、和胃止痛。它是？', 'In the same learning drawer as Chen Pi, it emphasizes moving liver qi and harmonizing the stomach. Which herb?'),
 sharen: t('它是芳香化湿药的例子，传统上化湿开胃、温脾止泻。它是？', 'An aromatic dampness example, traditionally supporting appetite and warming spleen-related digestion. Which herb?'),
 zisuye: t('与薄荷的凉散不同，它偏温散，传统用途包括解表散寒、行气和胃。它是？', 'Unlike cool mint, it is warm and traditionally disperses exterior cold and harmonizes stomach qi. Which herb?'),
 guizhi: t('它取嫩枝，肉桂取树皮，两种药用部位和传统侧重不能互换。这里说的是？', 'It uses young twigs, while Rou Gui uses bark. Their parts and roles are not interchangeable. Which is the twig material?'),
 jinyinhua: t('它性寒，传统上清热解毒、凉散风热，与紫苏叶温散的方向不同。它是？', 'Cold in nature, it traditionally clears heat/toxin patterns and disperses wind-heat, unlike warm perilla leaf. Which herb?'),
 juhua: t('它传统上散风清热、平肝明目，本馆把它放在清热生津柜作学习比较。它是？', 'Traditionally dispersing wind-heat and supporting liver-related eye roles, it is studied in the Heat & fluids drawer. Which herb?'),
 lugen: t('同样谈生津，它偏清热；麦冬则更侧重养阴润燥。它是？', 'Both are studied for fluids: this one emphasizes clearing heat, while Mai Dong emphasizes nourishing yin and moistening. Which herb?'),
 fuling: t('它是真菌的菌核，传统上利水渗湿，还兼健脾宁心。它是？', 'A fungal sclerotium, traditionally studied for water movement as well as spleen support and calming. Which material?'),
 yiyiren: t('它与茯苓一起学习健脾渗湿，兼有除痹、止泻的传统用途；食品用途与药用不能画等号。它是？', 'Studied alongside Fu Ling for spleen/dampness roles, with traditional joint and loose-stool roles; food and medicinal use differ. Which material?'),
 zexie: t('同在利水柜，茯苓兼健脾宁心；它更偏利小便、清湿热。它是？', 'In the water-related drawer, Fu Ling also supports spleen/calming roles; this one emphasizes urination and damp-heat. Which herb?'),
 jiegeng: t('比较化痰药时，它偏宣肺利咽；浙贝母偏清热化痰，紫菀偏润肺下气。它是？', 'In the phlegm comparison, it disperses lung qi and benefits the throat; Zhe Bei Mu clears heat and Zi Wan moistens. Which herb?'),
 zhebeimu: t('它传统上清热散结、化痰止咳，与川贝母是不同药材，不能只凭“贝母”二字互换。它是？', 'It traditionally clears heat, disperses nodules and transforms phlegm; it is distinct from Chuan Bei Mu. Which herb?'),
 ziwan: t('与浙贝母苦寒清热不同，它偏温润，传统上润肺下气、消痰止咳。它是？', 'Unlike bitter-cold Zhe Bei Mu, it is warm and traditionally moistens the lung and directs qi downward. Which herb?'),
 baiziren: t('与酸枣仁同看安神方向，它还兼有润肠的传统用途。它是？', 'Studied alongside Suan Zao Ren for calming, this kernel additionally has a bowel-moistening role. Which herb?'),
 shouwuteng: t('又称夜交藤，药用部位是藤茎，不是何首乌块根。它是？', 'Also called Ye Jiao Teng, it uses the vine stem rather than He Shou Wu root. Which herb?'),
 danshen: t('名字虽然带“参”，它是活血药的例子；党参则是补气药的例子。它是？', 'Despite sharing the name ending “Shen”, it illustrates blood movement, while Dang Shen illustrates qi support. Which herb?'),
 chuanxiong: t('与白芍偏养血敛阴不同，它偏行散，传统上活血行气、祛风止痛。它是？', 'Unlike Bai Shao’s nourishment and restraint, it emphasizes moving blood and qi and dispersing wind. Which herb?'),
 yimucao: t('名字不能理解为“所有女性都适合”，它的学习方向是活血调经，兼利尿消肿。它是？', 'Its name does not mean suitable for all women; it is studied for blood movement in menstrual patterns and water movement. Which herb?'),
 ganjiang: t('它取干燥根茎，传统上温中散寒；与生姜、炮姜不能当作只差含水量。它是？', 'A dried rhizome traditionally warming the middle; it is not merely fresh or heat-processed ginger with different water content. Which herb?'),
 rougui: t('它取树皮，桂枝取嫩枝；它是温里散寒药的学习例子。它是？', 'It uses bark, while Gui Zhi uses young twigs. It is studied as an interior-warming example. Which herb?'),
 gaoliangjiang: t('与山楂的食积方向比较，它更侧重胃寒，传统上温胃散寒、消食止痛。它是？', 'Compared with Shan Zha’s food-stagnation focus, it emphasizes stomach cold and traditional stomach warming. Which herb?'),
 wuweizi: t('与黄芪重益气固表不同，它重收敛固涩，兼益气生津、宁心。它是？', 'Unlike Huang Qi’s exterior-qi support, it emphasizes astringent restraint with additional qi/fluid and calming roles. Which herb?'),
 lianzi: t('本格讲种子，不是苦味的莲子心；传统用途包括补脾止泻、养心安神。它是？', 'This entry is the seed, not the bitter lotus plumule; traditional roles include spleen support and heart calming. Which material?'),
 qianshi: t('与莲子同柜比较，它偏益肾固精、补脾止泻，兼祛湿止带；莲子另有养心侧重。它是？', 'Compared with Lian Zi, it emphasizes kidney restraint, spleen support and dampness-related roles, rather than additional heart nourishment. Which material?')
}
Object.assign(HERB_CLUES, GARDEN_HERB_CLUES)
const herbIds = CLINIC_HERBS.map(herb => herb.id)
const legacyHerbIds = herbIds.slice(0, 39)
// Keep the original IDs/indices first, so old unanswered choices do not change.
const reviewQuestionIds = herbIds.flatMap(id => [id + ':recognize', id + ':category'])
const questionIds = [...legacyHerbIds.flatMap(id => [id + ':recognize', id + ':category']), ...legacyHerbIds.flatMap(id => gatheringQuestionIds(id).slice(1)), ...herbIds.slice(39).flatMap(id => [id + ':recognize', id + ':category', id + ':apply', id + ':caution'])]
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const validIds = value => Array.isArray(value) ? [...new Set(value.filter(id => herbIds.includes(id)))].slice(0, herbIds.length) : []
const isFinished = run => run && run.index === run.questions.length
export const routeForHerb = id => GATHERING_ROUTES.find(route => route.drawers.includes(CLINIC_HERBS.find(herb => herb.id === id)?.drawer)) || null
export const routeHerbs = id => CLINIC_HERBS.filter(herb => GATHERING_ROUTES.find(route => route.id === id)?.drawers.includes(herb.drawer))
export const freshWorkshop = () => ({ version: 3, legacyXp: 0, xp: 0, correct: 0, collected: [], read: [], serial: 0, run: null, pausedRuns: [], gatherHistory: {}, gatherFocus: '', studyQuestions: {} })
export function workshopLevel(progress) {
 let index = 0
 for (let i = 1; i < CLINIC_LEVELS.length; i++) if (progress.xp >= CLINIC_LEVELS[i].xp) index = i
 const current = CLINIC_LEVELS[index], next = CLINIC_LEVELS[index + 1] || null
 return { index: index + 1, current, next, percent: next ? Math.floor((progress.xp - current.xp) / (next.xp - current.xp) * 100) : 100 }
}
/** Preserve pre-1.24.3 unfinished rounds exactly as they were displayed. */
function legacyShuffle(items, seed) {
 const result = [...items]; let random = seed >>> 0
 for (let i = result.length - 1; i > 0; i--) {
  random = (Math.imul(random, 1664525) + 1013904223) >>> 0
  const j = random % (i + 1); [result[i], result[j]] = [result[j], result[i]]
 }
 return result
}
/** Mix all seed bits before Fisher-Yates selection; do not modulo LCG low bits. */
function shuffle(items, seed) {
 const result = [...items]; let state = seed >>> 0
 for (let i = result.length - 1; i > 0; i--) {
  state = (state + 0x6d2b79f5) >>> 0
  let mixed = Math.imul(state ^ (state >>> 15), state | 1)
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
  const random = ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  const j = Math.floor(random * (i + 1)); [result[i], result[j]] = [result[j], result[i]]
 }
 return result
}
/** Stable choices make an unanswered encounter identical after reload or locale changes. */
export function clinicQuestion(run, index = run?.index) {
 const id = run?.questions[index]
 if (!questionIds.includes(id)) return null
 const [herbId, kind] = id.split(':'), herb = CLINIC_HERBS.find(item => item.id === herbId)
 const category = kind === 'category', answer = category ? herb.drawer : herbId
 const legacySeed = run.serial * 97 + index * 31 + questionIds.indexOf(id)
 const modern = run.choiceVersion === 2, shuffleChoices = modern ? shuffle : legacyShuffle
 const seed = modern ? (run.choiceSeed ^ Math.imul(run.serial, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b) ^ Math.imul(questionIds.indexOf(id) + 1, 0xc2b2ae35)) >>> 0 : legacySeed
 const pool = category ? HERB_DRAWERS : run.catalogVersion === 2 ? CLINIC_HERBS : CLINIC_HERBS.slice(0, 39)
 const others = shuffleChoices(pool.filter(item => item.id !== answer), seed).slice(0, 3)
 const target = pool.find(item => item.id === answer)
 const alternate = kind === 'apply' ? 0 : kind === 'caution' ? 1 : -1
 const explanation = alternate === 1 ? t(herb.nature.zh + '。' + herb.caution.zh, herb.nature.en + '. ' + herb.caution.en) : herb.overview ? t(herb.overview.zh + ' ' + herb.question.zh, herb.overview.en + ' ' + herb.question.en) : t(herb.forms.map(form => form.name.zh + '：' + form.use.zh).join(' '), herb.forms.map(form => form.name.en + ': ' + form.use.en).join(' '))
 return { id, herb, answer, kind,
  prompt: category ? t('在本馆的学习药柜中，' + herb.name.zh + '归在哪一类？', 'Which learning drawer contains ' + herb.name.en + ' in this hall?') : alternate >= 0 ? HERB_TRANSFER_CLUES[herbId][alternate] : HERB_CLUES[herbId],
  options: shuffleChoices([target, ...others], seed + 71).map(item => ({ id: item.id, name: item.name })),
  explanation: category ? HERB_DRAWERS.find(item => item.id === herb.drawer).note : explanation }
}
// One unfinished review and one question per herb; the global serial never rewinds.
const activityKey = run => run?.mode === 'review' ? 'review' : run?.mode === 'gather' ? 'gather:' + run.questions[0].split(':')[0] : ''
export function pendingWorkshopRun(progress, mode, herbId) {
 const key = mode === 'review' ? 'review' : 'gather:' + herbId
 return [progress.run, ...(progress.pausedRuns || [])].find(run => run && !isFinished(run) && activityKey(run) === key) || null
}
/** One recent trail cue is independent of the saved tasks and collection state. */
export function rememberGathering(progress) {
 const run = progress.run
 if (run?.mode !== 'gather') return progress
 const id = run.questions[0].split(':')[0]
 const gatherFocus = run.answers.length && run.answers[0] === id ? '' : id
 return progress.gatherFocus === gatherFocus ? progress : { ...progress, gatherFocus }
}
export function pauseWorkshop(progress) {
 const run = progress.run
 if (!run || isFinished(run)) return progress
 const pausedRuns = (progress.pausedRuns || []).filter(item => activityKey(item) !== activityKey(run))
 return { ...rememberGathering(progress), run: null, pausedRuns: [...pausedRuns, run] }
}
const studyVariants = id => [...gatheringQuestionIds(id), id + ':category']
function nextStudyQuestion(id, previous, excluded = []) {
 const variants = studyVariants(id), start = variants.indexOf(previous)
 for (let step = 1; step <= variants.length; step++) {
  const candidate = variants[(start + step) % variants.length]
  if (candidate !== previous && !excluded.includes(candidate)) return candidate
 }
 return null
}
function reviewHerbs(progress, serial) {
 const collected = new Set(progress.collected)
 const fresh = herbIds.filter(id => !collected.has(id)), known = herbIds.filter(id => collected.has(id))
 // Prefer three new herbs and two reviews; scarce pools give their remaining slots to the other.
 const knownCount = Math.min(known.length, Math.max(2, 5 - fresh.length)), freshCount = 5 - knownCount
 const rotate = (pool, count) => Array.from({ length: count }, (_, i) => pool[((serial - 1) * count + i) % pool.length])
 const newHerbs = rotate(fresh, freshCount), review = rotate(known, knownCount), result = []
 for (let i = 0; i < Math.max(freshCount, knownCount); i++) {
  if (i < freshCount) result.push(newHerbs[i])
  if (i < knownCount) result.push(review[i])
 }
 return result
}
function activateActivity(progress, mode, herbId, random) {
 const pending = pendingWorkshopRun(progress, mode, herbId)
 if (pending && pending === progress.run) return progress
 if (!pending && progress.serial >= 1000000) return progress
 const next = pauseWorkshop(progress)
 const pausedRuns = (next.pausedRuns || []).filter(run => run !== pending)
 if (pending) return { ...next, pausedRuns, run: pending }
 const serial = progress.serial + 1
 const variants = gatheringQuestionIds(herbId), previous = progress.studyQuestions?.[herbId] || progress.gatherHistory?.[herbId]?.question
 const questions = mode === 'gather' ? [variants[(variants.indexOf(previous) + 1) % variants.length]] : reviewHerbs(progress, serial).map(id => nextStudyQuestion(id, progress.studyQuestions?.[id] || progress.gatherHistory?.[id]?.question))
 const choiceSeed = Math.floor(random() * 4294967296) >>> 0
 return { ...next, serial, pausedRuns, run: { serial, mode, catalogVersion: 2, choiceVersion: 2, choiceSeed, questions, index: 0, answers: [] } }
}
export function startGathering(progress, herbId, random = Math.random) {
 return herbIds.includes(herbId) ? activateActivity(progress, 'gather', herbId, random) : progress
}
/** Explicit practice finishes only this herb's answered task, never another activity. */
export function practiceGathering(progress, herbId, random = Math.random) {
 if (!herbIds.includes(herbId)) return progress
 const pending = pendingWorkshopRun(progress, 'gather', herbId)
 if (!pending || !pending.answers.length) return startGathering(progress, herbId, random)
 if (progress.serial >= 1000000) return progress
 const next = pending === progress.run ? { ...progress, run: null } : { ...progress, pausedRuns: (progress.pausedRuns || []).filter(run => run !== pending) }
 // Infer the first retry from an older save even if it predates gatherHistory.
 next.gatherHistory = { ...next.gatherHistory, [herbId]: { question: pending.questions[0], correct: pending.answers[0] === herbId } }
 return startGathering(next, herbId, random)
}
export function herbNeedsPractice(progress, herbId) {
 const pending = pendingWorkshopRun(progress, 'gather', herbId)
 if (pending?.answers.length) return pending.answers[0] !== herbId
 return progress.gatherHistory?.[herbId]?.correct === false
}
export function startReview(progress, random = Math.random) {
 return activateActivity(progress, 'review', null, random)
}
/** Commit once per serial/index/revision. Correct learning answers can light an herb. */
export function workshopAction(progress, action) {
 if (!action || typeof action !== 'object') return progress
 if (action.type === 'read') return !herbIds.includes(action.herbId) || progress.read.includes(action.herbId) ? progress : { ...progress, read: [...progress.read, action.herbId] }
 const run = progress.run
 if (!run || action.serial !== run.serial || action.index !== run.index || (action.revision === undefined ? 0 : action.revision) !== (run.revision || 0) || isFinished(run)) return progress
 if (action.type === 'leave') return { ...progress, run: null }
 const question = clinicQuestion(run), answered = run.answers.length > run.index
 if (action.type === 'collect' && answered && run.answers[run.index] === question.answer && !progress.collected.includes(question.herb.id)) return { ...progress, collected: [...progress.collected, question.herb.id], gatherFocus: progress.gatherFocus === question.herb.id ? '' : progress.gatherFocus }
 if (action.type === 'retry' && run.mode === 'review' && answered && run.answers[run.index] !== question.answer && (run.revision || 0) < 1000000) {
  const replacement = nextStudyQuestion(question.herb.id, question.id, run.questions)
  if (!replacement) return progress
  return { ...progress, run: { ...run, questions: run.questions.map((id, index) => index === run.index ? replacement : id), answers: run.answers.slice(0, run.index), revision: (run.revision || 0) + 1 } }
 }
 if (action.type === 'answer') {
  if (answered || !question.options.some(option => option.id === action.option)) return progress
  const correct = action.option === question.answer
  return { ...progress, correct: progress.correct + (correct ? 1 : 0), xp: progress.xp + (correct ? 10 : 0),
   ...(run.mode === 'gather' ? { gatherHistory: { ...progress.gatherHistory, [question.herb.id]: { question: question.id, correct } } } : {}),
   studyQuestions: { ...progress.studyQuestions, [question.herb.id]: question.id },
   gatherFocus: correct && progress.gatherFocus === question.herb.id ? '' : progress.gatherFocus,
   collected: correct && !progress.collected.includes(question.herb.id) ? [...progress.collected, question.herb.id] : progress.collected,
   run: { ...run, answers: [...run.answers, action.option] } }
 }
 if (action.type === 'advance' && answered) return { ...progress, run: { ...run, index: run.index + 1 } }
 return progress
}
/** Bound and normalize local snapshots; legacy reading is not gathering. */
export function restoreWorkshop(value) {
 const progress = freshWorkshop()
 if (!value || typeof value !== 'object') return progress
 if ([1, 2].includes(value.version)) {
  progress.legacyXp = value.version === 2 && integer(value.xp, 0, 1000000000) ? value.xp : CLINIC_CASES.filter(entry => integer(value.best?.[entry.legacy], 20, 100)).length * 20
  progress.xp = progress.legacyXp
  progress.read = validIds(value.discovered)
  const forms = CLINIC_CASES.map(entry => entry.herb + ':' + entry.method)
  progress.collected = validIds(Array.isArray(value.mastered) ? value.mastered.filter(id => forms.includes(id)).map(id => id.split(':')[0]) : [])
  return progress
 }
 if (value.version !== 3) return progress
 progress.legacyXp = integer(value.legacyXp, 0, 1000000000) ? value.legacyXp : 0
 progress.correct = integer(value.correct, 0, 5000000) ? value.correct : 0
 progress.xp = progress.legacyXp + progress.correct * 10
 progress.collected = validIds(value.collected); progress.read = validIds(value.read)
 const hasStudyQuestions = value.studyQuestions && typeof value.studyQuestions === 'object' && !Array.isArray(value.studyQuestions)
 if (hasStudyQuestions) for (const id of herbIds) if (studyVariants(id).includes(value.studyQuestions[id])) progress.studyQuestions[id] = value.studyQuestions[id]
 if (value.gatherHistory && typeof value.gatherHistory === 'object' && !Array.isArray(value.gatherHistory)) {
  for (const id of herbIds) {
   const item = value.gatherHistory[id]
   if (item && gatheringQuestionIds(id).includes(item.question) && typeof item.correct === 'boolean' && (!item.correct || progress.collected.includes(id))) progress.gatherHistory[id] = { question: item.question, correct: item.correct }
  }
 }
 progress.serial = integer(value.serial, 0, 1000000) ? value.serial : 0
 const serials = new Set(), activities = new Set()
 let retainedCorrect = 0
 function restoreRun(run, paused = false) {
  if (!run || !integer(run.serial, 1, progress.serial) || !['gather', 'review'].includes(run.mode)) return null
  if ((run.choiceVersion !== undefined || run.choiceSeed !== undefined) && (run.choiceVersion !== 2 || !integer(run.choiceSeed, 0, 4294967295))) return null
  if (run.revision !== undefined && !integer(run.revision, 0, 1000000)) return null
  if (run.catalogVersion !== undefined && run.catalogVersion !== 2) return null
  const length = run.mode === 'gather' ? 1 : 5
  if (!Array.isArray(run.questions) || run.questions.length !== length || new Set(run.questions).size !== length || !run.questions.every(id => questionIds.includes(id))) return null
  if (run.mode === 'gather' && !gatheringQuestionIds(run.questions[0].split(':')[0]).includes(run.questions[0])) return null
  if (!integer(run.index, 0, length) || paused && isFinished(run) || !Array.isArray(run.answers) || run.answers.length < run.index || run.answers.length > Math.min(run.index + 1, length)) return null
  if (!run.answers.every((answer, i) => clinicQuestion(run, i).options.some(option => option.id === answer))) return null
  const correct = run.answers.filter((answer, i) => answer === clinicQuestion(run, i).answer).length
  if (retainedCorrect + correct > progress.correct || (run.mode === 'gather' && correct && !progress.collected.includes(clinicQuestion(run, 0).herb.id))) return null
  const key = activityKey(run)
  if (serials.has(run.serial) || activities.has(key)) return null
  serials.add(run.serial); activities.add(key); retainedCorrect += correct
  const choices = run.choiceVersion === 2 ? { choiceVersion: 2, choiceSeed: run.choiceSeed } : {}
  return { serial: run.serial, mode: run.mode, ...(run.catalogVersion === 2 ? { catalogVersion: 2 } : {}), ...choices, ...(run.revision !== undefined ? { revision: run.revision } : {}), questions: [...run.questions], index: run.index, answers: [...run.answers] }
 }
 progress.run = restoreRun(value.run)
 if (Array.isArray(value.pausedRuns)) progress.pausedRuns = value.pausedRuns.slice(0, herbIds.length + 1).map(run => restoreRun(run, true)).filter(Boolean)
 for (const run of [progress.run, ...progress.pausedRuns]) {
  if (run?.mode === 'gather' && run.answers.length) { const id = run.questions[0].split(':')[0]; progress.gatherHistory[id] = { question: run.questions[0], correct: run.answers[0] === id } }
 }
 if (!hasStudyQuestions) {
  for (const id of herbIds) if (progress.gatherHistory[id]) progress.studyQuestions[id] = progress.gatherHistory[id].question
  for (const run of [progress.run, ...progress.pausedRuns].filter(Boolean).sort((a, b) => a.serial - b.serial)) {
   for (let index = 0; index < run.answers.length; index++) { const question = clinicQuestion(run, index); progress.studyQuestions[question.herb.id] = question.id }
  }
 }
 if (Object.prototype.hasOwnProperty.call(value, 'gatherFocus')) {
  const id = value.gatherFocus, pending = herbIds.includes(id) && pendingWorkshopRun(progress, 'gather', id)
  if (herbIds.includes(id) && (pending && (!pending.answers.length || pending.answers[0] !== id) || progress.gatherHistory[id]?.correct === false)) progress.gatherFocus = id
 } else {
  // An older save can contain many paused herbs. Infer only the last gathering.
  const gatherings = [...progress.pausedRuns, progress.run].filter(run => run?.mode === 'gather')
  const last = gatherings[gatherings.length - 1]
  if (last) progress.gatherFocus = rememberGathering({ ...progress, run: last }).gatherFocus
 }
 return progress
}
