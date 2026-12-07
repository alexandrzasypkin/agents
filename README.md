# ~/.agents — agent environment library

A cross-agent environment for Claude, Codex, opencode, and kimi. One choice — the project's
domains — deploys a consistent set of rules, skills, subagents, and hooks into a project; the
agent then self-configures and adapts. `AGENTS.md` is the normative spec (the canon); this
README is the overview.

## Purpose

Stop hand-assembling per-project agent setups. Pick domains at init, and the library deploys
a known set (linters, formatters, git hooks, pipelines, subagents). Two projects that pick the
same domains get the same setup. Existing behavior is captured once and reused, not re-typed.

## Key design: pointer / chain, NOT native menus

Skills, subagents, and rules are NOT loaded through Claude's native menus (`.claude/skills`, `/`
slash-commands, the `.claude/agents` registry). They live in `./.agents/` and are found two ways:

- the **pointer** in the project `AGENTS.md` ("rules/skills/agents → `./.agents/`");
- the **chain** in `map.yaml`: a rule names its skill / subagent / MCP, so a skill is pulled in
  *because its rule is active*, not because it sits in a native menu.

Why: this makes the system identical across Claude / Codex / opencode / kimi and independent of any one
agent's folder conventions. A role is used two ways, **both from `.agents/`**: the main agent
**reads** it and follows it (non-spawned), or — for `delegation` on a large project — a **lead loads
the role from `.agents/agents/` and spawns a subagent** with it (real isolation/parallelism via the
Task/Agent tool; see the `delegation` rule). The only trade vs native menus is the loss of the
`/command` and `subagent_type` shortcuts — not of spawning. `.claude/` stays system-only (settings).

## Project settings: `map.yaml` → native config (hooks, MCP, permissions)

Rules, skills, and subagents are *read* from `.agents/` via the pointer. **Runtime wiring —
hooks, MCP, permissions — is different: each agent loads it natively from its own config file**,
so it can't be read from `.agents/`. `map.yaml` is the single logical source (the WHAT); bootstrap
renders it into each agent's native format (the HOW). The agent never reads `map.yaml`.

- **Declared in `map.yaml` (the chain):** a rule names its hooks/MCP — `secrets: {hooks:
  [secrets-guard]}`, `quality-py: {hooks: [light-lint]}`. Agent-agnostic, one source.
- **Rendered per project, conditionally:** bootstrap writes the wiring into the project's native
  files only for the rules/domains that are active. No secrets/code → those hooks aren't attached.
  Native install writes **only to the project**, never to global settings.
- **Per-agent formats & OS handling** — which file, the exact JSON/TOML/TS shape, the Windows form —
  live in `bootstrap.md` (step 4), not in this overview.
- **Placement rule** — one test, *is it tied to this project's account / resource / repo?* Yes →
  the project layer (project-bound MCP like cloudflare/gsc, project permissions, project hooks).
  The lone universal exception is **`baseline-guard`**: installed globally **by hand**, it guards
  writes to `~/.agents` itself and sits in no chain. Bootstrap never writes global config.
- **Invariant:** only `baseline-guard` is global; everything project-specific renders to the project
  layer, which loads only inside its own folder → no cross-project leakage. A base hook must exit
  cleanly (`exit 0` / no `throw`) when its context doesn't apply.

## Structure

```
~/.agents/
├── AGENTS.md         # canon: the directive + pointer (loaded every session via symlink)
├── bootstrap.md      # init / deploy / refresh procedure (read on trigger, not every session)
├── map.yaml          # the graph: base (always-on) + types (selectable domains) + rule → chain
├── mcp-configs.yaml  # MCP recipes by name (portable; env-specifics resolved at bootstrap)
├── rules/            # reusable rules (the entry points)
├── skills/           # procedures (incl. skill-creator, a library-resident meta-skill)
├── agents/           # subagent definitions (docs, reviewer, searcher, …)
├── templates/        # file templates (skill-skeleton, plan, pdf-style, gitignore)
├── harnesses/        # per-harness reference: model tiers and catalogs; what has got past guards and sandboxes
├── hooks/            # deterministic guardrails (git + agent hooks)
├── runbooks/         # standing operational procedures (deploy, …); copied per project, followed verbatim
└── plans/active|done # plan lifecycle stubs
```

`base` rules apply to every project; `types` are the domains the survey multi-selects. The
final rule set = `base ∪ selected domains`. Library artifacts are **English**; a project's
user-facing and output docs use the audience's language.

## Setup

The canon is attached to each agent by symlink, so it loads every session (even in an empty
folder). After you have `~/.agents` — and whenever you install a new agent — link it:

```bash
ln -sfn ~/.agents/AGENTS.md ~/.codex/AGENTS.md    # Codex reads AGENTS.md
ln -sfn ~/.agents/AGENTS.md ~/.claude/CLAUDE.md   # Claude reads CLAUDE.md (no native AGENTS.md)
```

opencode reads `~/.agents` natively and gets the canon path from each project's `opencode.json`
(written at bootstrap) — no global symlink needed.

kimi also reads `~/.agents/AGENTS.md` and `~/.agents/skills` natively — **do NOT symlink it into
`~/.kimi-code/`** (measured: that loads the canon twice). kimi has no project-level hooks: each hook's
`kimi.toml` is a global dispatcher merged into `~/.kimi-code/config.toml` (see the hook READMEs).

On native Windows the `ln` form works from Git Bash / WSL2. In cmd or PowerShell create the
links directly — needs Developer Mode on (or an elevated shell), the parent dirs must exist,
and the link/target order is the **reverse** of `ln`:

```cmd
mklink "%USERPROFILE%\.codex\AGENTS.md"  "%USERPROFILE%\.agents\AGENTS.md"
mklink "%USERPROFILE%\.claude\CLAUDE.md" "%USERPROFILE%\.agents\AGENTS.md"
```
```powershell
New-Item -ItemType SymbolicLink -Path "$HOME\.codex\AGENTS.md"  -Target "$HOME\.agents\AGENTS.md"
New-Item -ItemType SymbolicLink -Path "$HOME\.claude\CLAUDE.md" -Target "$HOME\.agents\AGENTS.md"
```

**Required — the global `hooks/baseline-guard/` guardrail** makes every write to `~/.agents` need your
explicit approval, so an agent can't silently rewrite the shared baseline that every project copies
from. It is the **one** guardrail bootstrap never installs (bootstrap never writes global config) —
install it once per machine, either way:

- **Automated (opt-in):** `sh runbooks/install.sh --install-baseline-guard` — one-shot
  `curl -fsSL <raw>/install.sh | sh -s -- --install-baseline-guard`; native Windows
  `$env:AGENTS_BASELINE_GUARD=1; irm <raw>/install.ps1 | iex`. Idempotent, per present agent: appends
  the Codex TOML section, merges the Claude JSON hook (skips a malformed file), copies the opencode plugin,
  appends the kimi TOML section (`kimi.toml`, `--deny`) to `~/.kimi-code/config.toml` (both `install.sh` and `install.ps1`).
- **By hand:** merge `hooks/baseline-guard/codex.toml` → `~/.codex/config.toml`,
  `hooks/baseline-guard/claude.json` → `~/.claude/settings.json`, copy `hooks/baseline-guard/opencode.ts`
  → `~/.config/opencode/plugins/` + register in `opencode.jsonc` `"plugins"`, merge `hooks/baseline-guard/kimi.toml` → `~/.kimi-code/config.toml`.

The fragments run a bash script (`bash "…/guard.sh"`); on **native Windows** the hook fires only through
Git Bash (`bash` reachable on PATH), or the agent adapts it to its shell — hooks are POSIX, no per-OS
matrix is shipped (see Guardrails and the canon). Per-project hooks/anchors are created by bootstrap, not here.

### Distribution & integrity

The repo is **public and read-only for consumers** — anyone clones/pulls anonymously over HTTPS with
no key or login; **write stays with the owner machine only** (SSH). A consumer never pushes; a baseline
change found there is relayed to the owner to commit. New machine — the clone IS the bootstrap (the
script lives inside the repo, so fetch the repo first):

```bash
git clone https://github.com/alexandrzasypkin/agents.git ~/.agents && sh ~/.agents/runbooks/install.sh
# or one-shot: curl -fsSL https://raw.githubusercontent.com/alexandrzasypkin/agents/master/runbooks/install.sh | sh
```

`install.sh` then symlinks the canon, reminds about baseline-guard, and prints an integrity report
(on re-runs its clone step becomes a `pull`).

**Per-OS:** on **macOS** everything above works as-is (`sh` / `git` / `curl` / `ln -sfn` are native).
On **Windows via WSL2 or Git Bash** the POSIX script and the `curl | sh` one-shot work unchanged. For
**native Windows** there is a PowerShell counterpart, `runbooks/install.ps1` (same steps, native
symlinks) — its own one-shot:

```powershell
irm https://raw.githubusercontent.com/alexandrzasypkin/agents/master/runbooks/install.ps1 | iex
```

It clones/pulls, creates the two canon symlinks (needs **Developer Mode** on, or an elevated shell —
the script says so if missing), reminds about baseline-guard, and prints the same integrity report.

**On a machine that already has `~/.agents`, the one-shot never overwrites it** — it branches on
`~/.agents/.git`:
- **A git repo tracking this origin, clean tree** → `git pull --ff-only`: fast-forwards, or safely
  **refuses** if the local side diverged (local commits) or the tree is dirty. Refusal changes nothing —
  you reconcile by hand. (`--ff-only` is deliberate: fast-forward or stop, never a blind overwrite or a merge mess.)
- **A hand-installed folder** — either a non-git directory, or a git repo with a *different / no* remote —
  is **not** clobbered: a `pull` there uses *that* folder's own remote (the script's default HTTPS URL is
  used only for a fresh clone, never to re-point an existing repo), and cloning into a non-empty directory
  simply errors out. So a manually-set-up `~/.agents` is left intact; the default remote won't silently replace it.

A **deliberate** clean re-sync (overwrite on purpose) is a manual human step, never something the script does silently:

```bash
mv ~/.agents ~/.agents.old && \
git clone https://github.com/alexandrzasypkin/agents.git ~/.agents && \
sh ~/.agents/runbooks/install.sh
```

Integrity is checked **dynamically**, not against a hardcoded SHA (which moves every commit):
- **SHA + TLS** — the everyday anchor: HTTPS transport is GitHub-authenticated, git objects are hash-verified.
- **Signed snapshot tags** — optional, owner's action: `git tag -s snapshot-<date>` on a milestone, then
  consumers with the owner's public GPG key run `git verify-tag snapshot-<date>`. `install.sh` verifies
  the latest `snapshot-*` tag automatically when it is signed, and falls back to the SHA anchor when it is not.

## How a project is set up (bootstrap)

A fresh agent in an uninitialized folder reads the canon, which points it to `bootstrap.md`, and runs it: survey the
domains → deploy `base ∪ domains` chains into `./.agents/` → write runtime anchors and
deep-merge per-agent hook/MCP configs → `git init` + install git hooks + `.gitignore`. From
then on the project is autonomous; it self-configures (pull / install / adapt) and logs *why*
in `./.agents/REGISTRY.md`.

## Guardrails

**Global — installed by hand, once per machine (bootstrap never writes global config):**
- **baseline-guard**: every write to `~/.agents` needs your explicit approval (native ask);
  reading/copying is free. Protects the shared baseline. The sole global guardrail.

**Per-project — rendered from the `map.yaml` chain into the project at bootstrap.** A project's
hooks come from its active rules (declared per rule in `map.yaml`); the specifics live there and in
the bootstrap step, not in this overview.

**Git — installed unconditionally at bootstrap (into `.git/hooks/`):**
- **git-quality-gate**: mandatory pre-commit/pre-push lint/type/test + an unconditional secret scan.

## Pointers

- The spec: `AGENTS.md`. The graph: `map.yaml`. Why each choice was made: the design docs in
  `~/git/temp_prpomt/` (findings, domains-tools, plan, migration-plan).
- Bootstrap is agent-native — there is deliberately no bootstrap script.
