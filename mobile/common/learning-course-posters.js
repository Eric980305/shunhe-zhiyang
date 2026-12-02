// Series artwork belongs to the client; episode frames remain on the video service.
// Keep the wording tied to the catalog. Never infer an instructor from a title.
const POSTER_COPY = {
 'neijing-bj1': { lines: ['黄帝内经'], edition: '第一部', seal: '入门' },
 'neijing-bj2': { lines: ['黄帝内经'], edition: '第二部', seal: '入门' },
 'neijing-bj3': { lines: ['黄帝内经'], edition: '第三部', seal: '入门' },
 'bagang-ni': { lines: ['八纲辨证'], edition: '中医入门', seal: '辨证' },
 'healthy-sleep': { lines: ['睡出健康来'], edition: '起居有常', seal: '安眠', tone: 'indigo' },
 'constitution': { lines: ['改善你的', '体质'], edition: '日常养护', seal: '知养' },
 'wellness-prevention': { lines: ['养生防病', '中医谈'], edition: '日常养护', seal: '养生' },
 'seasonal-wellness': { lines: ['四季养生'], edition: '顺时而养', seal: '四时' },
 'summer-wellness': { lines: ['夏季讲养生'], edition: '四时养护 · 夏', seal: '夏养', tone: 'jade' },
 'spring-wellness': { lines: ['四季养生'], edition: '春季', seal: '春养', tone: 'jade' },
 'autumn-winter': { lines: ['四季养生'], edition: '秋冬', seal: '冬藏', tone: 'ochre' },
 'seasonal-methods': { lines: ['季节养生法'], edition: '四时养护', seal: '顺时' },
 'wellness-compendium': { lines: ['中华', '养生宝典'], edition: '日常养护', seal: '养生' },
 'table-herbs': { lines: ['餐桌上的', '中药'], edition: '食材与本草', seal: '食养' },
 'food-vitality': { lines: ['吃出活力', '与健康'], edition: '日常饮食', seal: '食养' },
 'traditional-meals': { lines: ['中华传世', '养生药膳'], edition: '药膳文化', seal: '药膳' },
 'alcohol-talk': { lines: ['喝酒与解酒'], edition: '饮食文化讲座', seal: '知饮' },
 'healthy-movement': { lines: ['如何运动', '才健康'], edition: '运动与调养', seal: '动养' },
 'zhongli-essentials': { lines: ['养生秘籍'], edition: '精编版', seal: '精编' },
 'zhongli-movement': { lines: ['求医不如', '求己'], edition: '动作篇', seal: '动作' },
 'zhongli-self-care': { lines: ['求医不如', '求己'], edition: '原系列讲座', seal: '自养' },
 'zhongli-mind': { lines: ['万药心药医'], edition: '心与养生', seal: '养心', tone: 'indigo' },
 'cheng-wellness': { lines: ['百年程氏', '养生经'], edition: '传统调养', seal: '传承' },
 'moxa-lectures': { lines: ['养生有艾', '更健康'], edition: '艾灸主题讲座', seal: '艾养' },
 'neijing-ni': { lines: ['黄帝内经'], edition: '人纪 · 经典研读', seal: '人纪', tone: 'indigo' },
 'bencao-ni': { lines: ['神农本草经'], edition: '人纪 · 经典研读', seal: '人纪', tone: 'jade' },
 'shanghan-ni': { lines: ['伤寒论'], edition: '人纪 · 经典研读', seal: '人纪', tone: 'indigo' },
 'jingui-ni': { lines: ['金匮要略'], edition: '人纪 · 经典研读', seal: '人纪', tone: 'ochre' },
 'anxiety-seminar': { lines: ['老年', '焦虑障碍'], edition: '专题学术讲座', seal: '专题' },
 'depression-seminar': { lines: ['抑郁症'], edition: '中西医诊治进展', seal: '专题' },
 'stroke-seminar': { lines: ['中医药', '防治中风'], edition: '研究进展', seal: '专题' },
 'oncology-seminar': { lines: ['中医治疗', '肿瘤'], edition: '优势及前景', seal: '专题' },
 'dementia-seminar': { lines: ['老年痴呆'], edition: '中医药治疗研究进展', seal: '专题' },
 'great-physicians': { lines: ['大国医'], edition: '医者与传承', seal: '国医' },
 'tcm-cultural-stories': { lines: ['千古', '中医故事'], edition: '中医与文化', seal: '故事' },
 'yijing-mysteries': { lines: ['易经的奥秘'], edition: '传统文化讲座', seal: '易经', tone: 'indigo' },
 'wellness-culture': { lines: ['养身体', '生财气'], edition: '养生文化讲座', seal: '文化' }
}

const CATEGORY_TONES = { basics: 'cinnabar', daily: 'sage', diet: 'ochre', practice: 'jade', classics: 'indigo', topics: 'slate', stories: 'cinnabar' }

export function coursePoster(course) {
 const copy = POSTER_COPY[course.id] || { lines: [course.title], edition: '', seal: course.mark || '学' }
 return { ...copy, tone: copy.tone || CATEGORY_TONES[course.category] || 'sage' }
}
