# 页面截图与动态演示

[项目首页](../README.md) · [使用指南](usage.md)

这些图片用于介绍当前产品页面和操作，不是重新绘制的效果图。

| 项目 | 来源 |
| --- | --- |
| 产品版本 | 3.0.45 / build265 |
| 对应源码基线 | `30065e10350cc299047be96c18f71a5f78b721a0` |
| 采集日期 | 2026-12-02 |
| 渲染方式 | 现有 3.0.45 H5 页面，390 × 844 手机尺寸预览 |
| 数据 | 独立演示账号「知养体验」与临时游戏数据库，不使用实际用户存档 |
| 药园规则 | 使用仓库内现有 GameStore，按真实页面操作处理交付 |
| 动态演示 | 页面截图序列编码为 GIF；包含查看药单、走向案台、交付、离馆和奖励 |
| 课程画面 | 仓库自带离线课程目录；采集时未连接视频服务 |
| 外部能力 | 没有调用真实 AI 服务，没有对生产账号进行操作 |

预览只为独立本地演示配置了 API 地址与样例数据，产品源码、美术与 UI 没有为截图做修改。H5 预览不能代替 App 或微信小程序真机验收，平台顶部导航、授权与播放能力以对应构建为准。

| 文件 | 展示内容 |
| --- | --- |
| `media/xiaoguan.jpg` | 十二类药柜与小馆入口 |
| `media/gather.jpg` | 寻百草的主题分组 |
| `media/gather-herbs.jpg` | 组内已收集、待收集条目 |
| `media/herb-quiz.jpg` | 答题识草 |
| `media/herb-collected.jpg` | 答对、收集与解释 |
| `media/herb-atlas.jpg` | 分类收藏 |
| `media/herb-garden.jpg` | 田地、成熟药草与建筑 |
| `media/herb-workshop.jpg` | 药材与药物加工分区 |
| `media/workshop-production.jpg` | 产物、原料与数量选择 |
| `media/medicine-hall.jpg` | 馆内候诊场景 |
| `media/hall-order.jpg` | 人物来意、库存需求与报酬 |
| `media/hall-reward.jpg` | 交付奖励 |
| `media/hall-delivery.gif` | 约 15 秒的实际交付录制 |
| `media/profile.jpg` | 个人中心与药园入口 |
| `media/learning.jpg` | 离线课程目录 |
| `media/learning-path.jpg` | 四阶段学习路径 |
| `media/casebook.jpg` | 体质与医案入口 |

截图作为必要的项目说明素材提交在 `docs/media/`；临时数据库、录制帧、截图工具依赖与打包产物不提交。
