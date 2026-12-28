# secrets-guard

A PreToolUse agent hook. **Goal: a secret VALUE must never reach the chat/transcript.** It is *not*
a blanket ban on touching secret files — the `secrets` rule explicitly sanctions using a value
**through a pipe**, and `cf-secrets` is built on that. So the guard blocks only what would surface
the value.

Secret files: `.env`, `.env.*` (except `*.example/.sample/.template`), `.dev.vars`, `.secrets`,
`.agents-secrets`, `*.pem`, `id_rsa`/`id_ed25519` — and everything inside a folder of such a name (`.secrets/token`).

## What is blocked vs allowed

| | |
|---|---|
| **DENY** — `Read`/`Write`/`Edit` tool on a secret file | Read returns the content into the transcript; Write/Edit carries the value in the tool call. |
| **DENY** — a shell command whose **stdout** would carry the content | bare `cat/head/grep/base64 .env`, or a pipeline whose **last** stage is a printer/text-filter (`… \| grep KEY`, `… \| cut -d= -f2-`) — its stdout returns to the agent. |
| **ALLOW** — the sanctioned pipeline | `grep '^KEY=' .dev.vars \| cut -d= -f2- \| <consumer>` — the value flows into a consumer, never to stdout. |
| **ALLOW** — redirect to a file | `… > /tmp/secret_val` (then `shred -u` it). |
| **ALLOW** — metadata-only ops | `ls`, `stat`, `test`, `wc`, `du`, `find`, `cp`, `mv`, `rm`, `chmod`, `git`, `shred` — they never print content. |
| **ALLOW** — templates | `.env.example`, `.sample`, `.template`. |
| **ALLOW** — a provably non-printing final stage | exit-code/count only (`grep -q`, `grep -c`) or key **NAMES** only (`cut -d= -f1`, `awk -F= '{print $1}'`) — checking *which* keys exist never prints a value. |

Only the **final** pipeline stage matters — that is what returns to the agent. Each command of a chain
(`;`, `&&`, `||`, `&`, newline) is judged on its own, so `ls .env; cat .env` is denied. `2>/dev/null`,
`2>&1` and `> /dev/stdout` are not a redirect to a file.

**One exception:** a single call of `~/.agents/skills/secret-handoff/handoff.sh put|take|drop|list …`
(it moves a value file to file, never printing it), with nothing chained to it.

## Why a whitelist, and why not "ask"

The name-listing allowance is a **fail-closed whitelist**: only the exact forms above match. A
near-miss — `cut -d= -f1,2`, `cut -d= -f2-`, `awk '{print $2}'`, `grep` without `-q`/`-c` — does **not**
match and falls through to DENY. Widen it only with a form you can prove prints no value.

An "ask" tier for ambiguous filters was considered and **rejected**. Approving such a command *runs*
it, and its stdout is then already in the transcript — the leak is irreversible, and an approval
prompt on an ambiguous filter is a ~90% leak. A false DENY costs one rephrase; a false ALLOW cannot
be undone. Hence: prove it safe (whitelist) or deny it.

## Per-agent install (bootstrap, step 4)
- **Claude** → merge `claude.json` into `./.claude/settings.json` (`hooks.PreToolUse`) — the COMMITTED
  file, so the hook is git-pinned (`settings.local.json` is gitignored; personal `permissions` go there).
  The command runs `guard.sh --claude` (exit 2 + stderr blocks the call).
- **Codex** → merge `codex.toml` into `./.codex/config.toml`. `guard.sh --codex` returns
  `{"hookSpecificOutput":{...,"permissionDecision":"deny"}}`. Verify the `matcher` tool names
  against your codex version.
- **opencode** → copy `opencode.ts` to `./.opencode/plugins/secrets-guard.ts` AND register it in `opencode.json` `"plugins": ["./.opencode/plugins/secrets-guard.ts"]` (opencode 2.x; an unlisted file is not loaded) (throws to block).

`guard.sh` is the shared detector; the per-agent files only wire it in. python3 absent → fail-open.

## Scope / limits
Path- and command-based, with a heuristic on the final pipeline stage. A secret pasted as a literal
value into a tool arg is not caught here — the `secrets` rule + the git-quality-gate staged-secret
scan cover commits. Also not caught: a path built at run time, a copy under an ordinary name read later,
`find -exec`, `git show`/`git diff` of a tracked secret file.

- **kimi** → merge `kimi.toml` into the GLOBAL `~/.kimi-code/config.toml` (kimi has no project hooks). It is a dispatcher: runs this project's `.agents/hooks/secrets-guard/` copy if present, else no-op. Payload fields `Bash`/`tool_input.command|path` measured on kimi 2.6.2; kimi ignores "ask", so ask-style guards use `--deny`.
