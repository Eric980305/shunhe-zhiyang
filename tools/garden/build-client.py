"""Compile versioned game candidates without changing shared release/native sources."""

import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from wechat_package import audit, sync_preview, CLINIC_MEDIA
from wechat_icon_font import stage_icon_font
from wechat_static_copy import stage_chinese_copy

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "mobile"
RELEASE = json.loads((Path(__file__).parent / "release.json").read_text())
VERSION, CODE = RELEASE["version"], RELEASE["code"]
OUTPUT = ROOT / ".build/mobile" / VERSION
STAGE = OUTPUT / "client"


def configure_wechat(out):
    # HD game images are downloaded/cached on WeChat, never bundled or force-included.
    path = out / "project.config.json"
    config = json.loads(path.read_text())
    included = config.setdefault("packOptions", {}).setdefault("include", [])
    included[:] = [
        rule
        for rule in included
        if not rule.get("value", "").startswith(
            ("pages/herb-garden/static/", "static/herb-garden/")
        )
    ]
    # Clinic rasters use the existing immutable-download/predecode cache on
    # WeChat. Full, byte-identical local files remain in App/H5 exports.
    if any((out / value).exists() for value in CLINIC_MEDIA):
        raise ValueError('Clinic art must be omitted during WeChat staging')
    # The phone preview analyzer can retain a stale dependency graph for newly
    # added game modules while the simulator still resolves local files. Keep
    # these required helpers in the game subpackage explicitly, never rasters.
    for name in ("guide-layout.js", "runtime-compat.js", "entry-network.js", "garden-i18n.js", "reward-receipt.js", "garden-sound-pcm.js", "garden-sound-player.js", "garden-sound-ui.js", "garden-sound-platform.js", "editions/zh-CN.js", "editions/en-US.js", "editions/formats.js", "growth.js", "growth-ui.js", "growth-rules.js", "growth-copy.js", "herb-catalog.js", "arrival-receipts.js", "case-recipes.js", "case-expansion.js", "economy.js", "sprite-art.js", "processing.js", "product-art.js", "art-frames.js", "pharmacy-layout.js", "rare-materials.js", "clinic-scene.js", "clinic-artwork.js"):
        value = "pages/herb-garden/" + name
        if not (out / value).is_file():
            raise ValueError("Required garden startup module is missing: " + value)
        if not any(rule.get("value") == value for rule in included):
            included.append({"type": "file", "value": value})
    # Retain the small store atlas in the real-phone preview dependency graph.
    # This adds no duplicate bytes and does not include any garden HD artwork.
    product_atlas = "static/store/products-v3.jpg"
    if not (out / product_atlas).is_file():
        raise ValueError("Required store product atlas is missing: " + product_atlas)
    if not any(rule.get("value") == product_atlas for rule in included):
        included.append({"type": "file", "value": product_atlas})
    # New shared learning links must also survive the real-phone analyzer.
    for value in ("common/clinic-garden-herbs.js", "common/clinic-workshop-storage.js", "common/herb-artwork.js", "static/clinic/herbs-atlas.jpg"):
        if not (out / value).is_file():
            raise ValueError("Required learning/garden dependency is missing: " + value)
        if not any(rule.get("value") == value for rule in included):
            included.append({"type": "file", "value": value})
    # Keep the shared sign-in gate in the physical-preview dependency graph.
    gate = "common/garden-access.js"
    if (out / gate).is_file() and not any(rule.get("value") == gate for rule in included):
        included.append({"type": "file", "value": gate})
    path.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n")


def stage(platform=None):
    STAGE.mkdir(parents=True, exist_ok=True)
    for name in ("pages", "components", "common", "static", "assets"):
        target = STAGE / name
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(
            CLIENT / name,
            target,
            ignore=shutil.ignore_patterns(".DS_Store", "__pycache__"),
        )
    for name in (
        "App.vue",
        "main.js",
        "uni.scss",
        "manifest.json",
        "pages.json",
        "package.json",
        "index.html",
        "uni.promisify.adaptor.js",
        "learning-catalog.js",
    ):
        if (CLIENT / name).is_file():
            shutil.copy2(CLIENT / name, STAGE / name)
    manifest = (STAGE / "manifest.json").read_text()
    manifest, names = re.subn(
        r'("versionName"\s*:\s*)"[^"]+"', lambda m: m[1] + json.dumps(VERSION), manifest
    )
    manifest, codes = re.subn(
        r'("versionCode"\s*:\s*)("?)[0-9]+\2',
        lambda m: m[1] + json.dumps(str(CODE)),
        manifest,
    )
    assert names == codes == 1
    (STAGE / "manifest.json").write_text(manifest)
    if platform == 'mp-weixin':
        clinic = STAGE / 'pages/herb-garden/static/clinic'
        if clinic.is_dir():
            paths = {p.relative_to(STAGE).as_posix() for p in clinic.rglob('*') if p.is_file()}
            if paths != CLINIC_MEDIA:
                raise ValueError('Unreviewed clinic static asset; preserve and review it before staging')
            shutil.rmtree(clinic)
        print(json.dumps({'wechatIconFont':stage_icon_font(STAGE,ROOT)}))
        print(json.dumps({'wechatChineseCopy':stage_chinese_copy(STAGE,ROOT)}))


def build(platform, sync=False):
    stage(platform)
    if platform == "app-plus":
        compiler = Path(os.environ.get("WELLNESS_APP_COMPILER_DIR", str(CLIENT / "tools/app-compiler")))
        node = os.environ.get("WELLNESS_APP_NODE", "node")
        config = ROOT / "tools/build/client-vite.config.mjs"
        out = OUTPUT / "www"
    else:
        compiler = Path(os.environ.get("LEARNING_COMPILER_DIR", "/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite"))
        node = os.environ.get("LEARNING_NODE", str(compiler.parent / "node/node"))
        config = ROOT / "tools/build/client-vite.config.mjs"
        out = OUTPUT / platform
    env = os.environ.copy()
    env.update(
        UNI_INPUT_DIR=str(STAGE),
        VITE_ROOT_DIR=str(STAGE),
        UNI_OUTPUT_DIR=str(out),
        LEARNING_COMPILER_DIR=str(compiler),
    )
    subprocess.run(
        [
            node,
            str(compiler / "node_modules/@dcloudio/vite-plugin-uni/bin/uni.js"),
            "build",
            "-p",
            platform,
            "--config",
            str(config),
        ],
        cwd=compiler,
        env=env,
        check=True,
    )
    if platform == "mp-weixin":
        subprocess.run(['node', str(ROOT / 'tools/garden/check-wechat-syntax.mjs'), '--lower', str(out)], check=True)
        configure_wechat(out)
        sub = "pages/herb-garden/"
        sizes = audit(out)
        # Native compilation adds overhead: leave measured headroom below its
        # 1.5M main-package recommendation, not merely the 2MiB upload ceiling.
        assert sizes['main'] < 1380000 and sizes['game'] < 1498000, 'WeChat packages lack native compilation headroom'
        assert json.loads((out / "app.json").read_text())["subPackages"][0][
            "root"
        ].rstrip("/") == sub.rstrip("/")
        (OUTPUT / "wechat-size.json").write_text(json.dumps(sizes, indent=2) + "\n")
        print(json.dumps(sizes))
        if sync:
            sync_preview(
                out,
                CLIENT / "unpackage/dist/build/mp-weixin",
                OUTPUT / "previous-wechat",
            )
    if platform == "app-plus":
        manifest = json.loads((out / "manifest.json").read_text())
        assert manifest["version"] == {"name": VERSION, "code": str(CODE)}, (
            manifest.get("version")
        )
        assert any(p.name.startswith("garden") for p in out.rglob("*.jpg"))
        assert any(p.name.startswith("sprites") for p in out.rglob("*.png"))
    print(
        json.dumps(
            {
                "version": VERSION,
                "build": CODE,
                "platform": platform,
                "output": str(out),
            }
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=["h5", "mp-weixin", "app-plus"])
    parser.add_argument(
        "--sync",
        action="store_true",
        help="Replace the active WeChat export, retaining private DevTools preferences",
    )
    args = parser.parse_args()
    if args.sync and args.platform != "mp-weixin":
        parser.error("--sync applies only to mp-weixin")
    build(args.platform, args.sync)
