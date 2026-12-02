"""Enable and verify playback in the pinned DCloud Android host, without new DEX."""
import json
import struct
import xml.etree.ElementTree as ET
import zipfile

PROPERTIES = 'assets/data/dcloud_properties.xml'
AUDIO_CLASS = 'io.dcloud.feature.audio.AudioFeatureImpl'
PLAYER_CLASS = 'io.dcloud.feature.audio.AudioPlayer'


def register_audio(properties):
    """Insert only the missing Audio registration; preserve every other byte."""
    root = ET.fromstring(properties)
    features = root.find('features')
    if features is None:
        raise ValueError('DCloud native feature table is missing')
    audio = [e for e in features if e.get('name', '').lower() == 'audio']
    if audio:
        if len(audio) != 1 or audio[0].get('value') != AUDIO_CLASS:
            raise ValueError('Unexpected or duplicate native Audio feature')
        return properties
    closing = b'    </features>'
    if properties.count(closing) != 1:
        raise ValueError('Unexpected DCloud native feature table layout')
    line = ('        <feature name="Audio" value="' + AUDIO_CLASS + '" />\n').encode()
    return properties.replace(closing, line + closing, 1)


def dex_classes(data):
    """Read actual DEX class_def entries: a descriptor reference is insufficient."""
    if not data.startswith(b'dex\n') or len(data) < 112:
        raise ValueError('Invalid Android DEX')
    u32 = lambda off: struct.unpack_from('<I', data, off)[0]
    strings, types, count, definitions = u32(60), u32(68), u32(96), u32(100)
    result = set()
    for i in range(count):
        index = u32(types + 4 * u32(definitions + 32 * i))
        pos = u32(strings + 4 * index)
        while data[pos] & 128:
            pos += 1
        pos += 1
        result.add(data[pos:data.index(b'\0', pos)].decode('utf-8', errors='replace'))
    return result


def validate_audio_apk(apk, prefix):
    """Reject the exact missing-module condition before signing/delivery."""
    with zipfile.ZipFile(apk) as archive:
        features = ET.fromstring(archive.read(PROPERTIES)).find('features')
        audio = [e for e in features if e.get('name', '').lower() == 'audio'] if features is not None else []
        if len(audio) != 1 or audio[0].get('value') != AUDIO_CLASS:
            raise ValueError('HTML5+ Runtime: native Audio module is not registered')
        manifest = json.loads(archive.read(prefix + 'manifest.json'))
        if 'Audio' not in manifest.get('permissions', {}):
            raise ValueError('App manifest does not declare the Audio module')
        classes = set()
        for name in archive.namelist():
            if name.endswith('.dex'):
                classes.update(dex_classes(archive.read(name)))
        for name in [AUDIO_CLASS, PLAYER_CLASS]:
            if 'L' + name.replace('.', '/') + ';' not in classes:
                raise ValueError('Native audio implementation class is missing: ' + name)
    return {'feature': 'Audio', 'implementation': AUDIO_CLASS,
            'playerClassDefined': True, 'appManifestAudio': True,
            'newAndroidPermissions': [], 'additionalDexOrLibraries': False}
