"""Phone preview must retain required newly added game dependencies."""
import importlib.util
import json
from pathlib import Path

import pytest

HELPERS = ['guide-layout.js', 'runtime-compat.js', 'entry-network.js', 'garden-i18n.js', 'reward-receipt.js', 'garden-sound-pcm.js', 'garden-sound-player.js', 'garden-sound-ui.js', 'garden-sound-platform.js', 'editions/zh-CN.js', 'editions/en-US.js', 'editions/formats.js', 'growth.js', 'growth-ui.js', 'growth-rules.js', 'growth-copy.js',  'herb-catalog.js', 'arrival-receipts.js','case-recipes.js','case-expansion.js','economy.js','sprite-art.js','processing.js','product-art.js','art-frames.js','pharmacy-layout.js','rare-materials.js','clinic-scene.js','clinic-artwork.js']
SHARED = ['common/clinic-garden-herbs.js', 'common/clinic-workshop-storage.js', 'common/herb-artwork.js', 'static/clinic/herbs-atlas.jpg', 'static/store/products-v3.jpg']


def export_fixture(root, omit=''):
    for name in ['pages/herb-garden/' + item for item in HELPERS] + SHARED:
        if name != omit:
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('synthetic dependency')


def builder(monkeypatch):
    game = Path(__file__).parents[1]
    monkeypatch.syspath_prepend(str(game))
    spec = importlib.util.spec_from_file_location('garden_phone_builder', game / 'build-client.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_phone_pack_keeps_required_helpers_without_including_hd_art(tmp_path, monkeypatch):
    module = builder(monkeypatch)
    game = tmp_path / 'pages/herb-garden'
    game.mkdir(parents=True)
    export_fixture(tmp_path)
    config = tmp_path / 'project.config.json'
    config.write_text(json.dumps({'appid': 'synthetic', 'setting': {'urlCheck': True}, 'packOptions': {'include': [{'type': 'folder', 'value': 'pages/herb-garden/static/'}, {'type': 'file', 'value': 'static/kept.txt'}]}}))
    module.configure_wechat(tmp_path)
    first = config.read_text()
    module.configure_wechat(tmp_path)
    assert config.read_text() == first
    result = json.loads(first)
    included = result['packOptions']['include']
    assert all({'type': 'file', 'value': 'pages/herb-garden/' + name} in included for name in HELPERS)
    assert all({'type': 'file', 'value': name} in included for name in SHARED)
    assert not any('buildings-growth' in item['value'] for item in included)
    assert not any(item['value'].endswith('static/') for item in included)
    assert {'type': 'file', 'value': 'static/kept.txt'} in included
    assert result['setting'] == {'urlCheck': True}
    assert result['appid'] == 'synthetic'


def test_missing_required_startup_module_cannot_produce_a_phone_preview(tmp_path, monkeypatch):
    module = builder(monkeypatch)
    (tmp_path / 'project.config.json').write_text('{}')
    with pytest.raises(ValueError, match='Required garden startup module is missing'):
        module.configure_wechat(tmp_path)


def test_compiled_export_uses_the_vite_translation_without_a_second_es5_pass():
    root=Path(__file__).resolve().parents[3]
    release=json.loads((root/'tools/garden/release.json').read_text())
    config=json.loads((root/'.build/mobile'/release['version']/'mp-weixin/project.config.json').read_text())
    assert config['setting']['es6'] is False, 'A second WeChat ES5 pass inflates development-quality packages'
    assert config['setting']['minified'] is True
    assert config['setting']['urlCheck'] is True


def test_complete_compiled_media_meets_wechat_recommendation():
    root=Path(__file__).resolve().parents[3]
    release=json.loads((root/'tools/garden/release.json').read_text())
    export=root/'.build/mobile'/release['version']/'mp-weixin'
    assert export.is_dir(), 'Build the current WeChat candidate before checking it'
    extensions={'.png','.jpg','.jpeg','.gif','.webp','.svg','.bmp','.mp3','.wav','.ogg','.aac','.m4a','.flac'}
    media=[p for p in export.rglob('*') if p.is_file() and p.suffix.lower() in extensions]
    total=sum(p.stat().st_size for p in media)
    assert total < 200000, f'All packages combined contain {total} media bytes; clinic art is not exempt'


def test_reward_module_missing_from_phone_export_is_rejected(tmp_path, monkeypatch):
    module = builder(monkeypatch)
    export_fixture(tmp_path, omit='pages/herb-garden/reward-receipt.js')
    (tmp_path / 'project.config.json').write_text('{}')
    with pytest.raises(ValueError, match='reward-receipt.js'):
        module.configure_wechat(tmp_path)


@pytest.mark.parametrize('missing', ['pages/herb-garden/growth-ui.js', 'pages/herb-garden/pharmacy-layout.js', 'pages/herb-garden/rare-materials.js', 'common/clinic-workshop-storage.js', 'static/clinic/herbs-atlas.jpg'])
def test_new_growth_dependencies_are_required(tmp_path, monkeypatch, missing):
    module = builder(monkeypatch)
    export_fixture(tmp_path, omit=missing)
    (tmp_path / 'project.config.json').write_text('{}')
    with pytest.raises(ValueError, match=missing):
        module.configure_wechat(tmp_path)
