#!/usr/bin/env bash
# drift-check — compare a project's canon lock to the live library HEAD and report drift.
# Law-2 TRIGGER: it supplies no judgment, it guarantees you LOOK at what the library gained/changed
# in THIS project's chain before trusting the deployed copies. Read-only; never writes.
#
# Usage: drift-check.sh [project-dir]   (default: cwd)
# Env:   AGENTS_HOME  (library root; default ~/.agents)
# Exit:  0 = no drift · 1 = drift found (report above) · 2 = can't run (no lock / bad commit)

set -uo pipefail
LIB="${AGENTS_HOME:-$HOME/.agents}"
PROJ="${1:-$PWD}"
lockf="$PROJ/.agents/generated/.agents.lock.yaml"
map="$LIB/map.yaml"
pmap="$PROJ/.agents/map.yaml"

err() { printf 'drift-check: %s\n' "$1" >&2; }

[ -f "$lockf" ] || { err "no lock at $lockf — not a bootstrapped project"; exit 2; }
[ -d "$LIB/.git" ] || { err "library $LIB is not a git repo"; exit 2; }

LOCK="$(grep -E '^commit:' "$lockf" | grep -oiE '[0-9a-f]{7,40}' | head -1)"
[ -n "$LOCK" ] || { err "no commit: in $lockf"; exit 2; }
git -C "$LIB" cat-file -e "${LOCK}^{commit}" 2>/dev/null || { err "lock commit $LOCK not in $LIB history"; exit 2; }

ahead="$(git -C "$LIB" rev-list --count "${LOCK}..HEAD" 2>/dev/null)"
lock_ct="$(git -C "$LIB" show -s --format=%ct "$LOCK" 2>/dev/null)"
head_ct="$(git -C "$LIB" show -s --format=%ct HEAD 2>/dev/null)"
days=$(( (head_ct - lock_ct) / 86400 ))

drift=0
echo "== drift-check: $(basename "$PROJ") =="
echo "lock $LOCK ($(git -C "$LIB" show -s --format=%cs "$LOCK"))  ->  HEAD $(git -C "$LIB" rev-parse --short HEAD) ($(git -C "$LIB" show -s --format=%cs HEAD))"
echo "library is $ahead commits / $days days ahead of this project's lock"
[ "${ahead:-0}" -gt 0 ] && drift=1

# base rules the library declares always-on
base_rules="$(grep -E '^base:' "$map" | grep -oE '\[[^]]*\]' | tr -d '[]' | tr ',' '\n' | tr -d ' ')"

# (1) base RULE files present upstream but absent in the project copy (silent loss, e.g. untrusted-content)
missing_rules=""
while IFS= read -r r; do
  [ -n "$r" ] || continue
  [ -f "$LIB/rules/$r.md" ] || continue           # only rules that really exist upstream
  [ -f "$PROJ/.agents/rules/$r.md" ] || missing_rules="$missing_rules $r"
done <<< "$base_rules"
if [ -n "$missing_rules" ]; then
  echo "[LOST] base rules upstream but MISSING locally:$missing_rules"; drift=1
fi

# (2) base rule HOOKS wired upstream but not wired in the project map (e.g. git-discipline -> no-git-add-all)
if [ -f "$pmap" ]; then
  unwired=""
  while IFS= read -r r; do
    [ -n "$r" ] || continue
    hooks="$(grep -E "^[[:space:]]*$r:" "$map" | grep -oE 'hooks:[[:space:]]*\[[^]]*\]' | grep -oE '\[[^]]*\]' | tr -d '[]' | tr ',' '\n' | tr -d ' ')"
    while IFS= read -r h; do
      [ -n "$h" ] || continue
      grep -q "$h" "$pmap" || unwired="$unwired $r:$h"
    done <<< "$hooks"
  done <<< "$base_rules"
  [ -n "$unwired" ] && { echo "[UNWIRED] base rule hooks not wired in project map.yaml:$unwired"; drift=1; }
fi

# (3) library files in THIS project's deployed set that changed since the lock (refresh candidates)
changed="$(git -C "$LIB" diff --name-only "${LOCK}..HEAD" -- rules skills agents hooks templates runbooks map.yaml mcp-configs.yaml 2>/dev/null)"
refresh=""
while IFS= read -r f; do
  [ -n "$f" ] || continue
  [ -e "$PROJ/.agents/$f" ] && refresh="$refresh\n  $f"
done <<< "$changed"
if [ -n "$refresh" ]; then
  echo "[REFRESH] deployed copies changed upstream since lock:"; printf "%b\n" "$refresh"; drift=1
fi

if [ "$drift" -eq 0 ]; then echo "no drift — lock is current for this chain"; exit 0; fi
echo "-> refresh this project (3-way merge on the lock commit); see bootstrap.md"
exit 1
