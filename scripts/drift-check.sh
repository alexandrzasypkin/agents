#!/usr/bin/env bash
# drift-check — compare a project's canon lock to the live library HEAD and report drift.
# Law-2 TRIGGER: it supplies no judgment, it guarantees you LOOK at what the library gained/changed
# in THIS project's chain before trusting the deployed copies. Read-only; never writes.
# Only what concerns THIS project counts: a library commit that touches none of its chain is not drift.
#
# Usage: drift-check.sh [--brief] [project-dir]   (default: the git root of cwd)
#   --brief  one line when there is drift, silence otherwise (session start, commit gate) — any harness
# Env:   AGENTS_HOME  (library root; default ~/.agents)
# Exit:  0 = no drift · 1 = drift found (report above) · 2 = can't run (not a bootstrapped project / no library)

set -uo pipefail
brief=0; [ "${1:-}" = --brief ] && { brief=1; shift; }
LIB="${AGENTS_HOME:-$HOME/.agents}"
PROJ="${1:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
lockf="$PROJ/.agents/generated/.agents.lock.yaml"
map="$LIB/map.yaml"
pmap="$PROJ/.agents/map.yaml"

err() { [ "$brief" = 1 ] || printf 'drift-check: %s\n' "$1" >&2; }
say() { [ "$brief" = 1 ] || printf '%b\n' "$1"; }
count() { printf '%b' "$1" | grep -c '[^[:space:]]'; }

[ -f "$lockf" ] || { err "no lock at $lockf — not a bootstrapped project"; exit 2; }
[ -d "$LIB/.git" ] || { err "library $LIB is not a git repo"; exit 2; }

LOCK="$(grep -E '^commit:' "$lockf" | grep -oiE '[0-9a-f]{7,40}' | head -1)"
if [ -z "$LOCK" ] || ! git -C "$LIB" cat-file -e "${LOCK}^{commit}" 2>/dev/null; then
  # Built from another copy of the library (another machine, a rewritten history): no merge base here.
  src="$(sed -n 's/^source:[[:space:]]*//p' "$lockf" | head -1)"
  n=0
  while IFS= read -r f; do
    [ -f "$PROJ/.agents/$f" ] && ! cmp -s "$PROJ/.agents/$f" "$LIB/$f" && n=$((n+1))
  done < <(git -C "$LIB" ls-files -- rules skills agents hooks templates)
  if [ "$brief" = 1 ]; then echo "drift-check: this project was built from another copy of the library ($src); $n files differ — refresh needs a manual reconcile"
  else
    echo "[NO BASE] lock commit '${LOCK:-none}' is not in the history of $LIB (source: ${src:-unknown}); $n deployed files differ"
    echo "-> 3-way merge is impossible: manual reconcile, see bootstrap.md. Another machine still works on this project -> ask the owner first"
  fi
  exit 1
fi

ahead="$(git -C "$LIB" rev-list --count "${LOCK}..HEAD" 2>/dev/null)"
lock_ct="$(git -C "$LIB" show -s --format=%ct "$LOCK" 2>/dev/null)"
head_ct="$(git -C "$LIB" show -s --format=%ct HEAD 2>/dev/null)"
days=$(( (head_ct - lock_ct) / 86400 ))

drift=0
say "== drift-check: $(basename "$PROJ") =="
say "lock $LOCK ($(git -C "$LIB" show -s --format=%cs "$LOCK"))  ->  HEAD $(git -C "$LIB" rev-parse --short HEAD) ($(git -C "$LIB" show -s --format=%cs HEAD))"
say "library is $ahead commits / $days days ahead of this project's lock"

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
  say "[LOST] base rules upstream but MISSING locally:$missing_rules"; drift=1
fi

# (2) base rule HOOKS wired upstream but not wired in the project map (e.g. git-discipline -> no-git-add-all)
unwired=""
if [ -f "$pmap" ]; then
  while IFS= read -r r; do
    [ -n "$r" ] || continue
    hooks="$(grep -E "^[[:space:]]*$r:" "$map" | grep -oE 'hooks:[[:space:]]*\[[^]]*\]' | grep -oE '\[[^]]*\]' | tr -d '[]' | tr ',' '\n' | tr -d ' ')"
    while IFS= read -r h; do
      [ -n "$h" ] || continue
      grep -q "$h" "$pmap" || unwired="$unwired $r:$h"
    done <<< "$hooks"
  done <<< "$base_rules"
  [ -n "$unwired" ] && { say "[UNWIRED] base rule hooks not wired in project map.yaml:$unwired"; drift=1; }
fi

# (3) library files in THIS project's deployed set that changed since the lock (refresh candidates);
#     a copy that already equals the library is not a candidate
refresh=""
while IFS= read -r f; do
  [ -n "$f" ] || continue
  [ -e "$PROJ/.agents/$f" ] && ! cmp -s "$PROJ/.agents/$f" "$LIB/$f" && refresh="$refresh  $f\n"
done < <(git -C "$LIB" diff --name-only "${LOCK}..HEAD" -- rules skills agents hooks templates runbooks 2>/dev/null)
if [ -n "$refresh" ]; then
  say "[REFRESH] deployed copies changed upstream since lock:\n$refresh"; drift=1
fi

# (4) what the chain GAINED since the lock: a skill/agent/hook attached to a rule the project has, or a rule
#     added to one of its domains. Things already offered at the lock and not taken are not repeated.
links() {   # map.yaml on stdin -> "rule <r> <kind>/<item>" and "domain <d> <rule>"
  awk '
    /^types:/ {sec="types"; next} /^rules:/ {sec="rules"; next} /^[a-z]/ {sec=""}
    { sub(/[[:space:]]#.*/, "") }
    sec=="rules" && /^  [a-z0-9-]+:/ { r=$1; sub(/:.*/, "", r) }
    sec=="rules" && r!="" { s=$0; while (match(s, /(skills|agents|hooks):[[:space:]]*\[[^]]*\]/)) {
        t=substr(s, RSTART, RLENGTH); s=substr(s, RSTART+RLENGTH); k=t; sub(/:.*/, "", k); sub(/^[^[]*\[/, "", t); sub(/\]$/, "", t)
        n=split(t, a, /[[:space:]]*,[[:space:]]*/); for (i=1;i<=n;i++) if (a[i]!="") print "rule", r, k "/" a[i] } }
    sec=="types" && /^  [a-z0-9-]+:/ { d=$1; sub(/:.*/, "", d); t=$0; if (sub(/^[^[]*\[/, "", t)) { sub(/\].*/, "", t)
        n=split(t, a, /[[:space:]]*,[[:space:]]*/); for (i=1;i<=n;i++) if (a[i]!="") print "domain", d, a[i] } }'
}
domains=" $(grep -E '^domains:' "$lockf" | grep -oE '\[[^]]*\]' | tr -d '[]' | tr ',' ' ' | tr -s ' ') "
before="$(git -C "$LIB" show "$LOCK:map.yaml" 2>/dev/null | links)"$'\n'
gained=""
while read -r kind owner item; do
  [ -n "$item" ] || continue
  if [ "$kind" = rule ]; then
    [ -f "$PROJ/.agents/rules/$owner.md" ] || continue
    [ -e "$PROJ/.agents/$item" ] || [ -e "$PROJ/.agents/$item.md" ] && continue
    case "$before" in *" $item"$'\n'*) continue ;; esac
    line="  $item (rule $owner)\n"
  else
    case "$domains" in *" $owner "*) ;; *) continue ;; esac
    [ -f "$PROJ/.agents/rules/$item.md" ] && continue
    grep -qE "^domain [a-z0-9-]+ $item\$" <<< "$before" && continue
    line="  rules/$item (domain $owner)\n"
  fi
  case "$gained" in *"$line"*) ;; *) gained="$gained$line" ;; esac
done < <(links < "$map")
if [ -n "$gained" ]; then
  say "[NEW] added to this project's chain since lock, not deployed:\n$gained"; drift=1
fi

if [ "$drift" -eq 0 ]; then say "no drift — the library changed nothing in this project's chain"; exit 0; fi
if [ "$brief" = 1 ]; then
  echo "drift-check: the library moved ahead ($days days): $(count "$refresh") files changed, $(count "$gained") new, $(wc -w <<< "$missing_rules$unwired" | tr -d ' ') base items missing — refresh?"
else echo "-> refresh this project (3-way merge on the lock commit); see bootstrap.md"; fi
exit 1
