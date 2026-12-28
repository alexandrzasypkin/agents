#!/usr/bin/env bash
# docs-frontmatter — PostToolUse hook: NON-BLOCKING check that a doc written under a
# `docs/` tree carries the project-docs frontmatter (type/status/tags/project). Reads the
# tool-call JSON on stdin, inspects changed `docs/**.md` files, warns on stderr, ALWAYS
# exits 0 (a nudge, not a gate — "a rule asks, a hook guarantees" only for hard invariants;
# doc metadata is advisory). Target: frontmatter on every doc + ADR.
[ -n "${AGENTS_DEBUG:-}" ] && set -x   # opt-in trace: AGENTS_DEBUG=1

run_python() {   # Windows: the first Python that RUNS (python3 there may be the Store stub), CR stripped
  case "${OSTYPE:-}" in msys*|cygwin*) ;; *) python3 "$@"; return ;; esac
  local p
  for p in "${AGENTS_PYTHON:-python3}" python3 python py; do
    "$p" -c "" </dev/null >/dev/null 2>&1 || continue
    PYTHONUTF8=1 "$p" "$@" | tr -d '\r'; return "${PIPESTATUS[0]}"
  done
  return 127
}

check_one() {
  f="$1"
  [ -f "$f" ] || return 0
  # only markdown inside a docs/ tree; never the copied library layer
  case "$f" in
    */.agents/*) return 0 ;;
    docs/*.md|*/docs/*.md) : ;;
    *) return 0 ;;
  esac
  # first non-blank line must open a YAML frontmatter block
  first=$(grep -m1 -v '^[[:space:]]*$' "$f" 2>/dev/null)
  if [ "$first" != "---" ]; then
    echo "docs-frontmatter: $f — no YAML frontmatter. Add type/status/tags/project so docs are filterable by metadata (project-docs rule)." >&2
    return 0
  fi
  # extract the block between the first two --- fences and check the required keys
  block=$(awk '/^---[[:space:]]*$/{ if(!b){b=1;next} else exit } b{print}' "$f")
  missing=""
  for k in type status tags project; do
    printf '%s\n' "$block" | grep -qE "^${k}:" || missing="$missing $k"
  done
  [ -n "$missing" ] && echo "docs-frontmatter: $f — frontmatter missing key(s):$missing (project-docs: type/status/tags/project)." >&2
  return 0
}

while IFS= read -r f; do
  [ -n "$f" ] && check_one "$f"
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
