"""Catch missing runtime registration in real APKs, not just mocked JS players."""
from pathlib import Path
import json
import re
import sys
import zipfile

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from android_audio import AUDIO_CLASS, PROPERTIES, register_audio, validate_audio_apk

ROOT = Path(__file__).parents[3]
OLD = ROOT / 'artifacts/mobile/2026-11-26/ShunheZhiyang-android-2.2.26.apk'
HOST = ROOT / 'artifacts/mobile/2026-11-27/ShunheZhiyang-android-3.0.21.apk'
PREFIX = 'assets/apps/__UNI__E79D76D/www/'
NATIVE = ROOT / 'mobile/native/android/Android-SDK@5.24.82669_20260813/HBuilder-HelloUniApp/app/src/main/assets/data/dcloud_properties.xml'


def patched_apk(path, *, audio=True, permission=True, classes=True):
    with zipfile.ZipFile(HOST) as old, zipfile.ZipFile(path, 'w') as out:
        properties = re.sub(rb'(?m)^.*<feature name="Audio"[^\n]*\n', b'', old.read(PROPERTIES))
        out.writestr(PROPERTIES, register_audio(properties) if audio else properties)
        manifest = json.loads(old.read(PREFIX + 'manifest.json'))
        if permission:
            manifest['permissions']['Audio'] = {}
        else:
            manifest['permissions'].pop('Audio', None)
        out.writestr(PREFIX + 'manifest.json', json.dumps(manifest))
        if classes:
            for name in old.namelist():
                if name.endswith('.dex'):
                    out.writestr(name, old.read(name))
        else:
            # The class name exists as a reference but has no class_def.
            out.writestr('classes.dex', b'dex\n035\0' + b'\0' * 104 + b'Lio/dcloud/feature/audio/AudioFeatureImpl;\0')


def test_real_native_project_enables_audio():
    actual = NATIVE.read_bytes()
    assert actual == register_audio(actual), 'Native source still omits Audio registration'
    manifest = (ROOT / 'mobile/manifest.json').read_text()
    assert '"Audio"' in manifest, 'Normal App builds also need the Audio declaration'


@pytest.mark.skipif(not OLD.is_file(), reason='Historical 2.2.26 reproduction APK is not retained on this host')
def test_actual_216_apk_reproduces_missing_module():
    with pytest.raises(ValueError, match='native Audio module is not registered'):
        validate_audio_apk(OLD, PREFIX)


def test_exact_registration_fix_and_real_classes_pass(tmp_path):
    with zipfile.ZipFile(HOST) as archive:
        before = re.sub(rb'(?m)^.*<feature name="Audio"[^\n]*\n', b'', archive.read(PROPERTIES))
    after = register_audio(before)
    line = ('        <feature name="Audio" value="' + AUDIO_CLASS + '" />\n').encode()
    assert after.replace(line, b'') == before
    assert register_audio(after) == after
    path = tmp_path / 'fixed.apk'
    patched_apk(path)
    assert validate_audio_apk(path, PREFIX)['playerClassDefined'] is True


@pytest.mark.parametrize('option,message', [
    ('audio', 'native Audio module is not registered'),
    ('permission', 'App manifest does not declare'),
    ('classes', 'implementation class is missing'),
])
def test_each_native_audio_requirement_is_enforced(tmp_path, option, message):
    path = tmp_path / 'incomplete.apk'
    patched_apk(path, **{option: False})
    with pytest.raises(ValueError, match=message):
        validate_audio_apk(path, PREFIX)


def test_conflicting_audio_configuration_is_rejected():
    for xml in [b'<properties/>', b'<properties><features><feature name="Audio" value="wrong"/></features></properties>']:
        with pytest.raises(ValueError):
            register_audio(xml)
