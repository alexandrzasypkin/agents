#!/usr/bin/env bash
# baseline-guard — PreToolUse hook (GLOBAL): a WRITE to the ~/.agents library needs the
# user's explicit approval. Reading/copying FROM ~/.agents is free.
# On a write it returns permissionDecision "ask", so the agent surfaces the action and YOU
# approve or refuse it natively in the conversation. No env flags — permission is your spoken yes.
# Arg `--deny`: hard-block instead (exit 2 + stderr) for an agent that ignores "ask" and honors
# only a deny (kimi — measured; like opencode's plugin, which also cannot "ask").
[ -n "${AGENTS_DEBUG:-}" ] && set -x
run_python() {   # Windows: the first Python that RUNS (python3 there may be the Store stub), CR stripped
  case "${OSTYPE:-}" in msys*|cygwin*) ;; *) python3 "$@"; return ;; esac
  local p
  for p in "${AGENTS_PYTHON:-python3}" python3 python py; do
    "$p" -c "" </dev/null >/dev/null 2>&1 || continue
    PYTHONUTF8=1 "$p" "$@" | tr -d '\r'; return "${PIPESTATUS[0]}"
  done
  return 127
}
# shellcheck disable=SC2016  # the python program is single-quoted on purpose (no shell expansion)
verdict="$(run_python -c '
import sys,json,os,re
HOME=os.path.expanduser("~"); LIB=os.path.realpath(HOME+"/.agents")
try:
    d=json.load(sys.stdin)
except Exception:
    print("ALLOW"); sys.exit(0)
ti=d.get("tool_input") or d.get("input") or {}; ti=ti if isinstance(ti,dict) else {}
tool=(d.get("tool_name") or d.get("tool") or "").lower()
def under_lib(tok):
    s=tok.replace("$HOME",HOME)
    if s.startswith("~"): s=HOME+s[1:]
    p=os.path.realpath(s)
    return p==LIB or p.startswith(LIB+os.sep)
if tool in ("edit","write","apply_patch","create","str_replace_editor","multiedit"):
    for k in ("file_path","path","filePath"):
        v=ti.get(k)
        if isinstance(v,str) and v and under_lib(v): print("ASK"); sys.exit(0)
    # patch text can sit under ANY key (claude: patch; codex apply_patch: command/input …) -> scan every string value
    def strs(o):
        if isinstance(o,str): yield o
        elif isinstance(o,dict):
            for v in o.values(): yield from strs(v)
        elif isinstance(o,list):
            for v in o: yield from strs(v)
    for patch in strs(ti):
        for m in re.findall(r"(?m)^\*\*\* (?:Update|Add|Delete) File: (.+)$",patch)+re.findall(r"(?m)^\*\*\* Move to: (.+)$",patch)+re.findall(r"(?m)^\+\+\+ b/(.+)$",patch):
            if under_lib(m.strip()): print("ASK"); sys.exit(0)
cmd=ti.get("command")
if isinstance(cmd,str) and cmd and LIB in cmd.replace("$HOME",HOME).replace("~",HOME):
    import shlex
    cl=cmd.replace("$HOME",HOME).replace("~",HOME)
    lib=re.escape(LIB)
    if re.search(r">>?\|?\s*[\"\x27]?"+lib,cl): print("ASK"); sys.exit(0)
    DEST={"cp","install","rsync","scp","ln"}            # write = the DESTINATION (last non-flag arg / -t DIR)
    ANYARG={"rm","rmdir","mkdir","touch","tee","truncate","chmod","chown","shred","unlink","mv","mkfifo"}  # any arg under lib is written/removed
    for seg in re.split(r"\n|;|&&|\|\||\||&",cl):
        try: tk=shlex.split(seg)
        except Exception: tk=seg.split()
        while tk and (tk[0] in ("sudo","env","command","nice","time") or re.match(r"\w+=",tk[0])): tk=tk[1:]
        if not tk: continue
        verb=os.path.basename(tk[0]); args=tk[1:]
        paths=[x.split("=",1)[-1] for x in args if x.startswith("-") and "=" in x]   # --target-directory=…
        pos=[x for x in args if not x.startswith("-")]
        if verb in DEST:
            if "-t" in args:
                i=args.index("-t"); paths+=args[i+1:i+2]
            elif pos: paths.append(pos[-1])
        elif verb in ANYARG: paths+=pos
        elif verb in ("sed","perl") and any(re.match(r"-\w*i",x) for x in args): paths+=pos
        elif verb=="dd": paths+=[x[3:] for x in args if x.startswith("of=")]
        if any(under_lib(p) for p in paths if p): print("ASK"); sys.exit(0)
print("ALLOW")
' 2>/dev/null)"
[ -n "$verdict" ] || echo "baseline-guard: no working Python, the guard is OFF" >&2
[ "$verdict" = ASK ] || exit 0
reason="baseline-guard: this writes to the ~/.agents library (the shared baseline). Approve only if you intend a baseline change. Reading/copying FROM it is free."
# --deny: hard block (exit 2 + stderr) for an agent that ignores "ask" (kimi / opencode).
if [ "${1:-}" = --deny ]; then
  printf 'baseline-guard: a write to the ~/.agents baseline is owner-only, not done from a project/agent session. Propose the change; the owner lands it in the canon session. Reading/copying FROM ~/.agents is free.\n' >&2
  exit 2
fi
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s"}}\n' "$reason"
exit 0
