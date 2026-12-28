#!/usr/bin/env bash
# light-lint — PostToolUse hook: fast, NON-BLOCKING lint of the just-edited file(s).
# Reads the tool-call JSON on stdin, lints changed files by extension, ALWAYS exits 0
# (info only — feedback to the agent on stderr). Skip-if-missing (a convenience, not a gate).
[ -n "${AGENTS_DEBUG:-}" ] && set -x   # opt-in trace: AGENTS_DEBUG=1
have() { command -v "$1" >/dev/null 2>&1; }

run_python() {   # Windows: the first Python that RUNS (python3 there may be the Store stub), CR stripped
  case "${OSTYPE:-}" in msys*|cygwin*) ;; *) python3 "$@"; return ;; esac
  local p
  for p in "${AGENTS_PYTHON:-python3}" python3 python py; do
    "$p" -c "" </dev/null >/dev/null 2>&1 || continue
    PYTHONUTF8=1 "$p" "$@" | tr -d '\r'; return "${PIPESTATUS[0]}"
  done
  return 127
}

lint_one() {
  [ -f "$1" ] || return 0
  case "$1" in
    *.py) have ruff && ruff check "$1" >&2 ;;
    *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs)
      have npx && npx --no-install eslint --version >/dev/null 2>&1 && npx --no-install eslint "$1" >&2 ;;
    *.sh) have shellcheck && shellcheck "$1" >&2 ;;
    *.pl|*.pm) have perl && perl -c "$1" >&2 ;;
  esac
  return 0
}

while IFS= read -r f; do
  [ -n "$f" ] && lint_one "$f"
done < <(run_python -c '
import sys,json,re
try:
    d=json.load(sys.stdin)
except Exception:
    sys.exit(0)
ti=d.get("tool_input") or d.get("input") or {}
ti=ti if isinstance(ti,dict) else {}
ps=[]
for k in ("file_path","path","filePath"):
    v=ti.get(k)
    if isinstance(v,str) and v: ps.append(v)
patch=ti.get("patch")
if isinstance(patch,str):
    ps+=re.findall(r"(?m)^\*\*\* (?:Update|Add) File: (.+)$", patch)
    ps+=re.findall(r"(?m)^\+\+\+ b/(.+)$", patch)
print("\n".join(dict.fromkeys(ps)))
' 2>/dev/null)
exit 0
