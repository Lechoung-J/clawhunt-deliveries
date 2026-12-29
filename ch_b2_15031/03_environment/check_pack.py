"""Check every packaged byte against an external-to-the-list manifest."""
import argparse, hashlib, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'MANIFEST.sha256.json'
BLOCKED = {'.godot','.DS_Store','.git','__pycache__','.env','Thumbs.db'}
PATTERNS = {
    'personal home':rb'/(?:Us' + rb'ers|home)/|[A-Za-z]:\\Us' + rb'ers\\',
    'private key':rb'-----BEGIN [A-Z ]*PRI' + rb'VATE KEY-----',
    'authentication field':rb'(?i)\b(?:passw' + rb'ord|autho' + rb'rization|api[_-]?ke' + rb'y|secr' + rb'et|coo' + rb'kie|access[_-]?to' + rb'ken|private[_-]?ke' + rb'y|bear' + rb'er)\b',
    'credential prefix':rb'(?:sk-[A-Za-z0-9_-]{18,}|gh[pousr]_[A-Za-z0-9]{28,}|AKIA[A-Z0-9]{16}|eyJ[\w-]{15,}\.eyJ[\w-]{15,})',
    'network address':rb'(?i)\b(?:https?|wss?|ftp)://',
    'network API':rb'\b(?:HTTPRe' + rb'quest|HTTPCl' + rb'ient|WebSocketPe' + rb'er|StreamPeerT' + rb'CP|PacketPeerU' + rb'DP|urlop' + rb'en|requests\.(?:get|post))\b',
    'contact':rb'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}',
}

def inventory():
    errors=[]; entries=[]
    for p in sorted(ROOT.rglob('*')):
        rel=p.relative_to(ROOT).as_posix()
        if p.is_symlink() or p.name in BLOCKED or p.suffix.lower() in {'.pem','.p12','.key','.pfx','.pyc','.zip','.import','.uid'}:
            errors.append('unwanted '+rel);continue
        if p.is_dir(): continue
        blob=p.read_bytes()
        if not blob: errors.append('empty '+rel)
        for rule,pattern in PATTERNS.items():
            if re.search(pattern,blob) or re.search(pattern,rel.encode()): errors.append(rule+' in '+rel)
        if p.suffix=='.json':
            try: json.loads(blob)
            except ValueError: errors.append('invalid JSON '+rel)
        if p!=MANIFEST:
            entries.append(dict(path=rel,bytes=len(blob),sha256=hashlib.sha256(blob).hexdigest()))
    required=['01_request','02_starter','03_environment','04_reference_solution','05_verification','06_trajectory']
    if sorted(p.name for p in ROOT.iterdir() if p.is_dir())!=required: errors.append('unexpected directory layout')
    if {p.name for p in ROOT.iterdir() if p.is_file()}-{MANIFEST.name}!={'README.md','SOURCES_AND_LICENSES.md'}: errors.append('root files')
    for path in ['01_request/brief.md','02_starter/tests/nodes.gd','03_environment/run_verify.sh','04_reference_solution/tests/run_all.gd',
                 '05_verification/agent_playtest_guide.md','05_verification/mechanism_diff.md','05_verification/rubric.json','05_verification/rubric.md',
                 '05_verification/tests/README.md','06_trajectory/rollout.md']:
        if not (ROOT/path).is_file():errors.append('missing '+path)
    for folder in ['02_starter','04_reference_solution']:
        for name in ['project.godot','main.tscn','main.gd','data/waves.json','data/skills.json','data/reactions.json','data/sequences.json','data/terrain.json']:
            if not (ROOT/folder/name).is_file():errors.append('missing '+folder+'/'+name)
    for path in (ROOT/'02_starter').rglob('*'):
        if not path.is_file():continue
        if path.name=='battle.gd' or b'04_reference_solution' in path.read_bytes():errors.append('starter dependency')
        if path.parent.name in {'data','art'}:
            if path.read_bytes()!=(ROOT/'04_reference_solution'/path.parent.name/path.name).read_bytes():errors.append('asset drift '+path.name)
    if errors: raise SystemExit('\n'.join(errors))
    return {'algorithm':'SHA-256','count':len(entries),'bytes':sum(x['bytes'] for x in entries),'files':entries}

def main():
    arg=argparse.ArgumentParser();arg.add_argument('--write',action='store_true',help='maintainer: replace digest after an authorized change')
    write=arg.parse_args().write
    observed=inventory()
    if write: MANIFEST.write_text(json.dumps(observed,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    if not MANIFEST.is_file():raise SystemExit('Missing manifest')
    expected=json.loads(MANIFEST.read_bytes())
    if observed!=expected:
        a={x['path']:x for x in expected['files']}; b={x['path']:x for x in observed['files']}
        for path in sorted(a.keys()|b.keys()):
            if a.get(path)!=b.get(path):print('DIFF',path)
        raise SystemExit('FAIL manifest mismatch')
    print('PACK PASS files=%d bytes=%d manifest_diff=0 sensitive_hits=0'%(observed['count'],observed['bytes']))

if __name__=='__main__': main()
