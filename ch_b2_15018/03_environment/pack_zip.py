#!/usr/bin/env python3
"""Create a local handoff archive, never include it in its own inventory."""
import json
import pathlib
import subprocess
import sys
import tempfile
import zipfile

root = pathlib.Path(__file__).resolve().parents[1]
checker = pathlib.Path('03_environment/check_pack.py')
subprocess.run([sys.executable, str(root/checker)], check=True)
work = pathlib.Path(tempfile.mkdtemp(prefix='night-bakery-'))
archive = work / (root.name+'.zip')
manifest = root/'MANIFEST.sha256.json'
paths = [f['path'] for f in json.loads(manifest.read_text())['files']] + [manifest.name]
with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as out:
    for rel in sorted(paths):
        out.write(root/rel, root.name+'/'+rel)
with zipfile.ZipFile(archive) as package:
    if package.testzip() is not None or sorted(package.namelist()) != sorted(root.name+'/'+p for p in paths):
        raise SystemExit('Corrupt ZIP or path mismatch')
    package.extractall(work/'unpacked')
copy = work/'unpacked'/root.name
if manifest.read_bytes() != (copy/manifest.name).read_bytes():
    raise SystemExit('Manifest changed')
subprocess.run([sys.executable, str(copy/checker)], check=True)
print('ZIP PASS entries=%d bytes=%d' % (len(paths),archive.stat().st_size))
print(archive)
