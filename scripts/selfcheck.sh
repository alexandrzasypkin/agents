#!/usr/bin/env bash
# canon self-check — the library gating ITSELF (law 9 / audit #9: control artifacts get a check too,
# not only code). Runs at the library's own pre-commit AND in CI. Co-located tools; LIB = the library
# root (arg, else the parent of this scripts/ dir). Exit 0 = ok, 1 = any finding.
set -uo pipefail
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="${1:-$(cd "$SELF/.." && pwd)}"
rc=0
python3 -I "$SELF/conformance-check.py" "$LIB" || rc=1
echo
bash "$SELF/guard-tests.sh" "$LIB" || rc=1
echo "---"
if [ "$rc" -eq 0 ]; then echo "canon self-check: ok"; else echo "canon self-check: FAILED" >&2; fi
exit "$rc"
