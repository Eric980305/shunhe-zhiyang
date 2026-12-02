export const ORDER_RULES = {
  "revision": 3,
  "boardSize": 3,
  "refresh": "available-rarity-balanced",
  "delivery": "all-or-nothing",
  "quotes": "stable-id-snapshot",
  "legacyVisitors": [
    "gatherer",
    "elder",
    "pharmacist",
    "sweat",
    "thirst",
    "fatigue"
  ],
  "visitors": [
    {
      "id": "gatherer",
      "role": "采药人",
      "portrait": 0
    },
    {
      "id": "elder",
      "role": "剧情病人",
      "portrait": 1
    },
    {
      "id": "pharmacist",
      "role": "药师",
      "portrait": 2
    },
    {
      "id": "sweat",
      "role": "剧情病人",
      "portrait": 3
    },
    {
      "id": "thirst",
      "role": "剧情病人",
      "portrait": 4
    },
    {
      "id": "fatigue",
      "role": "剧情病人",
      "portrait": 5
    },
    {
      "id": "apprentice",
      "role": "药徒",
      "portrait": 6
    },
    {
      "id": "master",
      "role": "药师",
      "portrait": 7
    },
    {
      "id": "cough",
      "role": "剧情病人",
      "portrait": 8
    }
  ],
  "templates": [
    {
      "id": "gather-mint",
      "visitor": "gatherer",
      "name": "采药人 · 阿青",
      "needs": {
        "bohe": 3
      },
      "bonus": 18,
      "xp": 15,
      "text": "阿青带着采药笔记来访，请你帮忙备齐薄荷，用于师傅的药材辨识课。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "gather-perilla",
      "visitor": "gatherer",
      "name": "采药人 · 阿青",
      "needs": {
        "zisuye": 3
      },
      "bonus": 18,
      "xp": 15,
      "text": "今日采药归来，阿青想整理紫苏叶标本，请帮他备一份课堂用的药材。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "apprentice-leaves",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "bohe": 2,
        "zisuye": 2
      },
      "bonus": 24,
      "xp": 18,
      "text": "小禾要练习区分薄荷与紫苏。请分别备齐两种药材，交给他带回药堂。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "pharmacist-slices",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "bohe": 2
      },
      "bonus": 28,
      "xp": 18,
      "text": "顾师傅来为药堂补货，需要已经加工好的薄荷饮片，鲜药材不能代替。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "apprentice-mixed",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "bohe": 3
      },
      "bonus": 24,
      "xp": 18,
      "text": "小禾准备对照原药材与加工成品。请备好薄荷和薄荷饮片，两样都要。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "pharmacist-garden",
      "visitor": "pharmacist",
      "name": "药师 · 沈娘",
      "needs": {
        "bohe": 1,
        "zisuye": 3
      },
      "bonus": 22,
      "xp": 18,
      "text": "沈娘来访订购两种药材。她已列好备货清单，请按各自数量交付。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "cough-lesson",
      "visitor": "cough",
      "name": "药堂访客 · 小满",
      "needs": {
        "bohe": 1
      },
      "bonus": 18,
      "xp": 15,
      "text": "小满轻咳着来访。师傅已在故事中给出药单，请你按单备齐薄荷饮片。",
      "note": "这是师傅已辨证的虚构课堂情境；图中姿态只服务于故事，不用于判断现实病症。",
      "rarity": "common"
    },
    {
      "id": "elder-chrys",
      "visitor": "elder",
      "name": "药堂访客 · 林伯",
      "needs": {
        "juhua": 2
      },
      "bonus": 35,
      "xp": 20,
      "text": "近日头胀、眼涩。师傅在这则故事中辨为风热上扰，药单需要菊花饮片。",
      "note": "剧情辨证：风热上扰。认识菊花疏散风热、平肝明目的传统用途。",
      "rarity": "common"
    },
    {
      "id": "patient-sweat",
      "visitor": "sweat",
      "name": "师傅门诊 · 周先生",
      "needs": {
        "yupingfeng": 1
      },
      "bonus": 100,
      "xp": 45,
      "text": "平日容易自汗、怕风。故事中的师傅已辨为表虚自汗，请按药单备玉屏风散。",
      "note": "配伍讲解：黄芪、白术益气，配防风，学习益气固表止汗的传统思路。",
      "rarity": "rare"
    },
    {
      "id": "patient-thirst",
      "visitor": "thirst",
      "name": "师傅门诊 · 许先生",
      "needs": {
        "shengmai": 1
      },
      "bonus": 120,
      "xp": 50,
      "text": "劳累后气短、口渴。故事中的师傅已辨为气阴两虚，药单需要生脉散。",
      "note": "配伍讲解：人参益气、麦冬养阴，五味子收敛，三味共同认识益气生津。",
      "rarity": "epic"
    },
    {
      "id": "patient-fatigue",
      "visitor": "fatigue",
      "name": "师傅门诊 · 柳姑娘",
      "needs": {
        "sijunzi": 1
      },
      "bonus": 150,
      "xp": 55,
      "text": "近来食少、乏力。故事中的师傅已辨为脾胃气虚，请备一份四君子汤。",
      "note": "配伍讲解：人参、白术、茯苓、炙甘草，学习益气健脾的传统思路。",
      "rarity": "epic"
    },
    {
      "id": "two-slices",
      "visitor": "pharmacist",
      "name": "药师 · 沈娘",
      "needs": {
        "bohe": 1,
        "juhua": 1
      },
      "bonus": 35,
      "xp": 22,
      "text": "药堂的饮片柜需要补货。沈娘分别订了薄荷饮片和菊花饮片，请按清单备齐。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "pharmacy-hawthorn",
      "visitor": "pharmacist",
      "name": "药师 · 沈娘",
      "needs": {
        "shanzha": 2
      },
      "bonus": 45,
      "xp": 22,
      "text": "沈娘为街坊药堂补充山楂片，请交付药坊加工完成的饮片。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "common"
    },
    {
      "id": "apprentice-kit",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "roasted_licorice": 1,
        "shanzha": 1
      },
      "bonus": 35,
      "xp": 22,
      "text": "小禾来领取两种加工规格样品，用于整理药堂的饮片识别册。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "rare"
    },
    {
      "id": "pharmacy-astragalus",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "huangqi": 1,
        "bohe": 1
      },
      "bonus": 45,
      "xp": 25,
      "text": "顾师傅需要补齐根类与叶类饮片的展示样品，请分清药材与成品。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "rare"
    },
    {
      "id": "formula-stock",
      "visitor": "pharmacist",
      "name": "药师 · 沈娘",
      "needs": {
        "shengmai": 1,
        "sijunzi": 1
      },
      "bonus": 170,
      "xp": 55,
      "text": "沈娘订购两种药坊成品，分别入库作课堂展示。这是一张备货单，成品不混合使用。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "epic"
    },
    {
      "id": "garden-stock",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "renshen": 1,
        "bohe": 2,
        "gouqi": 2
      },
      "bonus": 65,
      "xp": 35,
      "text": "顾师傅准备药用部位辨识课，需要根、叶和果实三种药材，请分别备齐。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "epic"
    },
    {
      "id": "herb-kit",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "huangqi": 2,
        "baizhu": 2,
        "fangfeng": 1
      },
      "bonus": 60,
      "xp": 35,
      "text": "小禾要为配伍学习课整理三种药材。按备货清单逐项交付即可，游戏份数不是实际配方比例。",
      "note": "这是游戏药堂的备货清单，数量仅用于资源交付。",
      "rarity": "rare"
    },
    {
      "id": "botany-dihuang",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "dihuang": 2
      },
      "bonus": 20,
      "xp": 15,
      "rarity": "common",
      "text": "请备齐地黄，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-biandou",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "biandou": 2
      },
      "bonus": 21,
      "xp": 15,
      "rarity": "common",
      "text": "请备齐白扁豆，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-chenpi",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "chenpi": 2
      },
      "bonus": 22,
      "xp": 16,
      "rarity": "common",
      "text": "请备齐陈皮，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-suanzaoren",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "suanzaoren": 2
      },
      "bonus": 23,
      "xp": 17,
      "rarity": "common",
      "text": "请备齐酸枣仁，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-dangshen",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "dangshen": 2
      },
      "bonus": 24,
      "xp": 18,
      "rarity": "common",
      "text": "请备齐党参，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-danggui",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "danggui": 2
      },
      "bonus": 25,
      "xp": 19,
      "rarity": "common",
      "text": "请备齐当归，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-baishao",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "baishao": 2
      },
      "bonus": 26,
      "xp": 20,
      "rarity": "common",
      "text": "请备齐白芍，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-maiya",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "maiya": 2
      },
      "bonus": 27,
      "xp": 21,
      "rarity": "common",
      "text": "请备齐麦芽，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-jineijin",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "jineijin": 2
      },
      "bonus": 28,
      "xp": 22,
      "rarity": "common",
      "text": "请备齐鸡内金，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-foshou",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "foshou": 2
      },
      "bonus": 29,
      "xp": 23,
      "rarity": "rare",
      "text": "请备齐佛手，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-sharen",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "sharen": 2
      },
      "bonus": 30,
      "xp": 24,
      "rarity": "rare",
      "text": "请备齐砂仁，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-guizhi",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "guizhi": 2
      },
      "bonus": 31,
      "xp": 25,
      "rarity": "rare",
      "text": "请备齐桂枝，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-jinyinhua",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "jinyinhua": 2
      },
      "bonus": 32,
      "xp": 26,
      "rarity": "rare",
      "text": "请备齐金银花，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-lugen",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "lugen": 2
      },
      "bonus": 33,
      "xp": 27,
      "rarity": "rare",
      "text": "请备齐芦根，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-yiyiren",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "yiyiren": 2
      },
      "bonus": 34,
      "xp": 28,
      "rarity": "rare",
      "text": "请备齐薏苡仁，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-zexie",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "zexie": 2
      },
      "bonus": 35,
      "xp": 29,
      "rarity": "rare",
      "text": "请备齐泽泻，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-jiegeng",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "jiegeng": 2
      },
      "bonus": 36,
      "xp": 30,
      "rarity": "rare",
      "text": "请备齐桔梗，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-zhebeimu",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "zhebeimu": 2
      },
      "bonus": 37,
      "xp": 31,
      "rarity": "rare",
      "text": "请备齐浙贝母，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-ziwan",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "ziwan": 2
      },
      "bonus": 38,
      "xp": 32,
      "rarity": "rare",
      "text": "请备齐紫菀，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-baiziren",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "baiziren": 2
      },
      "bonus": 39,
      "xp": 33,
      "rarity": "epic",
      "text": "请备齐柏子仁，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-shouwuteng",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "shouwuteng": 2
      },
      "bonus": 40,
      "xp": 34,
      "rarity": "epic",
      "text": "请备齐首乌藤，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-danshen",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "danshen": 2
      },
      "bonus": 41,
      "xp": 35,
      "rarity": "epic",
      "text": "请备齐丹参，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-chuanxiong",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "chuanxiong": 2
      },
      "bonus": 42,
      "xp": 36,
      "rarity": "epic",
      "text": "请备齐川芎，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-yimucao",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "yimucao": 2
      },
      "bonus": 43,
      "xp": 37,
      "rarity": "epic",
      "text": "请备齐益母草，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-ganjiang",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "ganjiang": 2
      },
      "bonus": 44,
      "xp": 38,
      "rarity": "epic",
      "text": "请备齐干姜，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-rougui",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "rougui": 2
      },
      "bonus": 45,
      "xp": 39,
      "rarity": "epic",
      "text": "请备齐肉桂，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-gaoliangjiang",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "gaoliangjiang": 2
      },
      "bonus": 46,
      "xp": 40,
      "rarity": "epic",
      "text": "请备齐高良姜，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-lianzi",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "lianzi": 2
      },
      "bonus": 47,
      "xp": 40,
      "rarity": "epic",
      "text": "请备齐莲子，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "botany-qianshi",
      "visitor": "apprentice",
      "name": "药徒 · 小禾",
      "needs": {
        "qianshi": 2
      },
      "bonus": 48,
      "xp": 40,
      "rarity": "epic",
      "text": "请备齐芡实，用于认识其药材来源与加工的课堂标本。",
      "note": "游戏备货数量不代表真实药方或服用量。"
    },
    {
      "id": "reading-case_xiangsha",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "case_xiangsha": 1
      },
      "bonus": 80,
      "xp": 55,
      "text": "读案课堂需要香砂六君子汤（读案加减）的游戏样品，请按药坊配方备齐。",
      "note": "对应读案加工规格，游戏产物仅用于学习交付。",
      "rarity": "rare"
    },
    {
      "id": "reading-case_lianli",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "case_lianli": 1
      },
      "bonus": 80,
      "xp": 55,
      "text": "读案课堂需要连理汤（读案加减）的游戏样品，请按药坊配方备齐。",
      "note": "对应读案加工规格，游戏产物仅用于学习交付。",
      "rarity": "rare"
    },
    {
      "id": "reading-case_qiyin",
      "visitor": "master",
      "name": "药师 · 顾师傅",
      "needs": {
        "case_qiyin": 1
      },
      "bonus": 80,
      "xp": 55,
      "text": "读案课堂需要益气滋阴生津方（读案配伍）的游戏样品，请按药坊配方备齐。",
      "note": "对应读案加工规格，游戏产物仅用于学习交付。",
      "rarity": "epic"
    },
    {
      "id": "reading-case_xiaoyao",
      "visitor": "pharmacist",
      "name": "药堂配伍 · 逍遥散",
      "text": "师傅审核过的课堂备货单，需要一份逍遥散，请按清单备齐。",
      "note": "读案学习：疏肝解郁，健脾安神。",
      "needs": {
        "case_xiaoyao": 1
      },
      "bonus": 156,
      "xp": 56,
      "rarity": "rare"
    },
    {
      "id": "reading-case_wendan",
      "visitor": "pharmacist",
      "name": "药堂配伍 · 加味温胆汤",
      "text": "师傅审核过的课堂备货单，需要一份加味温胆汤，请按清单备齐。",
      "note": "读案学习：清热化痰，养阴安神。",
      "needs": {
        "case_wendan": 1
      },
      "bonus": 180,
      "xp": 60,
      "rarity": "rare"
    },
    {
      "id": "reading-case_wenjing",
      "visitor": "pharmacist",
      "name": "药堂配伍 · 温经化瘀方",
      "text": "师傅审核过的课堂备货单，需要一份温经化瘀方，请按清单备齐。",
      "note": "读案学习：活血化瘀，温经散寒。",
      "needs": {
        "case_wenjing": 1
      },
      "bonus": 192,
      "xp": 62,
      "rarity": "rare"
    },
    {
      "id": "reading-case_guipi",
      "visitor": "pharmacist",
      "name": "药堂配伍 · 归脾汤",
      "text": "师傅审核过的课堂备货单，需要一份归脾汤，请按清单备齐。",
      "note": "读案学习：益气养血，补益心脾。",
      "needs": {
        "case_guipi": 1
      },
      "bonus": 204,
      "xp": 64,
      "rarity": "rare"
    },
    {
      "id": "reading-case_buzhong",
      "visitor": "pharmacist",
      "name": "药堂配伍 · 补中益气汤",
      "text": "师傅审核过的课堂备货单，需要一份补中益气汤，请按清单备齐。",
      "note": "读案学习：健脾益气，祛湿养血。",
      "needs": {
        "case_buzhong": 1
      },
      "bonus": 240,
      "xp": 70,
      "rarity": "epic"
    },
    {
      "id": "source-stock-prepared_huashi",
      "visitor": "pharmacist",
      "name": "药师备货 · 滑石",
      "text": "药师需要一份滑石，在商城其他药材中购买对应规格后交付。",
      "note": "备货课：认识非种植来源与药用规格。",
      "needs": {
        "prepared_huashi": 1
      },
      "bonus": 24,
      "xp": 18,
      "rarity": "common"
    },
    {
      "id": "source-stock-prepared_quanxie",
      "visitor": "pharmacist",
      "name": "药师备货 · 全蝎",
      "text": "药师需要一份全蝎，在商城其他药材中购买对应规格后交付。",
      "note": "备货课：认识非种植来源与药用规格。",
      "needs": {
        "prepared_quanxie": 1
      },
      "bonus": 34,
      "xp": 23,
      "rarity": "rare"
    },
    {
      "id": "source-stock-prepared_haima",
      "visitor": "pharmacist",
      "name": "药师备货 · 海马",
      "text": "药师需要一份海马，在商城其他药材中购买对应规格后交付。",
      "note": "备货课：认识非种植来源与药用规格。",
      "needs": {
        "prepared_haima": 1
      },
      "bonus": 42,
      "xp": 27,
      "rarity": "rare"
    },
    {
      "id": "source-stock-prepared_lubian",
      "visitor": "pharmacist",
      "name": "药师备货 · 鹿鞭",
      "text": "药师需要一份鹿鞭，在商城其他药材中购买对应规格后交付。",
      "note": "备货课：认识非种植来源与药用规格。",
      "needs": {
        "prepared_lubian": 1
      },
      "bonus": 50,
      "xp": 31,
      "rarity": "epic"
    }
  ],
  "catalogVersion": 3,
  "energyCost": 20
}
