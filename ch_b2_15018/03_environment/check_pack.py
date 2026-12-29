#!/usr/bin/env python3
"""Check every path, byte count and hash. --build is for release preparation only."""
from pathlib import Path
import hashlib
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'MANIFEST.sha256.json'
PATTERNS = {
    'home_path': rb'/(?:Us' + rb'ers|home)/[^\s]+|[a-zA-Z]:\\(?:Us' + rb'ers)\\',
    'secret_block': rb'-----BEGIN (?:[A-Z]+ )?PRIVATE' + rb' KEY-----',
    'service_secret': rb'(?i)\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-|AKIA)[a-zA-Z0-9_-]{16,}',
    'credential_assignment': rb'(?i)(?:api[_-]?key|password|secret|access[_-]?token|authorization|cookie)\s*[:=]\s*[\"\x27]?[\w./+-]{8,}',
    'remote_location': rb'(?i)\b(?:https?|wss?|ftp)://',
    'email': rb'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b',
}


def require(condition, reason):
    if not condition:
        raise SystemExit('FAIL ' + reason)


def inventory():
    files = []
    for path in sorted(ROOT.rglob('*')):
        name = path.relative_to(ROOT).as_posix()
        require(not path.is_symlink() and not any(p.startswith('.') for p in Path(name).parts), name)
        if not path.is_file() or path == MANIFEST:
            continue
        blob = path.read_bytes()
        for key, pattern in PATTERNS.items():
            require(not re.search(pattern, blob), key + ' ' + name)
        if path.suffix == '.gd':
            require(not re.search(rb'HTTPClient|HTTPRequest|PacketPeer|TCPServer|WebSocketPeer|OS\.execute', blob), name)
        if path.suffix == '.json':
            json.loads(blob)
        files.append({'path': name, 'size': len(blob), 'sha256': hashlib.sha256(blob).hexdigest()})
    return {'algorithm':'SHA-256', 'excluded':[MANIFEST.name], 'file_count':len(files),
            'total_bytes':sum(f['size'] for f in files), 'files':files}


def main():
    require(sys.argv[1:] in ([], ['--build']), 'usage check_pack.py [--build]')
    current = inventory()
    if sys.argv[1:]:
        MANIFEST.write_text(json.dumps(current, ensure_ascii=False, indent=2)+'\n')
    require(MANIFEST.is_file(), 'missing manifest')
    source = MANIFEST.read_bytes()
    require(not any(re.search(p,source) for p in PATTERNS.values()), 'unsafe manifest')
    saved = json.loads(source)
    old = {r['path']:r for r in saved['files']}
    new = {r['path']:r for r in current['files']}
    differences = [p for p in sorted(old.keys() | new.keys()) if old.get(p)!=new.get(p)]
    require(saved == current, 'differences=%d %s' % (len(differences), differences))
    print('MANIFEST PASS files=%d bytes=%d differences=0 scan_hits=0' % (len(new),current['total_bytes']))


if __name__ == '__main__':
    main()
