"""Prevent package-size fixes from dropping an icon or changing another platform."""
from pathlib import Path
import hashlib,importlib.util,json,shutil
import pytest
ROOT=Path(__file__).resolve().parents[3]
spec=importlib.util.spec_from_file_location('wechat_icon_font',ROOT/'tools/garden/wechat_icon_font.py')
font=importlib.util.module_from_spec(spec);spec.loader.exec_module(font)

def fixture(tmp_path):
    meta=json.loads((ROOT/'tools/garden/packaging/uniicons-mini.json').read_text())
    names=['tools/garden/packaging/uniicons-mini.json']
    for item in meta['fonts']:
        names.extend([item['component'],'mobile/'+item['target'],'tools/garden/packaging/'+item['file']])
    for name in names:
        p=tmp_path/name;p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/name,p)
    stage=tmp_path/'stage'
    for item in meta['fonts']:
        p=stage/item['target'];p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/'mobile'/item['target'],p)
    return meta,stage

def test_subset_stages_both_families_and_preserves_complete_sources(tmp_path):
    meta,stage=fixture(tmp_path)
    result=font.stage_icon_font(stage,tmp_path)
    assert result['glyphs']==28
    assert [(item['glyphs'],item['bytes']) for item in result['fonts']]==[(21,5340),(11,2516)]
    for item in meta['fonts']:
        assert hashlib.sha256((stage/item['target']).read_bytes()).hexdigest()==item['sha256']
        assert hashlib.sha256((tmp_path/'mobile'/item['target']).read_bytes()).hexdigest()==meta['originalSha256']

def test_a_new_unreviewed_icon_fails_before_any_staged_font_is_replaced(tmp_path):
    meta,stage=fixture(tmp_path)
    p=tmp_path/meta['fonts'][0]['component']
    p.write_text(p.read_text().replace('const icons = {',"const icons = { extra:'\\ue600',",1))
    with pytest.raises(AssertionError,match='Icon map changed'):font.stage_icon_font(stage,tmp_path)
    for item in meta['fonts']:
        assert hashlib.sha256((stage/item['target']).read_bytes()).hexdigest()==meta['originalSha256']
