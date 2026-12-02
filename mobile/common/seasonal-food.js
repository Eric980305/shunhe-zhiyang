// General meal examples, not individualized dietary prescriptions.
const t = (zh, en) => ({ zh, en })
export const SEASONAL_SOURCES = [
 { title: t('香港卫生署 · 节气养生', 'Hong Kong Department of Health · seasonal context'), url: 'https://www.cmro.gov.hk/html/gb/useful_information/public_health/exhibit_boards/Health_Maintenance_on_the_24Solar_Terms.html' },
 { title: t('国家卫生健康委 · 健康饮食、合理膳食', 'National Health Commission · balanced eating'), url: 'https://www.nhc.gov.cn/sps/c100088/202505/6b7a718abd4848e8a3e98fc561a8858b.shtml' },
 { title: t('国家卫生健康委 · 处暑与秋季饮食', 'National Health Commission · late-summer/autumn food'), url: 'https://www.nhc.gov.cn/xcs/c100122/202408/4d237f4151a543d4943caff389baa451.shtml' },
 { title: t('临沂市卫生健康委 · 中国公民中医养生保健素养：四季起居', 'Linyi Health Commission · traditional seasonal sleep and wake routines'), url: 'https://wsjsw.linyi.gov.cn/info/1071/4197.htm' }
]

export const SEASONAL_FOOD = [
 {
  id: 'spring', name: t('春', 'Spring'), months: t('3—5 月', 'March–May'), title: t('春 · 清鲜舒展', 'Spring · fresh and varied'),
  routine: t('晚睡早起', 'A later bedtime, an early start'),
  routineNote: t('传统称“夜卧早起”。晚是相对冬季稍晚，随天光安排起居，先保证睡够，不是鼓励熬夜。', 'The traditional wording follows the longer daylight: later than in winter, with an early start. Keep sufficient sleep rather than staying up late.'),
  context: t('传统四时食养重视春日生发、顾护脾胃。落实到餐桌，可以从时令蔬菜和规律三餐开始，不靠“排毒”或大量进补。', 'Traditional seasonal teaching emphasizes spring growth and digestion. Everyday meals can focus on seasonal vegetables and a regular eating pattern.'),
  foods: t('菠菜、芹菜、春笋、山药、鸡蛋、豆腐。', 'Spinach, celery, bamboo shoots, Chinese yam, eggs and tofu.'),
  dishes: [
   { name: t('山药杂粮粥配鸡蛋', 'Yam and mixed-grain porridge with egg'), ingredients: t('山药、大米与燕麦，另配鸡蛋、绿叶菜。', 'Chinese yam, rice and oats, with egg and leafy vegetables.'), steps: t('山药去皮切块，与洗净的米、燕麦煮至熟软。另把鸡蛋和蔬菜做熟搭配，粥不代替整餐。', 'Peel and cut the yam, then cook with washed rice and oats until soft. Add a cooked egg and vegetables as the rest of the meal.') },
   { name: t('春笋豆腐羹', 'Bamboo-shoot and tofu soup'), ingredients: t('鲜春笋、豆腐、香菇。', 'Fresh bamboo shoots, tofu and mushrooms.'), steps: t('春笋去壳切片，先煮熟，再与豆腐、香菇煮成羹，少盐调味。', 'Peel, slice and thoroughly cook fresh shoots, then simmer with tofu and mushrooms. Season lightly.') }
  ],
  caution: t('不采食来源不明的野菜；笋类做熟。山药接触不适者注意防护，食材过敏时替换同类食物。', 'Avoid unidentified wild plants and cook shoots thoroughly. Handle yam carefully if it irritates the skin; substitute foods for allergies.')
 },
 {
  id: 'summer', name: t('夏', 'Summer'), months: t('6—8 月', 'June–August'), title: t('夏 · 清淡有营养', 'Summer · light but nourishing'),
  routine: t('晚睡早起', 'A later bedtime, an early start'),
  routineNote: t('传统称“夜卧早起”，顺应夏日昼长。仍要保持规律、充足的睡眠，不为早起压缩休息。', 'Traditional summer teaching follows longer days with a later bedtime and an early start. Keep a regular routine without cutting sleep short.'),
  context: t('传统食养关注暑热与长夏之湿。日常重点是清淡、多样与饮食卫生；不能用冰饮、甜饮或一碗汤代替正常进食。', 'Traditional teaching considers summer heat and humidity. Keep meals varied, light and hygienic rather than replacing food with cold or sweet drinks.'),
  foods: t('冬瓜、番茄、黄瓜、绿豆、豆腐、鱼。', 'Winter melon, tomatoes, cucumber, mung beans, tofu and fish.'),
  dishes: [
   { name: t('冬瓜豆腐鱼片汤', 'Winter-melon soup with tofu and fish'), ingredients: t('冬瓜、豆腐、去刺鱼片，另配主食。', 'Winter melon, tofu and deboned fish, with a staple food.'), steps: t('冬瓜切片煮软，放入豆腐、鱼片煮熟，少盐少油。鱼片熟透后再食用。', 'Simmer sliced melon until soft, add tofu and fish, and cook thoroughly. Use modest salt and oil.') },
   { name: t('绿豆杂粮饭配蔬菜', 'Mung-bean mixed-grain rice with vegetables'), ingredients: t('绿豆、大米与少量糙米，另配熟蔬菜和蛋白质食物。', 'Mung beans, rice and brown rice, with cooked vegetables and a protein food.'), steps: t('豆米洗净后煮熟，作为主食的一部分；另配蔬菜和鸡蛋或豆腐，不额外加糖。', 'Wash and fully cook beans and grains as part of the staple. Add vegetables and egg or tofu without sweetening the grains.') }
  ],
  caution: t('熟食及时食用或冷藏，避免常温久放；限水、肾病等有特殊要求时遵从原有饮食安排，不按季节自行增加饮水或豆类。', 'Refrigerate cooked food promptly. Existing fluid or kidney-related diet restrictions take priority over seasonal meal ideas.')
 },
 {
  id: 'autumn', name: t('秋', 'Autumn'), months: t('9—11 月', 'September–November'), title: t('秋 · 清润有度', 'Autumn · gentle moisture'),
  routine: t('早睡早起', 'An earlier bedtime, an early start'),
  routineNote: t('传统称“早卧早起”。随日照变化适当提早休息，起床时间以睡眠充足和自己的作息为基础。', 'Traditional autumn teaching favors an earlier bedtime and an early start. Adjust to daylight while keeping sufficient sleep and a sustainable routine.'),
  context: t('传统食养重视秋燥与润燥。日常先保证蔬果、主食与蛋白质；“润”不等于多糖，也不必人人喝药膳。', 'Traditional autumn teaching emphasizes dryness. Maintain vegetables, fruit, staples and protein; moistening does not require added sugar or medicinal soups.'),
  foods: t('梨、银耳、莲子、南瓜、燕麦、豆腐。', 'Pear, white fungus, lotus seeds, pumpkin, oats and tofu.'),
  dishes: [
   { name: t('银耳梨羹', 'Pear and white-fungus dessert soup'), ingredients: t('银耳、去核梨，按需配少量莲子。', 'White fungus, cored pear and optional lotus seeds.'), steps: t('银耳洗净泡发，与去核切块的梨一同炖至熟软，不额外加糖。作为小份配餐，不替代正餐。', 'Wash and soak the fungus, then simmer with cored pear until soft. Serve a small unsweetened portion alongside meals.') },
   { name: t('南瓜燕麦粥配豆腐', 'Pumpkin-oat porridge with tofu'), ingredients: t('南瓜、燕麦，另配豆腐和绿叶菜。', 'Pumpkin and oats, with tofu and leafy vegetables.'), steps: t('南瓜切块，与燕麦煮熟；另配豆腐和绿叶菜，保留一餐中的蛋白质。', 'Cook diced pumpkin with oats. Add tofu and leafy vegetables to retain protein and variety in the meal.') }
  ],
  caution: t('银耳现泡现做，泡发后及时冷藏；梨与粥也计入总进食量，限糖者不把甜羹当成不限量饮品。', 'Prepare soaked fungus promptly and keep it chilled. Fruit and porridge count toward overall intake; dessert soup is not unrestricted for a sugar-controlled diet.')
 },
 {
  id: 'winter', name: t('冬', 'Winter'), months: t('12—2 月', 'December–February'), title: t('冬 · 温食不盲补', 'Winter · warm meals, moderate portions'),
  routine: t('早睡晚起', 'An earlier bedtime, a later start'),
  routineNote: t('传统称“早卧晚起，必待日光”。冬日适当早休息、晚些起身，结合当地天光、工作安排与个人睡眠需要。', 'Traditional winter teaching favors an earlier bedtime and rising with daylight. Adapt to local light, work and individual sleep needs.'),
  context: t('传统食养讲冬季收藏、温养。日常可选择热乎、均衡的饭菜；温养不等于顿顿大鱼大肉，也不等于自行添加附子等药材。', 'Traditional winter teaching favors conserving and warming. Choose warm balanced meals without excessive rich food or adding medicinal aconite.'),
  foods: t('萝卜、白菜、南瓜、全谷物、豆类、适量鱼禽瘦肉。', 'Radish, cabbage, pumpkin, whole grains, beans and moderate fish, poultry or lean meat.'),
  dishes: [
   { name: t('萝卜炖瘦肉', 'Radish and lean-meat stew'), ingredients: t('白萝卜、瘦肉、少量姜，另配全谷物主食。', 'White radish, lean meat and ginger, with a whole-grain staple.'), steps: t('萝卜与肉切块，肉煮熟后继续与萝卜炖至软烂，少盐调味，撇去浮油。', 'Cut radish and meat into pieces and stew until thoroughly cooked and tender. Season lightly and skim excess fat.') },
   { name: t('白菜豆腐杂粮煲', 'Cabbage, tofu and grain pot'), ingredients: t('白菜、豆腐、杂粮饭，按需加香菇。', 'Cabbage, tofu and mixed-grain rice, with optional mushrooms.'), steps: t('白菜、豆腐与香菇煮熟，搭配热杂粮饭食用；保留蔬菜和豆制品，不只喝汤。', 'Cook cabbage, tofu and mushrooms and serve with warm mixed-grain rice. Eat the vegetables and tofu as well as the broth.') }
  ],
  caution: t('避免用酒“暖身”或无限进补。高盐汤底、肥肉与甜点不因冬季而适合多吃；有既定饮食限制时优先遵从。', 'Avoid alcohol as a warming strategy or unlimited rich food. Winter does not remove limits on salty broths, fatty meat or sweets.')
 }
]

/** Northern Hemisphere meteorological seasons; the page permits manual choice. */
export function seasonForMonth(month) {
 if (!Number.isInteger(month) || month < 1 || month > 12) return null
 return month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter'
}
