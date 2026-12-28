#!/usr/bin/env bash
# secrets-guard — PreToolUse hook. GOAL: a secret VALUE must never reach the chat/transcript.
# It is NOT a blanket ban on touching secret files — the `secrets` rule explicitly sanctions using a
# value through a PIPE (`grep ^KEY= .dev.vars | cut -d= -f2- | <consumer>`), and `cf-secrets` is built
# on it. So this blocks only what would surface the value:
#   DENY  - Read/Write/Edit tool on a secret file (Read returns content; Write/Edit carries the value)
#   DENY  - a Bash command whose STDOUT would carry the content (bare `cat/head/tail/grep .env`,
#           or a pipeline ending in a printer)
#   ALLOW - the pipeline/redirect pattern (value flows into a consumer or a file, never to stdout)
#   ALLOW - metadata-only ops that never print content (ls, stat, test, wc, cp, mv, rm, chmod, git, shred)
#   ALLOW - one call of the secret-handoff skill from the library in the home folder, alone on the line
# Every command of a chain (; && || & newline) is judged on its own: `ls .env; cat .env` is a DENY.
# Mode: --claude (exit 2 + stderr) | --codex (JSON permissionDecision deny).
# *.example/.sample/.template are always allowed (templates). python3 absent -> fail-open.
[ -n "${AGENTS_DEBUG:-}" ] && set -x   # opt-in trace: AGENTS_DEBUG=1
mode="${1:---claude}"
run_python() {   # Windows: the first Python that RUNS (python3 there may be the Store stub), CR stripped
  case "${OSTYPE:-}" in msys*|cygwin*) ;; *) python3 "$@"; return ;; esac
  local p
  for p in "${AGENTS_PYTHON:-python3}" python3 python py; do
    "$p" -c "" </dev/null >/dev/null 2>&1 || continue
    PYTHONUTF8=1 "$p" "$@" | tr -d '\r'; return "${PIPESTATUS[0]}"
  done
  return 127
}
# shellcheck disable=SC2016  # the python body is intentionally single-quoted — bash must NOT expand $1/$2 etc.
verdict="$(run_python -c '
import sys, json, re, os
try:
    d = json.load(sys.stdin)
except Exception:
    print("ALLOW"); sys.exit(0)
ti = d.get("tool_input") or d.get("input") or {}
ti = ti if isinstance(ti, dict) else {}
fp    = str(ti.get("file_path") or ti.get("path") or ti.get("filePath") or "")
cmd   = str(ti.get("command") or "")
patch = str(ti.get("patch") or "")

SAFE = ("example", "sample", "template")
def part(p):
    if p in (".secrets", ".agents-secrets", ".dev.vars", ".env"): return True
    if p.endswith(".pem"): return True
    if p.startswith(("id_rsa", "id_ed25519")): return True
    return p.startswith(".env.") and p.rsplit(".", 1)[-1] not in SAFE
def secret(name):
    # every part of the path: .secrets/token is as secret as .secrets
    parts = [p.lower() for p in re.split(r"[/\\]+", name) if p]
    if not parts or parts[-1].rsplit(".", 1)[-1] in SAFE: return False
    return any(part(p) for p in parts)
def has_secret(text):
    return any(secret(t) for t in re.findall(r"[\w./\\-]+", text))

# 1) File tools on a secret file: Read leaks the content, Write/Edit carries the value. Hard deny.
if (fp and secret(fp)) or (patch and has_secret(patch)):
    print("DENY_FILE"); sys.exit(0)

# 2) Shell: block only when the secret content would land on STDOUT (-> transcript).
def handoff(cmd):
    # The secret-handoff skill moves a value file to file and never prints it. Only the launcher of the
    # library in the home folder, one call, no character that could chain or substitute another command.
    m = re.fullmatch(r"\s*bash[ \t]+([^\s\";|&`$<>()]+)[ \t]+(?:put|take|drop|list)(?:[ \t]+[^;|&`$<>()\r\n]*)?", cmd)
    if not m: return False
    want = os.path.expanduser("~/.agents/skills/secret-handoff/handoff.sh")
    return os.path.realpath(os.path.expanduser(m.group(1))) == os.path.realpath(want)

def segments(cmd):
    # Text fed to `cat` by a quoted heredoc is data (a commit message, a doc), not commands.
    cmd = re.sub(r"(\bcat\b[^\n|;&]*)<<-?[ \t]*[\x27\"](\w+)[\x27\"]([^\n|;&]*)\n.*?\n[ \t]*\2\b", r"\1\3", cmd, flags=re.S)
    out, cur, q, i = [], "", "", 0
    while i < len(cmd):
        c = cmd[i]
        if c == "\\" and q != "\x27":
            cur += cmd[i:i+2]; i += 2; continue
        if q:
            if c == q: q = ""
        elif c in "\"\x27": q = c
        elif c in ";\n" or cmd[i:i+2] in ("&&", "||") or (c == "&" and cmd[i-1:i] not in (">", "<", "|") and cmd[i+1:i+2] != ">"):
            out.append(cur); cur = ""; i += 2 if cmd[i:i+2] in ("&&", "||") else 1; continue
        cur += c; i += 1
    return out + [cur]

META = r"^(sudo\s+)?(ls|stat|test|\[|wc|du|find|chmod|chown|cp|mv|rm|touch|mkdir|shred|git)(?![\w-])"
# Provably non-printing final stages -> ALLOW: exit-code/count only, or key NAMES only (never
# values). FAIL-CLOSED: a near-miss variant (cut -f1,2 / -f2- / awk $2 / grep without -q|-c)
# does NOT match and falls through to DENY. Deliberately not "ask": approving such a command
# runs it, and its stdout is already in the transcript — the leak would be irreversible.
SAFE_FINAL = (r"^(sudo\s+)?(grep\s+-\w*[qc]\w*\s"
              r"|cut\s+-d=\s+-f1(\s|$)"
              r"|awk\s+-F=\s*[^{]*\{\s*print\s+\$1\s*\})")
# anything that echoes its input onward (incl. text filters) would surface the value
PRINTER = (r"^(sudo\s+)?(cat|head|tail|less|more|bat|xxd|od|strings|nl|tac|tee|echo|printf"
           r"|grep|egrep|fgrep|rg|sed|awk|cut|tr|sort|uniq|rev|fold|paste|column|jq|yq|base64)\b")
def prints(seg):
    seg = re.sub(r"^\s*((if|then|elif|else|do|while|until|!|\{|\()\s*(?=[\s\w\[.]))*", "", seg).strip()
    if re.match(META, seg): return False            # never prints file content
    last = seg.split("|")[-1].strip(" &\t")         # only the FINAL stage reaches stdout
    if re.match(SAFE_FINAL, last): return False
    # stdout sent to a file; `2>file`, `2>&1` and /dev/stdout|stderr|tty do not take it off the screen
    out = re.sub(r"\d*>&\s*[\d-]+|(?<!\d)[2-9]>>?\s*\S+", " ", last)
    if re.search(r">\s*(?!\s|/dev/(stdout|stderr|tty|fd)|/proc/)", out): return False
    return not ("|" in seg and not re.match(PRINTER, last))   # a pipeline ending in a consumer is fine

if cmd and not handoff(cmd) and any(has_secret(x) and prints(x) for x in segments(cmd)):
    print("DENY_STDOUT"); sys.exit(0)

print("ALLOW")
' 2>/dev/null)"
[ -n "$verdict" ] || echo "secrets-guard: no working Python, the guard is OFF" >&2

case "$verdict" in
  DENY_FILE)   msg="secrets-guard: a secret file may not be opened/written with a file tool (the value would enter the transcript). Use it through a pipe instead: grep '^KEY=' <file> | cut -d= -f2- | <consumer>. See the secrets rule." ;;
  DENY_STDOUT) msg="secrets-guard: that command would print a secret value to stdout (i.e. into the chat). Pipe it into a consumer or redirect it to a file: grep '^KEY=' <file> | cut -d= -f2- | <consumer>. See the secrets rule." ;;
  *) exit 0 ;;
esac

case "$mode" in
  --codex) printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$msg" ;;
  *)       printf '%s\n' "$msg" >&2; exit 2 ;;
esac
exit 0
