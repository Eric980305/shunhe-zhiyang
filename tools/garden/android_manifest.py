"""Change only Android version attributes, preserving string indices and XML nodes."""

import struct


def _read_length(data, at, unit):
    value = data[at] if unit == 1 else struct.unpack_from("<H", data, at)[0]
    high = 0x80 if unit == 1 else 0x8000
    if value & high:
        second = data[at + unit] if unit == 1 else struct.unpack_from("<H", data, at + unit)[0]
        return ((value & (high - 1)) << (unit * 8)) | second, at + unit * 2
    return value, at + unit


def _write_length(value, unit):
    high = 0x80 if unit == 1 else 0x8000
    assert 0 <= value < high * high * 2
    values = [value] if value < high else [(value >> (unit * 8)) | high, value & (high * 2 - 1)]
    return bytes(values) if unit == 1 else struct.pack("<" + "H" * len(values), *values)


def _encode_string(value, utf8):
    utf16 = value.encode("utf-16-le")
    if utf8:
        encoded = value.encode("utf-8")
        return _write_length(len(utf16) // 2, 1) + _write_length(len(encoded), 1) + encoded + b"\0"
    return _write_length(len(utf16) // 2, 2) + utf16 + b"\0\0"


def update_manifest_versions(original, version, code, *, before_version="2.1.0", before_code=180):
    data = bytearray(original)
    u16 = lambda at: struct.unpack_from("<H", data, at)[0]
    u32 = lambda at: struct.unpack_from("<I", data, at)[0]
    assert u16(0) == 3 and u32(4) == len(data)
    assert isinstance(version, str) and version and type(code) is int and 0 < code <= 0x7FFFFFFF
    at, chunks, pools, resources = u16(2), [], [], []
    while at < len(data):
        kind, header, size = struct.unpack_from("<HHI", data, at)
        assert 8 <= header <= size and at + size <= len(data)
        chunks.append((at, kind))
        if kind == 1:
            pools.append(at)
        if kind == 0x180:
            resources = list(struct.unpack_from("<" + "I" * ((size - header) // 4), data, at + header))
        at += size
    assert at == len(data) and len(pools) == 1
    pool = pools[0]
    header, old_size = u16(pool + 2), u32(pool + 4)
    count, flags, start, styles = u32(pool + 8), u32(pool + 16), u32(pool + 20), u32(pool + 24)
    utf8 = bool(flags & 0x100)

    def string(index):
        assert index < count
        offset = pool + start + u32(pool + header + index * 4)
        length, offset = _read_length(data, offset, 1 if utf8 else 2)
        if utf8:
            length, offset = _read_length(data, offset, 1)
        return bytes(data[offset:offset + length * (1 if utf8 else 2)]).decode("utf-8" if utf8 else "utf-16-le")

    replacements = {}
    def replace(index, before, after):
        assert string(index) == before
        assert index not in replacements or replacements[index] == after
        replacements[index] = after

    changed = []
    for at, kind in chunks:
        if kind != 0x102 or string(u32(at + 20)) != "manifest":
            continue
        attr_start, attr_size, attr_count = struct.unpack_from("<HHH", data, at + 24)
        for i in range(attr_count):
            attr = at + 16 + attr_start + i * attr_size
            name = u32(attr + 4)
            rid = resources[name] if name < len(resources) else 0
            raw, typed = u32(attr + 8), u32(attr + 16)
            if rid == 0x0101021B:
                assert data[attr + 15] in (0x10, 0x11) and typed == before_code
                struct.pack_into("<I", data, attr + 16, code)
                if raw != 0xFFFFFFFF:
                    replace(raw, str(before_code), str(code))
                changed.append("versionCode")
            if rid == 0x0101021C:
                assert data[attr + 15] == 3
                replace(typed, before_version, version)
                if raw not in (0xFFFFFFFF, typed):
                    replace(raw, before_version, version)
                changed.append("versionName")
    assert sorted(changed) == ["versionCode", "versionName"]
    # Append new encoded values; all other string bytes/indices and style spans survive.
    prefix = bytearray(data[pool:pool + start])
    text = bytearray(data[pool + start:pool + (styles or old_size)])
    for index, value in replacements.items():
        struct.pack_into("<I", prefix, header + index * 4, len(text))
        text.extend(_encode_string(value, utf8))
    text.extend(b"\0" * (-(start + len(text)) % 4))
    style_data = data[pool + styles:pool + old_size] if styles else b""
    new_pool = prefix + text + style_data
    struct.pack_into("<I", new_pool, 4, len(new_pool))
    struct.pack_into("<I", new_pool, 16, flags & ~1)  # Changed values may no longer be sorted.
    struct.pack_into("<I", new_pool, 24, start + len(text) if styles else 0)
    data[pool:pool + old_size] = new_pool
    struct.pack_into("<I", data, 4, len(data))
    return bytes(data)
