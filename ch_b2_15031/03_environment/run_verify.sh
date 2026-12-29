#!/bin/bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
export PYTHONDONTWRITEBYTECODE=1
python3 "$here/check_pack.py"
exec python3 "$here/verify.py" "$@"
