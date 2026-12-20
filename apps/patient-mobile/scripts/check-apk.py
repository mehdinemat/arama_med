"""Validate actual release contents, including native ELF alignment, before distribution."""
from pathlib import Path
import json
import struct
import sys
import zipfile

apk, variant = sys.argv[1:]
abis = {"arm64-v8a", "armeabi-v7a", "x86", "x86_64"} if variant == "universal" else {variant}
app = Path(__file__).resolve().parents[1]
with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None, "Damaged zip entry"
    names = set(z.namelist())
    assert len(names) == len(z.infolist()), "Duplicate APK entries"
    assert {p.split('/')[1] for p in names if p.startswith('lib/')} == abis
    for abi in sorted(abis):
        libs = [n for n in names if n.startswith('lib/' + abi + '/') and n.endswith('.so')]
        assert {'libreactnative.so','libhermes.so'} <= {Path(n).name for n in libs}
        print(abi, len(libs), 'libraries')
        if abi not in ('arm64-v8a','x86_64'):
            continue
        for n in libs:
            data = z.read(n)
            assert data[:6] == b'\x7fELF\x02\x01', n
            start, = struct.unpack_from('<Q', data, 32)
            stride, count = struct.unpack_from('<HH', data, 54)
            headers = [struct.unpack_from('<IIQQQQQQ', data, start + stride*i) for i in range(count)]
            loads = [h for h in headers if h[0] == 1]
            assert loads and all(h[-1] >= 16384 and (h[2] - h[3]) % 16384 == 0 for h in loads), n
    source = app.parent / 'patient' / 'src'
    guides = json.loads((source/'voice.json').read_text())
    for key in guides:
        name = 'assets/voice/' + key + '.mp3'
        assert z.getinfo(name).compress_type == zipfile.ZIP_STORED
        assert z.read(name) == (source/name).read_bytes(), name
    assert len(z.read('assets/motion.html')) > 400000
    assert z.getinfo('assets/index.android.bundle').file_size > 100000
    print(apk, 'bytes', Path(apk).stat().st_size, 'guides', len(guides), '16 KB ELF check passed')
