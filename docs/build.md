# Reproducible build and checks

## Backend

Run from the repository root:

```sh
uv sync --project backend --extra dev
PYTHONPATH=backend/src:packages uv run --project backend pytest backend/tests backend/admin-console/tests
uv run --project backend python tools/run-backend.py
```

The hatch wheel force-includes packages/hello_agents_framework and admin web
assets. No sibling checkout is required. Dependencies are pinned by backend/uv.lock.
A clean developer environment should not inject a SOCKS proxy into unit tests;
no test in the default suite calls a real model provider without --live-ai.

## Client

The Web/WeChat compiler is the installed HBuilderX uniapp-cli-vite plugin.
Override LEARNING_COMPILER_DIR and LEARNING_NODE for another installation.
App resources use mobile/tools/app-compiler/package-lock.json with the exact
DCloud3.0.0-5020420260812001/Vue3.4.21/Vite5.2.8 toolchain:

```sh
npm ci --prefix mobile/tools/app-compiler
python3 tools/build.py all
```

Alternatively set WELLNESS_APP_COMPILER_DIR to an existing installation of that
same pinned compiler; dependencies are not copied into source control.
Outputs are.build/mobile/3.0.45/{h5,mp-weixin,www}. Ignored standard uni-app
preview aliases under mobile/unpackage point to the same files without copies.
Required media/size checks, exact icon subsets and the final ES2018 WeChat
syntax lowering remain part of the build. Public image URLs/hashes are unchanged.

```sh
WELLNESS_MP_BUILD_QA=1 node --test --test-concurrency=1 --test-timeout=15000 mobile/tests/*.test.mjs tools/garden/tests/*.test.mjs
PYTHONPATH=backend/src:packages uv run --project backend pytest tools/garden/tests services/video-library/test_video_library.py services/android-updates/test_scan_releases.py
python3 tools/verify-rules.py
```

## Native

The source includes customized native project configuration; large SDK binaries
remain external dependencies. Use DCloud offline SDK5.24.82669_20260813, Android
build tools35.0.0/JDK21, and the matching installed Xcode/CocoaPods on macOS.

- DCLOUD_ANDROID_LIBS_DIR: the SDK sample's app/libs directory, containing the
  eight explicitly selected AARs in mobile/native/android/app/build.gradle.
- DCLOUD_IOS_SDK_DIR: the iOS SDK directory containing Libs,Bundles and Headers.
- Set DCLOUD_APP_KEY in your environment. Release signing uses only environment
  variables YIHE_ANDROID_KEYSTORE and YIHE_ANDROID_SIGNING_PASSWORD; no production
  keychain read or private signing path is embedded in this checkout.

```sh
python3 tools/build-native.py android --stage-only
python3 tools/build-native.py ios --stage-only
```

Native staging happens in.build/native and never edits installed SDKs. Android
assembleDebug can then run via tools/build-native.py android. For iOS run pod
install in its staged HBuilder-Hello directory and select your own signing team
in Xcode. Signed APK/iOS, physical-phone behavior and production publishing are
separate checks; successful JS compilation alone does not establish them.

## Isolated H5 development

Run python3 tools/dev-client.py for http://127.0.0.1:15173. Its development-only
HTML configuration points to the new API18185/video18186services and separate
browser-origin storage. Production builds and all client business source remain
unchanged. Start the new API/video services explicitly in separate terminals;
the development launcher does not restart or reconfigure any old service.
