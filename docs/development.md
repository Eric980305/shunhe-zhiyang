# Developer notes

Run the following commands from the repository root. For product screenshots and usage, see [the project homepage](../README.md).

# Shunhe Zhiyang

A clean monorepo for the Android/iOS/WeChat client, wellness API, administration
console, shared agent framework and supporting media services.

Imported from the current3.0.45/build265 working sources on2026-12-02. This is a
source reorganization, not a feature release. The old projects, installed apps,
service registrations, databases and retained recovery tags remain untouched.

| Directory | Owner |
| --- | --- |
| mobile/ | uni-app Vue3 client, required artwork/fonts/sound and native project source |
| backend/ | FastAPI API, administration console and canonical garden backend |
| packages/hello_agents_framework/ | Local agent/RAG framework used by the backend |
| services/video-library/ | Video indexing, posters and seekable media service |
| services/android-updates/ | Verified Android update manifest/distribution service |
| tools/ | Build, isolated local run and existing game regression tools |
| docs/ | Build/dependency, migration, data and deployment documentation |

Build outputs go under.build/, installed developer dependencies and reports under
.local/, runtime databases/cache under var/. These are ignored by Git. No old
artifacts/, historical ops/ patch trees, downloaded SDKs, virtual environments,
signing keys, credentials, live user records or video libraries are imported.

## Start

Python3.12+,Node22+,uv and the pinned uni-app compiler are development prerequisites.

```sh
uv sync --project backend --extra dev
uv run --project backend python tools/run-backend.py
python3 tools/build.py all
```

The API launcher uses127.0.0.1:18185 and var/backend by default, preserving the
old service on18085. It does not install/restart services or attach old data.
Model/Qdrant/WeChat configuration is supplied by your own backend/.env; use the
empty example as a guide. A health check is not a live-model acceptance test.

See [build.md](build.md) for compiler/native setup, [migration.md](migration.md) for exact scope,
and [data-and-deployment.md](data-and-deployment.md) before configuring an actual deployment.

## Isolated H5 development

Run python3 tools/dev-client.py for http://127.0.0.1:15173. Its development-only
HTML configuration points to the new API18185/video18186services and separate
browser-origin storage. Production builds and all client business source remain
unchanged. Start the new API/video services explicitly in separate terminals;
the development launcher does not restart or reconfigure any old service.
