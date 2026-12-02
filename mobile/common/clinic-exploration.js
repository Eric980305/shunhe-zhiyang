import { CLINIC_CHAPTERS } from './clinic-journey.js'
import { CLINIC_HERBS } from './clinic-herbs.js'

const t = (zh, en) => ({ zh, en })
export const OUTING_INVITATIONS = {
 door: t('先跟师傅学会提问，再到山路辨认陈皮，带回药柜留下一页手记。', 'Learn to ask questions, identify Chen Pi on the trail, then bring it to the cabinet for your first notebook page.'),
 balance: t('从灯火和温水认识阴阳，再到云雾岭找薄荷，练习比较不同线索。', 'Explore yin and yang through a lamp and two cups, then compare clues while looking for Bo He on Misty ridge.'),
 elements: t('摆一摆五行木牌，再去青竹谷认识甘草，把不同药材的关系记下来。', 'Explore the five courtyard signs, then meet Gan Cao in Bamboo valley and record what makes it distinct.'),
 seasons: t('沿着六块节气路标走一程，再去认识菊花。历书背景与实际感受分开看。', 'Follow six seasonal markers, then meet Ju Hua. Keep traditional calendar context separate from actual experience.'),
 herbs: t('解开药名里的小谜题，再找一味桂枝，分清嫩枝与树皮的区别。', 'Explore the puzzle of herb names, then find Gui Zhi and distinguish young twigs from bark.'),
 case: t('跟师傅读一页医案，再认识当归。把观察到的线索与自己的提问记清楚。', 'Read a case with your mentor, then meet Dang Gui. Keep observations and questions clear.')
}
export const TRAIL_OPENINGS = {
 bamboo: t('竹叶沙沙响，师傅把药签摆在石桌上。沿途先看线索，再找名字；不用一次采完。', 'Bamboo leaves rustle above a stone table of herb labels. Read a clue, then find its name. There is no need to finish the whole trail at once.'),
 stream: t('溪边的木桥通向几处寻访点。师傅提醒：名字相近，也要看看各自的区别。', 'A wooden bridge leads to several stops. Your mentor reminds you to compare distinctions even when names sound alike.'),
 cloud: t('云雾散开，路边的药签露了出来。挑一个好奇的线索，师傅随时可以提示。', 'The mist lifts to reveal herb labels along the path. Choose a clue that interests you; your mentor can help.'),
 pine: t('松风吹过，案上的药签打乱了。慢慢读线索，找到它在小馆的那个抽屉。', 'Pine winds have scattered the labels. Read a clue slowly and find the material’s drawer in the hall.'),
 meadow: t('草径分成几条小路，每处都留着一张辨草题。走哪一处都可以，回来还能接着找。', 'Small paths cross the meadow, each with a recognition question. Choose any stop and return whenever you like.')
}

/** Project existing saves into a learning itinerary; never award XP or write progress. */
export function explorationItinerary(journey, workshop) {
 return CLINIC_CHAPTERS.map((chapter, index) => {
  const story = journey.completed.includes(chapter.id)
  const gathered = workshop.collected.includes(chapter.herb)
  const cabinet = workshop.read.includes(chapter.herb)
  return {
   chapter, index, herb: CLINIC_HERBS.find(herb => herb.id === chapter.herb),
   invitation: OUTING_INVITATIONS[chapter.id], story, gathered, cabinet,
   unlocked: index <= journey.completed.length,
   stage: !story ? 'story' : !gathered ? 'gather' : !cabinet ? 'cabinet' : 'complete',
   complete: story && gathered && cabinet
  }
 })
}
