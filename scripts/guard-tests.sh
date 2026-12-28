#!/usr/bin/env bash
# guard-tests — regression + parity tests for the canon hooks. Turns "we checked it once"
# (REGISTRY) into "it is checked": a guard that silently stops firing now fails this suite.
#   PARITY    : every agent-PreToolUse guard (one with >=1 format dispatcher) has ALL FOUR
#               (claude.json / codex.toml / opencode.ts / kimi.toml). Catches the D1 defect class
#               "wired for one agent, not another". git-* git-hook artifacts are exempt (no dispatchers).
#   REGRESSION: each covered guard gets a POSITIVE (must block) and NEGATIVE (must allow) case,
#               in its native mode. Expected ∈ block2 (exit 2) | blockask (ask JSON) | allow (exit 0, silent).
# Usage: guard-tests.sh [library-dir].  Exit 0 = all pass, 1 = failures.

set -uo pipefail
LIB="${1:-$HOME/.agents}"
H="$LIB/hooks"
pass=0; fail=0
FMT=(claude.json codex.toml opencode.ts kimi.toml)

red() { printf '  [FAIL] %s\n' "$1"; fail=$((fail+1)); }
ok()  { pass=$((pass+1)); }

echo "== guard-tests: $LIB =="

# ---------- PARITY ----------
echo "-- parity (4-format dispatchers) --"
for d in "$H"/*/; do
  g="$(basename "$d")"
  present=(); for f in "${FMT[@]}"; do [ -f "$d$f" ] && present+=("$f"); done
  [ "${#present[@]}" -eq 0 ] && continue            # not an agent-hook (e.g. git-quality-gate) — exempt
  missing=(); for f in "${FMT[@]}"; do [ -f "$d$f" ] || missing+=("$f"); done
  if [ "${#missing[@]}" -ne 0 ]; then red "$g missing dispatcher(s): ${missing[*]}"; else ok; fi
done

# ---------- REGRESSION ----------
# run <label> <guard.sh> <mode-args csv|-> <expected> <payload-json>
run() {
  local label="$1" script="$2" margs="$3" expect="$4" payload="$5"
  [ -f "$script" ] || { red "$label: no $script"; return; }
  local args=(); [ "$margs" != "-" ] && IFS=',' read -r -a args <<< "$margs"
  local out rc
  out="$(printf '%s' "$payload" | bash "$script" "${args[@]}" 2>/dev/null)"; rc=$?
  case "$expect" in
    block2)
      if [ "$rc" -eq 2 ]; then ok; else red "$label: expected exit 2, got rc=$rc"; fi ;;
    blockask)
      if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q '"permissionDecision":"ask"'; then
        ok; else red "$label: expected ask-JSON (rc0), got rc=$rc out='${out:0:40}'"; fi ;;
    allow)
      if [ "$rc" -eq 0 ] && [ -z "$out" ]; then
        ok; else red "$label: expected allow (rc0, silent), got rc=$rc out='${out:0:40}'"; fi ;;
  esac
}

HOMEDIR="$HOME"
echo "-- baseline-guard --"
run "baseline block(ask)"  "$H/baseline-guard/guard.sh" -        blockask "{\"tool_name\":\"write\",\"tool_input\":{\"file_path\":\"$HOMEDIR/.agents/rules/x.md\"}}"
run "baseline block(deny)"  "$H/baseline-guard/guard.sh" --deny   block2   "{\"tool_name\":\"write\",\"tool_input\":{\"file_path\":\"$HOMEDIR/.agents/rules/x.md\"}}"
run "baseline allow"        "$H/baseline-guard/guard.sh" -        allow    "{\"tool_name\":\"write\",\"tool_input\":{\"file_path\":\"/tmp/x.md\"}}"

echo "-- no-git-add-all --"
run "addall block -A"       "$H/no-git-add-all/guard.sh" --claude block2   '{"tool_name":"Bash","tool_input":{"command":"git add -A"}}'
run "addall block no-verify" "$H/no-git-add-all/guard.sh" --claude block2  '{"tool_name":"Bash","tool_input":{"command":"git commit --no-verify -m x"}}'
run "addall allow explicit" "$H/no-git-add-all/guard.sh" --claude allow    '{"tool_name":"Bash","tool_input":{"command":"git add path/a.txt path/b.txt"}}'

echo "-- secrets-guard --"
run "secrets block cat"     "$H/secrets-guard/guard.sh" --claude block2    '{"tool_name":"Bash","tool_input":{"command":"cat .env"}}'
run "secrets block read"    "$H/secrets-guard/guard.sh" --claude block2    '{"tool_name":"Read","tool_input":{"file_path":".env"}}'
run "secrets allow ls"      "$H/secrets-guard/guard.sh" --claude allow     '{"tool_name":"Bash","tool_input":{"command":"ls -la .env"}}'
run "secrets allow pipe"    "$H/secrets-guard/guard.sh" --claude allow     '{"tool_name":"Bash","tool_input":{"command":"grep ^KEY= .env | cut -d= -f2- | wrangler secret put X"}}'
run "secrets block in folder" "$H/secrets-guard/guard.sh" --claude block2 '{"tool_name":"Read","tool_input":{"file_path":"/x/.secrets/token"}}'
run "secrets block chain" "$H/secrets-guard/guard.sh" --claude block2 '{"tool_name":"Bash","tool_input":{"command":"ls .env; cat .env"}}'
run "secrets block 2>" "$H/secrets-guard/guard.sh" --claude block2 '{"tool_name":"Bash","tool_input":{"command":"cat .env 2>/dev/null"}}'
run "secrets block handoff chain" "$H/secrets-guard/guard.sh" --claude block2 '{"tool_name":"Bash","tool_input":{"command":"bash ~/.agents/skills/secret-handoff/handoff.sh list; cat .env"}}'
run "secrets allow redirect" "$H/secrets-guard/guard.sh" --claude allow '{"tool_name":"Bash","tool_input":{"command":"grep ^KEY= .env > /tmp/x"}}'
run "secrets allow chain" "$H/secrets-guard/guard.sh" --claude allow '{"tool_name":"Bash","tool_input":{"command":"chmod 600 .env && git status"}}'

echo "---"
echo "pass=$pass fail=$fail"
[ "$fail" -eq 0 ] || exit 1
