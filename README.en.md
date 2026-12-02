<div align="center">

# Shunhe Zhiyang · 顺和知养

**Learn about herbs. Grow a garden. Welcome visitors to a little medicine hall.**

[中文](README.md) · **English** · [Illustrated guide](docs/usage.md) · [Build guide](docs/build.md)

</div>

A shared Android, WeChat Mini Program, iOS and H5 codebase for wellness learning, herb discovery and garden management. Read through the cabinet collections, answer herb questions, grow and process materials, then fulfill visitors’ orders inside an animated medicine hall.

| Herb cabinet | Your herb garden | Inside the medicine hall |
| --- | --- | --- |
| <img src="docs/media/xiaoguan.jpg" width="260" alt="The cabinet and learning hall"> | <img src="docs/media/herb-garden.jpg" width="260" alt="Cultivated herbs, the workshop and the hall"> | <img src="docs/media/medicine-hall.jpg" width="260" alt="Waiting visitors and the seated physician"> |

These are **3.0.45 / build265 H5 mobile-size previews**, using separate demonstration data and the actual existing UI and artwork. They show the Chinese interface, not native-device or WeChat screenshots. [Capture details](docs/screenshots.md).

## Watch a delivery

Tap a visitor, inspect the requested materials and rewards, and invite them to the desk once the inventory and energy requirements are met. The physician hands over the package; the visitor leaves and another guest arrives.

<p align="center"><img src="docs/media/hall-delivery.gif" width="300" alt="Recorded delivery: order details, walking to the desk, handoff, departure and rewards"></p>

A successful order costs **20 energy** and pays the displayed coins, ingots and XP. Faces express demand; a green ring means the order is ready, while a gold ring asks you to check materials, energy or unlocks. Waiting visitors, the physician and the handoff are animated.

## Discover, grow and prepare

| Choose a learning group | Identify an herb | Revisit your collection |
| --- | --- | --- |
| <img src="docs/media/gather.jpg" width="260" alt="Learning groups"> | <img src="docs/media/herb-quiz.jpg" width="260" alt="Herb identification question"> | <img src="docs/media/herb-atlas.jpg" width="260" alt="Filtered herb collection"> |

The learning hall contains **42 herbs across 12 cabinet categories**. Correct answers light up collections; collected entries can be read and reviewed. The casebook and seasonal food pages provide further reading.

In the garden, seedlings grow into mature herbs. The workshop processes them into prepared materials; some materials can be processed again. Noncultivated animal/mineral materials come from the shop. Formulas consume their required materials in the medicine-processing zone.

The bag has five categories: **seedlings, mature herbs, prepared materials, other materials and formula medicines**. The workshop separates material processing on the left from medicine processing on the right, with up to four stations in each zone.

| Workshop | Visitor order | Delivery reward |
| --- | --- | --- |
| <img src="docs/media/herb-workshop.jpg" width="260" alt="Separate workshop zones"> | <img src="docs/media/hall-order.jpg" width="260" alt="A visitor’s requirements"> | <img src="docs/media/hall-reward.jpg" width="260" alt="Coins, ingots and XP"> |

## Where to start

1. Open **小馆 → 寻百草** to choose a group and identify an herb; review it under **百草鉴**.
2. Sign in, then open **我的 → 进入我的本草药园**.
3. Buy seedlings, plant an unlocked empty plot, and harvest mature crops.
4. Open **本草药坊 → 生产**, choose a station and product, then collect the finished materials.
5. Open **药堂 → 入馆**, tap a visitor and prepare their order before delivering it at the desk.

[Full illustrated guide →](docs/usage.md)

The app also includes expert consultation UI, course browsing and local viewing progress, profile management, case reading, achievements and social garden features. AI consultations require a configured backend/provider; video playback requires a separately deployed media library. The course screenshots show the offline catalog. Case records and game quantities are educational content, not individual prescriptions.

## Run and build

Prerequisites: Python 3.12+, Node.js 22+, uv and the matching uni-app compiler. Native builds additionally require matching external SDKs and your own signing configuration. See [docs/build.md](docs/build.md).

```sh
git clone https://github.com/Eric980305/shunhe-zhiyang.git
cd shunhe-zhiyang
uv sync --project backend --extra dev
uv run --project backend python tools/run-backend.py
```

In another terminal:

```sh
python3 tools/dev-client.py
# Build H5, WeChat and App resources when needed:
python3 tools/build.py all
```

The H5 preview uses `http://127.0.0.1:15173`; the separate API defaults to `127.0.0.1:18185`. Import `.build/mobile/3.0.45/mp-weixin` into WeChat Developer Tools after building. Android and iOS native signing and physical-device installation remain separate steps.

| Directory | Contents |
| --- | --- |
| [`mobile/`](mobile/) | Shared pages, components, required assets and native project source |
| [`backend/`](backend/) | FastAPI, administration console and the canonical garden backend |
| [`packages/`](packages/) | Local Agent / RAG framework |
| [`services/`](services/) | Video and Android update services |
| [`tools/`](tools/) | Build, isolated development and regression tools |
| [`docs/`](docs/) | Usage, build, deployment, migration and screenshot provenance |

Builds go under `.build/`, local dependencies/reports under `.local/`, and runtime state under `var/`. Credentials, signing material, video files and user databases are not committed.

[Development notes](docs/development.md) · [Data and deployment](docs/data-and-deployment.md) · [Migration scope](docs/migration.md)
