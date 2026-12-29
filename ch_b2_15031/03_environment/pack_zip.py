"""Produce a deterministic local ZIP with one top-level directory."""
import argparse, hashlib, subprocess, sys, tempfile, zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('output',type=Path,nargs='?',default=Path(tempfile.gettempdir())/'ch_b2_15031.zip')
output=parser.parse_args().output.resolve()
if root in output.parents or output.suffix.lower()!='.zip': raise SystemExit('Choose a .zip outside the package')
subprocess.run([sys.executable,str(root/'03_environment'/'check_pack.py')],check=True)
if output.exists(): raise SystemExit('Choose an unused output path')
files=sorted(p for p in root.rglob('*') if p.is_file())
with zipfile.ZipFile(output,'x') as archive:
    for p in files:
        info=zipfile.ZipInfo('ch_b2_15031/'+p.relative_to(root).as_posix(),(2026,12,29,0,0,0))
        info.create_system=3
        info.external_attr=(0o100755 if p.suffix=='.sh' else 0o100644)<<16
        archive.writestr(info,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(output) as archive:
    if archive.testzip() or len(files)!=len(archive.namelist()):raise SystemExit('Archive verification failed')
    for f in files:
        if archive.read('ch_b2_15031/'+f.relative_to(root).as_posix())!=f.read_bytes(): raise SystemExit('Content mismatch')
print('ZIP PASS',output.name,'entries',len(files),'bytes',output.stat().st_size,'sha256',hashlib.sha256(output.read_bytes()).hexdigest())
