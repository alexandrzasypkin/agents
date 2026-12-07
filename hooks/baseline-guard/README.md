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
- **dsh** → `dsh.mjs` is one dispatcher for **three** guards (this one, `secrets-guard`, `no-git-add-all`, plus a
  `systemd-run` deny). Add to `~/.dsh/profiles/<profile>/cordis.patch.yml` for EACH profile used (absolute path),
  then restart dsh:
  ```yaml
  - insert:
      - id: agents-guard
        name: /home/<user>/.agents/hooks/baseline-guard/dsh.mjs
  ```
  Deny only (no prompt to stall on). Firing measured on 0.2.2-rc.5 headless with a scripted model; not in
  `canary.sh` yet, so re-verify after a dsh update. Terminal tools and subagents: not measured.
- **opencode (2.x)** → copy `opencode.ts` to `~/.config/opencode/plugins/baseline-guard.ts` (plural dir), list it in
  `~/.config/opencode/opencode.jsonc` `"plugins": ["<abs path>"]`, then `opencode service restart` (the service caches
  plugins). The old 1.x shape (`export const X: Plugin = async () => ({…})` in `plugin/`) is silently ignored —
  "installed ≠ firing". Measured: the GLOBAL `plugins/` dir is also auto-loaded (guard still fired with the config
  entry removed), so the config line is belt-and-braces there; for PROJECT plugins keep registering them.
  2.x shape: `export default { id, setup(ctx){ ctx.tool.hook("execute.before", fn) } }`. The plugin only translates the
  event into the payload `guard.sh` parses (one detector: edit/write/patch AND shell redirects/cp/mv/rm/tee/sed -i)
  and throws on its `--deny` (exit 2). The service's `process.cwd()` is NOT the project → relative paths resolve
  against `ctx.location.directory`. Hard-deny by design (baseline = owner-only). A plugin CAN ask natively
  (`ctx.permission.hook("evaluate", ev)` + `ev.effect="ask"`) — used by `boundary-guard` / `cf-prod-guard`.
- **kimi** → merge `kimi.toml` into `~/.kimi-code/config.toml` (`[[hooks]]`). kimi ignores
  `permissionDecision: "ask"` and honors only a deny, so the fragment calls `guard.sh --deny`
  (hard block via exit 2) — like opencode. A baseline change is landed from the owner's canon
  session, not a kimi project session.

`guard.sh` is the shared detector (arg `--deny` → hard block for agents that can't "ask").
python3 absent → fail-open (allow).
