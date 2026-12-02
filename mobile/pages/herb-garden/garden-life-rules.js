// Mirrored authoritative garden-life rules.
export const LIFE_RULES = {
  "revision": 4,
  "grid": {
    "size": 48,
    "originX": 0.5,
    "originY": 0.34,
    "scaleX": 40,
    "scaleY": 120,
    "maxPlaced": 48,
    "min": -16
  },
  "gift": {
    "perGardenPerDay": 1,
    "timezone": "Asia/Shanghai",
    "cost": 0,
    "selfGift": false
  },
  "items": [
    {
      "id": "grass",
      "name": "草地",
      "category": "plants",
      "sprite": 0,
      "width": 1,
      "depth": 1,
      "price": 30,
      "limit": 12,
      "scale": 1.8
    },
    {
      "id": "yellow_flowers",
      "name": "金盏花圃",
      "category": "plants",
      "sprite": 1,
      "width": 2,
      "depth": 1,
      "price": 60,
      "limit": 8,
      "scale": 2.5
    },
    {
      "id": "bonsai",
      "name": "花草盆栽",
      "category": "plants",
      "sprite": 2,
      "width": 1,
      "depth": 1,
      "price": 90,
      "limit": 6,
      "scale": 1.9
    },
    {
      "id": "white_flowers",
      "name": "素白花圃",
      "category": "plants",
      "sprite": 3,
      "width": 2,
      "depth": 1,
      "price": 80,
      "limit": 8,
      "scale": 2.5
    },
    {
      "id": "bamboo_fence",
      "name": "竹篱笆",
      "category": "decorations",
      "sprite": 4,
      "width": 3,
      "depth": 1,
      "price": 100,
      "limit": 8,
      "scale": 3.4
    },
    {
      "id": "drying_rack",
      "name": "晾药架",
      "category": "production",
      "sprite": 5,
      "width": 3,
      "depth": 2,
      "price": 180,
      "limit": 3,
      "scale": 3.6
    },
    {
      "id": "lantern_rack",
      "name": "灯笼架",
      "category": "decorations",
      "sprite": 6,
      "width": 3,
      "depth": 1,
      "price": 240,
      "limit": 3,
      "scale": 3.6
    },
    {
      "id": "gourd_rock",
      "name": "葫芦假山",
      "category": "decorations",
      "sprite": 7,
      "width": 4,
      "depth": 3,
      "price": null,
      "reward": 15,
      "limit": 1,
      "scale": 5.2
    },
    {
      "id": "peach_tree",
      "name": "桃花树",
      "category": "plants",
      "sprite": 8,
      "width": 2,
      "depth": 2,
      "price": null,
      "reward": 20,
      "limit": 2,
      "scale": 4.3
    },
    {
      "id": "peach_pond",
      "name": "桃花潭",
      "category": "decorations",
      "sprite": 9,
      "width": 5,
      "depth": 4,
      "price": null,
      "limit": 1,
      "scale": 6
    },
    {
      "id": "tea_seat",
      "name": "桃源茶席",
      "category": "decorations",
      "sprite": 10,
      "width": 4,
      "depth": 3,
      "price": null,
      "reward": 30,
      "limit": 1,
      "scale": 5.2
    },
    {
      "id": "herb_bench",
      "name": "研药台",
      "category": "production",
      "sprite": 11,
      "width": 3,
      "depth": 2,
      "price": 220,
      "limit": 3,
      "scale": 3.6
    }
  ],
  "starter": {
    "bag": {
      "grass": 4,
      "yellow_flowers": 2,
      "bonsai": 1,
      "white_flowers": 1,
      "bamboo_fence": 2
    },
    "placed": [
      {
        "id": "decor-1",
        "item": "peach_pond",
        "x": 3,
        "y": -2,
        "rotation": 0
      }
    ]
  },
  "rewards": [
    {
      "flowers": 3,
      "name": "初见花信",
      "coins": 80,
      "tools": {
        "compost": 2,
        "work_token": 1
      },
      "decorations": {
        "yellow_flowers": 1
      }
    },
    {
      "flowers": 5,
      "name": "花香满径",
      "coins": 160,
      "tools": {
        "compost": 4,
        "work_token": 2
      },
      "decorations": {
        "white_flowers": 2
      }
    },
    {
      "flowers": 10,
      "name": "灯暖药园",
      "coins": 320,
      "tools": {
        "compost": 6,
        "work_token": 4
      },
      "decorations": {
        "lantern_rack": 1
      }
    },
    {
      "flowers": 15,
      "name": "山间雅趣",
      "coins": 600,
      "tools": {
        "compost": 10,
        "work_token": 6
      },
      "decorations": {
        "gourd_rock": 1
      }
    },
    {
      "flowers": 20,
      "name": "桃李相知",
      "coins": 1000,
      "tools": {
        "compost": 15,
        "work_token": 10
      },
      "decorations": {
        "peach_tree": 1
      }
    },
    {
      "flowers": 30,
      "name": "桃源雅集",
      "coins": 1800,
      "tools": {
        "compost": 25,
        "work_token": 16
      },
      "decorations": {
        "tea_seat": 1
      }
    }
  ],
  "currency": {
    "id": "ingots",
    "exchangeCoins": 20,
    "decorationCurrency": "ingots",
    "orderRewards": [
      {
        "minimumXP": 0,
        "ingots": 1
      },
      {
        "minimumXP": 30,
        "ingots": 2
      },
      {
        "minimumXP": 45,
        "ingots": 3
      }
    ],
    "exchangeDirections": [
      "ingots",
      "coins"
    ]
  },
  "terrain": {
    "width": 1024,
    "height": 1536,
    "buildable": [
      [
        [
          175,
          615
        ],
        [
          290,
          570
        ],
        [
          432,
          552
        ],
        [
          565,
          515
        ],
        [
          585,
          475
        ],
        [
          675,
          464
        ],
        [
          730,
          490
        ],
        [
          762,
          530
        ],
        [
          783,
          578
        ],
        [
          809,
          624
        ],
        [
          852,
          681
        ],
        [
          838,
          747
        ],
        [
          815,
          792
        ],
        [
          792,
          827
        ],
        [
          772,
          885
        ],
        [
          747,
          928
        ],
        [
          716,
          1010
        ],
        [
          620,
          1030
        ],
        [
          557,
          1050
        ],
        [
          510,
          1102
        ],
        [
          476,
          1182
        ],
        [
          480,
          1210
        ],
        [
          522,
          1220
        ],
        [
          555,
          1263
        ],
        [
          599,
          1285
        ],
        [
          605,
          1308
        ],
        [
          582,
          1326
        ],
        [
          548,
          1350
        ],
        [
          490,
          1353
        ],
        [
          445,
          1328
        ],
        [
          411,
          1321
        ],
        [
          370,
          1278
        ],
        [
          315,
          1237
        ],
        [
          240,
          1160
        ],
        [
          200,
          1030
        ],
        [
          145,
          920
        ],
        [
          148,
          837
        ],
        [
          129,
          786
        ],
        [
          133,
          700
        ]
      ]
    ],
    "obstacles": [
      {
        "id": "pharmacy-and-flowers",
        "polygon": [
          [
            130,
            420
          ],
          [
            177,
            290
          ],
          [
            410,
            280
          ],
          [
            472,
            358
          ],
          [
            555,
            390
          ],
          [
            585,
            505
          ],
          [
            552,
            558
          ],
          [
            429,
            573
          ],
          [
            330,
            587
          ],
          [
            265,
            586
          ],
          [
            170,
            626
          ],
          [
            130,
            550
          ]
        ]
      },
      {
        "id": "clinic-and-pot",
        "polygon": [
          [
            65,
            965
          ],
          [
            188,
            905
          ],
          [
            294,
            901
          ],
          [
            397,
            957
          ],
          [
            413,
            1062
          ],
          [
            418,
            1126
          ],
          [
            440,
            1149
          ],
          [
            413,
            1220
          ],
          [
            355,
            1270
          ],
          [
            279,
            1262
          ],
          [
            178,
            1202
          ],
          [
            81,
            1180
          ]
        ]
      },
      {
        "id": "fixed-tea-table",
        "polygon": [
          [
            644,
            928
          ],
          [
            743,
            925
          ],
          [
            801,
            961
          ],
          [
            790,
            1012
          ],
          [
            711,
            1029
          ],
          [
            650,
            1007
          ]
        ]
      },
      {
        "id": "fence-and-river-rocks",
        "polygon": [
          [
            522,
            1060
          ],
          [
            600,
            1039
          ],
          [
            741,
            1018
          ],
          [
            811,
            1013
          ],
          [
            815,
            1070
          ],
          [
            655,
            1100
          ],
          [
            537,
            1134
          ]
        ]
      },
      {
        "id": "clinic-south-rocks-and-plants",
        "polygon": [
          [
            332,
            1243
          ],
          [
            389,
            1236
          ],
          [
            413,
            1260
          ],
          [
            405,
            1293
          ],
          [
            374,
            1300
          ],
          [
            342,
            1274
          ]
        ]
      },
      {
        "id": "west-field-flower-border",
        "polygon": [
          [
            125,
            740
          ],
          [
            183,
            752
          ],
          [
            220,
            805
          ],
          [
            223,
            850
          ],
          [
            240,
            895
          ],
          [
            216,
            925
          ],
          [
            164,
            916
          ],
          [
            132,
            850
          ]
        ]
      },
      {
        "id": "clinic-pot-fence-gap",
        "polygon": [
          [
            416,
            1050
          ],
          [
            485,
            1050
          ],
          [
            523,
            1080
          ],
          [
            515,
            1160
          ],
          [
            472,
            1202
          ],
          [
            427,
            1195
          ],
          [
            417,
            1125
          ]
        ]
      },
      {
        "id": "east-field-tip-margin",
        "polygon": [
          [
            600,
            736
          ],
          [
            634,
            720
          ],
          [
            663,
            746
          ],
          [
            674,
            783
          ],
          [
            651,
            823
          ],
          [
            623,
            814
          ],
          [
            610,
            786
          ]
        ]
      },
      {
        "id": "bridge-side-lawn-plants",
        "polygon": [
          [
            531,
            1325
          ],
          [
            556,
            1320
          ],
          [
            591,
            1334
          ],
          [
            600,
            1360
          ],
          [
            539,
            1374
          ],
          [
            511,
            1360
          ],
          [
            516,
            1341
          ]
        ]
      }
    ],
    "fields": [
      [
        [
          172.06,
          841.14
        ],
        [
          234.96,
          809.69
        ],
        [
          360.76,
          746.79
        ],
        [
          423.67,
          715.34
        ],
        [
          429.67,
          715.34
        ],
        [
          492.57,
          746.79
        ],
        [
          555.47,
          778.24
        ],
        [
          618.38,
          809.69
        ],
        [
          618.38,
          815.69
        ],
        [
          555.47,
          847.14
        ],
        [
          366.76,
          941.5
        ],
        [
          360.76,
          941.5
        ],
        [
          172.06,
          847.14
        ]
      ],
      [
        [
          170.28,
          754.24
        ],
        [
          357.07,
          660.84
        ],
        [
          419.34,
          629.71
        ],
        [
          425.34,
          629.71
        ],
        [
          487.6,
          660.84
        ],
        [
          612.13,
          723.11
        ],
        [
          612.13,
          729.11
        ],
        [
          425.34,
          822.5
        ],
        [
          363.07,
          853.63
        ],
        [
          357.07,
          853.63
        ],
        [
          294.81,
          822.5
        ],
        [
          170.28,
          760.24
        ]
      ],
      [
        [
          170.04,
          754.22
        ],
        [
          356.58,
          660.95
        ],
        [
          418.76,
          629.86
        ],
        [
          424.76,
          629.86
        ],
        [
          486.94,
          660.95
        ],
        [
          549.12,
          692.04
        ],
        [
          611.3,
          723.13
        ],
        [
          611.3,
          729.13
        ],
        [
          424.76,
          822.4
        ],
        [
          362.58,
          853.48
        ],
        [
          356.58,
          853.48
        ],
        [
          294.4,
          822.4
        ],
        [
          170.04,
          760.22
        ]
      ],
      [
        [
          174.29,
          757.29
        ],
        [
          236.4,
          726.23
        ],
        [
          422.75,
          633.06
        ],
        [
          428.75,
          633.06
        ],
        [
          552.98,
          695.18
        ],
        [
          615.09,
          726.23
        ],
        [
          615.09,
          732.23
        ],
        [
          428.75,
          825.41
        ],
        [
          366.63,
          856.46
        ],
        [
          360.63,
          856.46
        ],
        [
          298.52,
          825.41
        ],
        [
          174.29,
          763.29
        ]
      ]
    ]
  }
}
