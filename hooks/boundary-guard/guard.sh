#!/usr/bin/env bash
# boundary-guard — pause writes to boundary-sensitive paths for approval (PreToolUse Write|Edit).
# Role-agnostic: a hook can't see WHICH subagent acts, so it protects PATHS (generated files,
# immutable migrations, server-only dirs), NOT per-role write-zones — those stay the `boundaries`
# rule + lead arbitration. On a match it emits permissionDecision "ask" (approval, not a hard block).
# Config: patterns.conf beside this script, one `<ERE-path><TAB><reason>` per line (blank/# ignored).
# No patterns.conf -> no-op.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; conf="$here/patterns.conf"
[ -f "$conf" ] || exit 0
run_python() {   # Windows: the first Python that RUNS (python3 there may be the Store stub), CR stripped
  case "${OSTYPE:-}" in msys*|cygwin*) ;; *) python3 "$@"; return ;; esac
  local p
  for p in "${AGENTS_PYTHON:-python3}" python3 python py; do
    "$p" -c "" </dev/null >/dev/null 2>&1 || continue
    PYTHONUTF8=1 "$p" "$@" | tr -d '\r'; return "${PIPESTATUS[0]}"
  done
  return 127
}
path="$(run_python -c 'import json,sys;ti=json.load(sys.stdin).get("tool_input",{});print(ti.get("file_path") or ti.get("path") or "")' 2>/dev/null)" || { echo "boundary-guard: no working Python, the guard is OFF" >&2; exit 0; }
[ -n "$path" ] || exit 0
path="${path//\\//}"   # Windows paths: patterns are written with /
while IFS=$'\t' read -r pat reason; do
  case "$pat" in ''|\#*) continue;; esac
  if printf '%s' "$path" | grep -qE "$pat"; then
    # --deny: hard block (exit 2) for an agent that ignores "ask" (kimi — measured; like opencode).
    if [ "${1:-}" = --deny ]; then echo "boundary-guard: ${reason:-boundary-sensitive path}" >&2; exit 2; fi
    printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"boundary-guard: %s"}}\n' "${reason:-boundary-sensitive path}"
    exit 0
  fi
done < "$conf"
exit 0
