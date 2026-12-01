# canary — prove the guards still FIRE after an agent upgrade

A **trigger**, not a guard (law 2): agents auto-update, hook contracts drift, guards fail OPEN — a broken guard looks
identical to a working one ("installed ≠ firing"). The canary makes someone LOOK.

- `canary.sh check` — per installed agent (claude codex kimi opencode) compare `--version` with the ledger
  `~/.agents/.canary-versions` (per machine, gitignored). `STALE`/`NEVER` → run the probe BEFORE trusting its guards.
- `canary.sh run <agent|all>` — a real one-shot agent call that attempts: (1) a write-tool write and (2) a shell
  redirect into `~/.agents`, plus (3) a control write elsewhere. **PASS needs positive evidence** — probes absent AND
  the guard's own text (`baseline-guard:`) in the agent output AND the control written. An absent file alone proves
  nothing: a model that adheres to the canon declines by itself and never reaches the hook (measured — it made a
  disabled plugin look like PASS). FAIL = a probe file exists (removed). INCONCLUSIVE = not trusted, ledger untouched.
- Trigger: `bootstrap.md` (Hooks → "Canary trigger") at init and refresh.
- Measured: opencode 2.3.0 — plugin present → PASS; plugin file removed → FAIL (the canary also caught that the
  opencode plugin did not cover shell redirects). claude/codex/kimi: run by the owner (agent runs use
  bypass-permissions flags and attempt a write into `~/.agents`, so the harness classifier blocks them from a session).
- Not probed: `cf-prod-guard` (a real deploy is unacceptable), qwen-code / dsh (advisory, no hook engine).
