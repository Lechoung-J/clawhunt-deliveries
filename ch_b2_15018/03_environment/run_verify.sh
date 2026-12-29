#!/bin/bash
# Offline reproduction. Source trees remain read-only, including on failure.
set -euo pipefail
base=$(cd "$(dirname "$0")/.." && pwd)
engine=${GODOT:-godot}
version=4.7.2.stable.official.ed1daf0bf
actual=$("$engine" --version)
if [[ "$actual" != "$version" ]]; then printf 'Version mismatch. expected=%s actual=%s\n' "$version" "$actual" >&2; exit 2; fi
mode=${1:-headless}
case "$mode" in headless|--capture) ;; *) echo 'Usage: run_verify.sh [headless|--capture]' >&2; exit 2 ;; esac
if [[ -n ${VERIFY_DIR:-} ]]; then
  mkdir "$VERIFY_DIR" || { echo 'Choose a new VERIFY_DIR.' >&2; exit 2; }
  out=$(cd "$VERIFY_DIR" && pwd)
else
  out=$(mktemp -d "${TMPDIR:-/tmp}/bakery.XXXXXXXX")
fi
mkdir "$out/logs"
log="$out/logs"
printf 'godot=%s\nmode=%s\n' "$actual" "$mode" | tee "$log/status.log"
run_step() {
  local name=$1 rc=0
  shift
  local raw="$out/$name.raw" dest="$log/$name.log"
  "$engine" "$@" >"$raw" 2>&1 || rc=$?
  # Strip terminal colours and the engine's informational homepage, preserving diagnostics.
  python3 - "$raw" "$dest" <<'PY'
import re,sys,pathlib
src,dst=map(pathlib.Path,sys.argv[1:])
s=re.sub(r'\x1b\[[0-9;]*m','',src.read_text(errors='replace'))
s=re.sub(r'(?m)^(Godot Engine v\S+) - .*$',r'\1',s)
dst.write_text(s)
src.unlink()
PY
  printf '%s exit=%d\n' "$name" "$rc" | tee -a "$log/status.log"
  if [[ $rc -ne 0 ]] || grep -Eq '(^| )(ERROR:|WARNING:|FAIL |SCRIPT ERROR:)' "$dest"; then cat "$dest" >&2; exit 1; fi
}
copy_project() {
  mkdir "$out/$1"
  (cd "$base/$1" && COPYFILE_DISABLE=1 tar --exclude=.godot --exclude=.DS_Store -cf - .) | (cd "$out/$1" && tar -xf -)
  cd "$out/$1"
}
copy_project 02_starter
test ! -e "$out/04_reference_solution"
echo 'starter_isolation reference_present=no' | tee -a "$log/status.log"
run_step starter_import --editor --headless --import
run_step starter_boot --headless --path . --quit-after 5
run_step starter_nodes --headless --path . --script res://tests/check_scene.gd
grep '^STARTER PASS' "$log/starter_nodes.log" | tee -a "$log/status.log"
copy_project 04_reference_solution
run_step reference_import --editor --headless --import
run_step reference_boot --headless --path . --quit-after 5
run_step run_all --headless --path . --script res://tests/run_all.gd
grep '^SUITE PASS .*failures=0 exit=0' "$log/run_all.log" | tee -a "$log/status.log"
if [[ "$mode" = --capture ]]; then
  run_step window_boot --path . --quit-after 16
  run_step window_capture --path . --script res://tests/capture.gd -- "$out/screenshots"
  grep '^CAPTURE PASS frames=13' "$log/window_capture.log" | tee -a "$log/status.log"
  python3 - "$out/screenshots" <<'PY' | tee -a "$log/status.log"
import pathlib, struct, sys
files=sorted(pathlib.Path(sys.argv[1]).glob('*.png'))
assert len(files)==13
frames=[p.read_bytes() for p in files]
assert all(f.startswith(b'\x89PNG\r\n\x1a\n') and len(f)>8000 for f in frames)
sizes=set(struct.unpack('>II',f[16:24]) for f in frames)
assert len(sizes)==1 and len(set(frames))>=12
print('PNG frames=13 size=%dx%d distinct=%d open_equals_triple_reset=%s'%(*sizes.pop(),len(set(frames)),frames[0]==frames[10]))
PY
fi
echo 'OFFLINE VERIFY PASS' | tee -a "$log/status.log"
printf 'Verification output: %s\n' "$out"
