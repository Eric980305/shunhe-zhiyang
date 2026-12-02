<div align="center">

# 顺和知养 · Shunhe Zhiyang

**学一点本草，养好每一天。种一畦药草，经营自己的小医馆。**

中医养生学习 · 知养小馆 · 本草药园 · 药堂经营

**中文** · [English](README.en.md) · [使用指南](docs/usage.md) · [本地运行](#本地运行与构建)

</div>

顺和知养把课程学习、答题识草、分类读案和本草经营放在同一个 App / 微信小程序中：在小馆认识一味药草，把它带进自己的药园，再将收成加工成药材和配方药物，交给走进药堂的来客。

<table>
  <tr><th>知养小馆 · 认识本草</th><th>本草药园 · 种植与采收</th><th>药堂馆内 · 候诊与交付</th></tr>
  <tr>
    <td><a href="docs/media/xiaoguan.jpg"><img src="docs/media/xiaoguan.jpg" width="260" alt="知养小馆：十二类药柜、师傅案台和寻百草入口"></a></td>
    <td><a href="docs/media/herb-garden.jpg"><img src="docs/media/herb-garden.jpg" width="260" alt="本草药园：药田、成熟药草、本草药坊和药堂建筑"></a></td>
    <td><a href="docs/media/medicine-hall.jpg"><img src="docs/media/medicine-hall.jpg" width="260" alt="药堂馆内：候诊来客、需求表情和坐诊中医"></a></td>
  </tr>
  <tr><td>点药柜，读介绍；去山野，答题收集。</td><td>买苗、种植、采收，布置自己的药园。</td><td>点人物看药单，备齐后请到案台交付。</td></tr>
</table>

> 画面来自 **3.0.45 / build265** 的 H5 手机尺寸预览，使用独立演示数据，直接渲染现有页面与美术。不是 App 或微信真机截图；平台导航栏会有所不同。点击图片可查看原图。[截图与动图说明](docs/screenshots.md)

## 药堂是怎样经营起来的？

来客走进馆内候诊。点击人物，查看剧情来意、需要的药材与交付报酬；库存和体力备齐后，来客走向案台，中医递交药包，来客道谢后离开，新的来客补入。

<p align="center"><a href="docs/media/hall-delivery.gif"><img src="docs/media/hall-delivery.gif" width="300" alt="实际交付动图：查看沈娘的药单，走向案台，中医递药，来客离开并获得奖励"></a></p>

**上图是实际操作录制的动图。** 访客包括剧情病人、药师、药徒等，药单各有需求。表情显示求药心情；绿色外圈表示当前可交付，金色外圈提示查看缺药、体力或解锁条件。成功交付每单消耗 **20 体力**，按药单获得铜钱、元宝和历练。

<table>
  <tr><th>点开人物，看清需求</th><th>去药坊备齐药材</th><th>交付完成，领取报酬</th></tr>
  <tr>
    <td><img src="docs/media/hall-order.jpg" width="260" alt="访客药单：来意、物品数量、库存和报酬"></td>
    <td><img src="docs/media/workshop-production.jpg" width="260" alt="药坊产物选择：所需原料、制作时间、数量与加工费"></td>
    <td><img src="docs/media/hall-reward.jpg" width="260" alt="完成订单后获得铜钱、元宝与历练"></td>
  </tr>
</table>

## 从认识一味药草开始

在「寻百草」选择学习主题，点一味药草答题。答对后点亮收藏，再回到药柜或「百草鉴」查看介绍；已收集的本草可以继续复习。小馆当前收录 **42 味本草、12 类药柜**，并有医案簿和四季食补入口。

<table>
  <tr><th>选择一组</th><th>答题识草</th><th>分类收藏</th></tr>
  <tr>
    <td><img src="docs/media/gather.jpg" width="260" alt="寻百草：按脾胃、养血、解表等主题选择一组"></td>
    <td><img src="docs/media/herb-quiz.jpg" width="260" alt="通过具体线索与选项认识药草"></td>
    <td><img src="docs/media/herb-atlas.jpg" width="260" alt="百草鉴：按分类查看已收集与待点亮的本草"></td>
  </tr>
</table>

## 种植、加工和药单连在一起

```mermaid
flowchart TD
  S["商城 · 药苗"] --> G["药田 · 成熟药草"]
  G --> P["药材加工区 · 饮片"]
  P -->|炮制与再加工| P
  P --> M["药物加工区 · 配方药物"]
  O["商城 · 其他药材"] --> M
  P --> D["药堂 · 按单交付"]
  O --> D
  M --> D
```

成熟药草由种植获得，饮片在药坊加工；动物、矿物等不能由种植获得的「其他药材」在商城采办。部分药材还可以继续炮制，再与配方所需的其他材料制作药物。

<table>
  <tr><th>背包的五类物品</th><th>药坊的两个加工区</th></tr>
  <tr><td>药苗 · 成熟药草 · 药材饮片 · 其他药材 · 配方药物</td><td>左侧加工药材，右侧制作药物；升级后逐步增加工位，上限各 4 个。</td></tr>
</table>

<p align="center"><img src="docs/media/herb-workshop.jpg" width="290" alt="本草药坊：左右两类加工区用虚线相隔，底部为生产与升级"></p>

## App / 小程序里还有什么？

| 入口 | 可以做什么 |
| --- | --- |
| 问诊 | 选择专家、描述问题、添加图片；在同意保存后查看自己的咨询记录。需要配置后台与 AI 服务。 |
| 学习 | 按主题找课程，查看学习路径、选集和本机观看记录。视频媒体单独部署。 |
| 小馆 | 分类认药、答题收集、温故复习；进入百草鉴、医案簿与四季食补。 |
| 我的 | 管理个人资料、查看学习记录，并从「进入我的本草药园」开始经营。 |
| 药园 | 种植采收、药坊加工、商城与背包、徽章、药友拜访和桃花潭。 |

<table>
  <tr><th>课程与学习路径</th><th>医案簿 · 分类读案</th><th>从「我的」进入药园</th></tr>
  <tr>
    <td><img src="docs/media/learning-path.jpg" width="260" alt="课程目录与入门、养护、经典、专题四个学习阶段"></td>
    <td><img src="docs/media/casebook.jpg" width="260" alt="医案簿：按体质、病类和关键词翻阅医案"></td>
    <td><img src="docs/media/profile.jpg" width="260" alt="我的页面：个人资料、学习记录和本草药园入口"></td>
  </tr>
</table>

课程截图展示的是**离线目录预览**，没有连接视频服务。视频文件、账号数据、模型凭据和安装签名不包含在仓库中。医案与游戏药单用于知识学习，游戏份数不是实际用药剂量。

## 第一次怎么玩？

1. 打开「小馆 → 寻百草」，选主题、点药草、答题收集；到「百草鉴」回看。
2. 登录后，从「我的 → 进入我的本草药园」进入药园，也可使用小馆中的药园入口。
3. 在药苗摊买苗，点空地种植，成熟后采收；背包中会出现成熟药草。
4. 点「本草药坊 → 生产」，在对应加工区选产物与数量，完成后领取。
5. 点药园里的「药堂 → 入馆」，点来客查看药单，备齐后请到案台交付。

[查看带图的完整使用指南 →](docs/usage.md)

## 本地运行与构建

这是移动端、小程序、后端和必要服务的统一源码仓库。当前产品基线为 **3.0.45 / build265**。

| 平台 | 使用方式 |
| --- | --- |
| H5 | 用独立本地预览启动页面，适合开发和查看界面。 |
| 微信小程序 | 构建后将 `.build/mobile/3.0.45/mp-weixin` 导入微信开发者工具，配置对应 AppID 与服务域名。 |
| Android | 保留 uni-app 客户端与原生工程；接入匹配的离线 SDK 和自己的签名后打包。 |
| iOS | 保留客户端与原生工程；资源构建之外，还需要匹配的 SDK、Xcode 和自己的签名完成真机安装。 |

需要 Python 3.12+、Node.js 22+、uv 和匹配版本的 uni-app 编译器。编译器、离线 SDK 及环境变量见 [构建文档](docs/build.md)。

```sh
git clone https://github.com/Eric980305/shunhe-zhiyang.git
cd shunhe-zhiyang

# 首个终端：启动独立后端
uv sync --project backend --extra dev
uv run --project backend python tools/run-backend.py
```

```sh
# 第二个终端：启动 H5 预览
python3 tools/dev-client.py

# 需要构建发布资源时
python3 tools/build.py all
```

H5 默认访问 `http://127.0.0.1:15173`，独立后端使用 `127.0.0.1:18185`。AI、视频与原生签名按需另外配置。启动这些开发入口不会安装或重启原有系统服务。

| 目录 | 内容 |
| --- | --- |
| [`mobile/`](mobile/) | App / 微信小程序页面、组件、美术、字体、音效与原生工程 |
| [`backend/`](backend/) | FastAPI、管理后台与药园业务后端 |
| [`packages/`](packages/) | 后端使用的本地 Agent / RAG 框架 |
| [`services/`](services/) | 视频目录与播放服务、Android 更新分发服务 |
| [`tools/`](tools/) | 构建、隔离启动与已有回归检查 |
| [`docs/`](docs/) | 使用、构建、运行数据、部署与迁移说明 |

构建输出放 `.build/`，依赖与开发报告放 `.local/`，运行数据放 `var/`，均不提交 Git。

[详细构建与验证](docs/build.md) · [开发说明](docs/development.md) · [数据与部署](docs/data-and-deployment.md) · [目录迁移说明](docs/migration.md)
