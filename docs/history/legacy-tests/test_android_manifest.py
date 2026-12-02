"""A longer release name must not change permissions, activities or other APK entries."""

import struct
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from android_manifest import _encode_string, update_manifest_versions

ROOT = Path(__file__).parents[3]
BASE = ROOT / "artifacts/mobile/2026-11-27/ShunheZhiyang-android-3.0.21.apk"
AAPT = Path('/Users/eric/Library/Android/sdk/build-tools/35.0.0/aapt')


def pool(data):
    offset = struct.unpack_from('<H', data, 2)[0]
    while struct.unpack_from('<H', data, offset)[0] != 1:
        offset += struct.unpack_from('<I', data, offset + 4)[0]
    header, size = struct.unpack_from('<HI', data, offset + 2)
    count, styles_count, flags, start, styles = struct.unpack_from('<IIIII', data, offset + 8)
    return offset, header, size, count, flags, start, styles


def synthetic(utf8, styled):
    values = ['versionCode', 'versionName', 'manifest', '2.1.0', '180', 'unchanged 中文🌿']
    offsets, text = [], b''
    for value in values:
        offsets.append(len(text)); text += _encode_string(value, utf8)
    text += b'\0' * (-len(text) % 4)
    start = 28 + len(offsets) * 4 + (4 if styled else 0)
    styles = struct.pack('<6I',5,0,1,0xFFFFFFFF,0xFFFFFFFF,0xFFFFFFFF) if styled else b''
    strings = struct.pack('<HHIIIIII',1,28,start+len(text)+len(styles),len(values),int(styled),0x100 if utf8 else 0,start,start+len(text) if styled else 0)
    strings += struct.pack('<6I',*offsets) + (b'\0' * 4 if styled else b'') + text + styles
    resources = struct.pack('<HHIII',0x180,8,16,0x0101021B,0x0101021C)
    attributes = struct.pack('<IIIHBBI',0xFFFFFFFF,0,4,8,0,0x10,180) + struct.pack('<IIIHBBI',0xFFFFFFFF,1,3,8,0,3,3)
    node = struct.pack('<HHIII',0x102,16,76,1,0xFFFFFFFF) + struct.pack('<IIHHHHHH',0xFFFFFFFF,2,20,20,2,0,0,0) + attributes
    end = struct.pack('<HHIIIII',0x103,16,24,1,0xFFFFFFFF,0xFFFFFFFF,2)
    body = strings + resources + node + end
    return struct.pack('<HHI',3,8,len(body)+8) + body


@pytest.mark.parametrize('utf8',[False,True])
@pytest.mark.parametrize('styled',[False,True])
def test_utf8_utf16_and_style_tables_survive_growth(tmp_path,utf8,styled):
    before = synthetic(utf8,styled)
    result = update_manifest_versions(before,'12.34.567',1000)
    assert struct.unpack_from('<I',result,4)[0] == len(result)
    old, new = pool(before), pool(result)
    assert old[3:6] == new[3:6]
    if styled:
        assert before[old[0]+old[6]:old[0]+old[2]] == result[new[0]+new[6]:new[0]+new[2]]
    path = tmp_path / 'test.apk'
    with zipfile.ZipFile(path,'w') as archive:
        archive.writestr('AndroidManifest.xml',result)
    tree = subprocess.check_output([str(AAPT),'dump','xmltree',str(path),'AndroidManifest.xml'],text=True)
    assert '12.34.567' in tree and '0x3e8' in tree
    # A second update parses the grown pool, including its new offsets and lengths.
    second = update_manifest_versions(result,'2.2.10',200,before_version='12.34.567',before_code=1000)
    assert len(second) > len(result)


@pytest.mark.parametrize('version,code',[('2.2.9',199),('2.2.10',200),('12.34.567',1000)])
def test_real_native_manifest_changes_only_version_attributes(tmp_path,version,code):
    with zipfile.ZipFile(BASE) as archive:
        original = archive.read('AndroidManifest.xml')
    result = update_manifest_versions(original,version,code,before_version="3.0.21",before_code=241)
    path = tmp_path / 'manifest.apk'
    with zipfile.ZipFile(path,'w') as archive:
        archive.writestr('AndroidManifest.xml',result)
    def tree(apk):
        return subprocess.check_output([str(AAPT),'dump','xmltree',str(apk),'AndroidManifest.xml'],text=True).splitlines()
    before, after = tree(BASE),tree(path)
    assert [line for line in before if 'android:version' not in line] == [line for line in after if 'android:version' not in line]
    assert any(version in line and 'versionName' in line for line in after)
    assert any(hex(code) in line and 'versionCode' in line for line in after)
