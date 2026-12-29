"""Import, launch and test isolated projects. No write to the source tree."""
import argparse
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = '4.7.2.stable.official.ed1daf0bf'
parser = argparse.ArgumentParser()
parser.add_argument('--window', action='store_true', help='also open a local Godot window and capture both routes')
parser.add_argument('--out', type=Path, help='new or empty folder outside the package')
args = parser.parse_args()
engine = os.environ.get('GODOT', 'godot')
actual = subprocess.check_output([engine,'--version'],text=True,timeout=20).strip()
if actual != VERSION: raise SystemExit(f'Engine mismatch: {actual} (required {VERSION})')
base = args.out.resolve() if args.out else Path(tempfile.mkdtemp(prefix='ash-verify-')).resolve()
if base==ROOT or ROOT in base.parents: raise SystemExit('Choose a destination outside the read-only package')
base.mkdir(parents=True,exist_ok=True)
if any(base.iterdir()): raise SystemExit('Use an empty output directory')
logs=base/'logs'; logs.mkdir()
print(f'engine {actual}\nworking copies {base}', flush=True)
ansi = re.compile(r'\x1b\[[0-9;]*[a-zA-Z]')
bad = re.compile(r'(^|\s)(?:SCRIPT ERROR|ERROR|WARNING|FATAL):|Parse Error|Failed to load|ObjectDB instances leaked',re.M)

def perform(folder, tag, command, marker='', negative=False):
    result = subprocess.run([engine,*command],cwd=folder,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                            text=True,errors='replace',timeout=120)
    text=ansi.sub('',result.stdout).replace(str(base),'<run>').replace(str(Path.home()),'<home>')
    text=re.sub(r' - https?://[^\s]+','',text)
    command_text=' '.join(map(str,command)).replace(str(base),'<run>')
    title=f'{tag} | {folder.name} | godot {command_text}'
    log=f'{title}\n{text.rstrip()}\nPROCESS_EXIT={result.returncode}\n'
    (logs/(tag+'.log')).write_text(log,encoding='utf-8')
    ok = result.returncode==(1 if negative else 0) and not bad.search(text) and marker in text
    if negative: ok = ok and 'SUITE FAIL' in text
    if not ok:
        print(log[-2500:]); raise SystemExit(f'FAIL {tag}, inspect the saved log')
    print(f'PASS {tag} exit={result.returncode}'+(' (expected negative)' if negative else ''),flush=True)

def isolated(name):
    return shutil.copytree(ROOT/name,base/name,ignore=shutil.ignore_patterns('.godot','*.import','*.uid','__pycache__','.DS_Store'))

imp=['--editor','--headless','--import']
run=['--headless','--path','.']
test=run+['--script','res://tests/run_all.gd']
starter=isolated('02_starter')
perform(starter,'01_starter_import',imp)
perform(starter,'02_starter_start',run+['--quit-after','12'])
perform(starter,'03_starter_nodes',run+['--script','res://tests/nodes.gd'],'STARTER PASS')
ref=isolated('04_reference_solution')
perform(ref,'04_reference_import',imp)
perform(ref,'05_reference_start',run+['--quit-after','12'])
perform(ref,'06_suite',test,'SUITE PASS')
fault=shutil.copytree(ref,base/'negative',ignore=shutil.ignore_patterns('.godot','*.import','*.uid'))
path=fault/'data'/'terrain.json'
old=path.read_text(); new=old.replace('"high":50','"high":60')
if new==old: raise SystemExit('Fault injection missed')
path.write_text(new)
perform(fault,'07_negative_import',imp)
perform(fault,'08_negative',test,'FAIL C2.01 B5 high raw/actual/HP expected=[12, 6, 26] actual=[12, 7, 25]',True)
if args.window:
    dest=base/'screenshots'
    perform(ref,'09_window_start',['--path','.','--quit-after','35'],'Compatibility')
    perform(ref,'10_window',['--path','.','--script','res://tests/window.gd','--',str(dest)],'WINDOW PASS')
    files=list(dest.glob('*.png'))
    if len(files)!=8 or min(p.stat().st_size for p in files)<12000: raise SystemExit('Missing or too small frame')
print('VERIFIED '+('headless + window' if args.window else 'headless')+' | evidence in '+str(base))
