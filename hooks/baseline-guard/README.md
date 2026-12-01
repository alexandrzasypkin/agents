# baseline-guard

A **global** PreToolUse hook: an agent may **read/copy from** `~/.agents` freely (bootstrap
needs that), but **writing** to it needs your explicit approval. On a write the hook returns
`permissionDecision: "ask"`, so the agent surfaces the action and you approve or refuse it
natively in the conversation. No env flags — permission is your spoken yes.

This guards the shared baseline (canon + rules) from silent edits, including the agent
rewriting its own canon. It complements the canon's soft autonomy boundary ("change the
baseline only by agreement") with a hard gate ("a rule asks, a hook guarantees").

## What it blocks
A write/delete whose target resolves under `~/.agents/` — via Edit/Write/MultiEdit/apply_patch,
or a shell command (`rm`/`mv`/`>`/`tee`/`sed -i`/`cp … ~/.agents`, etc.). A project's local
`./.agents/` is NOT affected (only the global library). Reads and `cp ~/.agents/… dest` are free.

## Install — GLOBAL (not per-project)
- **Claude** → merge `claude.json` into `~/.claude/settings.json` (`hooks.PreToolUse`).
- **Codex** → merge `codex.toml` into `~/.codex/config.toml`. It calls `guard.sh --deny`: codex
  AUTO-PROCEEDS on an "ask" verdict in `codex exec` (measured), so it hard-blocks like kimi/opencode.
  Codex pins hooks by trust-hash — run codex once interactively to **re-trust** after install/change, or
  `codex exec` skips the hook (the "installed ≠ firing" class — verify firing, not just install).
- **opencode** → copy `opencode.ts` to `~/.config/opencode/plugin/baseline-guard.ts`
  (opencode has no native "ask" from a plugin, so there it hard-blocks; disable the plugin to
  edit the baseline).
- **kimi** → merge `kimi.toml` into `~/.kimi-code/config.toml` (`[[hooks]]`). kimi ignores
  `permissionDecision: "ask"` and honors only a deny, so the fragment calls `guard.sh --deny`
  (hard block via exit 2) — like opencode. A baseline change is landed from the owner's canon
  session, not a kimi project session.

`guard.sh` is the shared detector (arg `--deny` → hard block for agents that can't "ask").
python3 absent → fail-open (allow).
