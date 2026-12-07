# Guard and sandbox limits by harness

A **warning, not a rule**: a hook or a sandbox is not a security boundary. Each row is something that was
actually observed to get through. Re-check after a harness update.

| harness | observed | state (2026-12-07) |
|---|---|---|
| `dsh` 0.2.2-rc.5 | `systemd-run --user` writes outside the sandbox, even in `read-only` | open |
| `dsh` 0.2.2-rc.5 | the sandbox does not restrict reads, network, or the docker socket | open |
| `codex` | in `codex exec` an "ask" proceeded by itself: a write to `~/.agents` landed | guard switched to deny |
| `codex` | `apply_patch` passed around the guard | fixed |
| `codex` | a changed hook is skipped silently until re-trusted | check with the canary |
| `kimi-code` | "ask" is ignored, only a deny is honored | guards use deny |
| `opencode` | the guard plugin missed shell redirects | fixed |
| `dsh` 0.2.2-rc.5 | no agent hooks until the owner installs `hooks/baseline-guard/dsh.mjs` | plugin available, no canary |
| `qwen-code` | no agent hooks wired | git hooks only |

## What follows
- Installed is not firing: after a harness update run `hooks/canary/canary.sh`.
- With a key in the session the agent can do whatever the key can. Narrow the key and keep a rollback.
- Do not trust an irreversible action to a hook: close it on the service side.
