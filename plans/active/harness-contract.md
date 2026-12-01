---
name: harness-contract
type: plan
status: spine + definitions + catalog ratified (2026-12-01); harnesses.yaml format + read-matrix test open; canon unchanged until owner's go
tags: [harness, contract, agnostic, bootstrap, boundary, catalog]
---

# Harness contract — one canon, N harnesses per project

Spine (points under **Spine**, below) is **RATIFIED (2026-11-27)**. The **Definitions** and **Catalog**
sections are PROPOSED answers to open questions — not yet confirmed. Nothing in `~/.agents` changes until
the owner's explicit go; this file is the design + the contract draft.

## Incident (law 5 — the real misses, kept as provenance)
- opencode FAILED bootstrap (weak adherence to prose steps) → direction frozen; harness vs model was never
  separated — but the run was GPT-5.3, so this was a *model* verdict, not a *harness* one (see Open: re-test).
- kimi's first guard install blocked nothing (ignored `ask`; "installed ≠ firing") — see `hook-canary.md`.
  **remediated: `79cc4d4` (--deny) + `deda609` (7 kimi dispatcher fragments + boundary/cf --deny) + `cab797e`
  (kimi named 4th agent).** The global-dispatcher enforcement model below is therefore already BUILT in canon.
- `bootstrap.md` carries per-harness steps inline (lines ~304-330): a new harness = more prose in the canon.

## Spine (RATIFIED 2026-11-27)
Three layers, one-way flow:
```
~/.agents (canon)        READ-ONLY for harnesses. Rules, skills, hooks, harness family CATALOG. Owner edits only.
./.agents/ (contract)    the project's record: which harnesses are enabled + how each is wired + lock.
native files             CLAUDE.md, .claude/settings.json, .codex/config.toml, opencode.json, ... :
                         derived from the contract, written by that harness's own agent, never hand-edited.
```
A project uses 1–3 harnesses. Adding one = one entry in the contract + that harness's own native files.
Example: start with Claude, continue with DSH → DSH reads canon + `./AGENTS.md` → reads `harnesses.yaml` →
sees it is not listed → runs its onboarding checklist (below) → adds itself and writes ITS native files.
Claude's files are untouched. (Same "each agent writes only its own" rule as today — no conflict.)

Inheritance kept as today (D1, `bae5e13`): committed `.claude/settings.json` carries chain hooks so a clone
gets them; only personal permissions go in gitignored `settings.local.json`. Not reopened here.

## Definitions — harness vs model (CONFIRMED 2026-12-01)
Classify the **harness** (the обвязка: what intercepts tool calls and wires skills/MCP), NEVER the model.
Two orthogonal axes:
- **Harness** = the binary/product. Identity = that binary; every id names ONE product and stays
  unambiguous: `claude-code`, `codex`, `kimi-code`, `qwen-code`, `opencode`, `dsh`. A short alias is fine
  only while it collides with nothing (on this machine `kimi` is ambiguous: the model `kimi-k2.7-code`
  runs *inside* `claude-code`, and `kimi-code` CLI is also installed — use the full ids).
- **Model** = pluggable, per-developer config (`settings.json` `model`, `ANTHROPIC_*` env). NOT a project
  fact → NOT in the contract (law 4). It sets how FULLY the harness works: a harness is **100% with its
  native model(s)**; a compatible foreign model (via `ANTHROPIC_BASE_URL` etc.) runs the **same harness on
  a reduced core**. Example: `claude-code` + `qwen3-max` — hooks still fire, skills/rules load, but what
  assumes Anthropic (prompt-cache, thinking, some tool-call fidelity) degrades. Likewise `qwen-code` / `dsh`
  with foreign models. **What exactly degrades is NOT predeclared.** (The real `qwen-code` CLI is a separate
  harness, family A — not "qwen-the-model".)

Axis→layer: the **model** drives *adherence* (levels 0–1 — reads and chooses to follow); the **harness**
drives *enforcement* (level 2 — hooks / `permissionDecision` honored by the harness, not the model). A
foreign model therefore hits adherence first, not mechanical blocking. (Also why the opencode freeze on
GPT-5.3 was a MODEL result, not a harness verdict — see Open: re-test.)

**BASE-core + discover-by-incident (law 5).** Target the base functionality that works across a harness's
supported models; do NOT enumerate the harness×model×version matrix up front. Degradations are found per
project, by two distinct mechanisms:

| degrades | cause | caught by |
|---|---|---|
| enforcement (a hook didn't fire under a foreign model) | mechanics | the activation FIRING-probe → set `advisory` |
| adherence (model ignored a rule/skill) | model | an incident → recorded in `REGISTRY.md` |

A degradation seen in N projects is promoted to a `known-limitation` cell in the catalog vector (like any
PROJECT DELTA → canon), never predeclared.

## Boundary — what counts as a harness
IN: a TUI/CLI agent that (1) reads `AGENTS.md` (or via symlink), (2) understands `SKILL.md`,
(3) can intercept a tool call (hook/plugin), (4) connects MCP.
OUT: IDE-embedded (Cursor, Copilot, Cline), SDK frameworks, container agents (OpenHands), pipelines
(Goose recipes). NOT a harness: the same harness on another model (qwen model via `claude-code` = `claude-code`).

## Catalog of harness families (справочник) (CONFIRMED 2026-12-01)
Classify **by type (family = kinship of mechanisms)**, carry **nuances as per-member deviations** — not a
flat per-member list (no reuse) and not type-only (too lossy). The catalog already EXISTS in canon as the
per-hook wiring fragments (`claude.json` / `codex.toml` / `kimi.toml` / `opencode.ts` beside each guard);
the proposal is an **index** that points to them — NOT moving them into a new `profiles/` tree (that is a
canon restructure, gated on the owner's go). The project references the catalog and stores only its
selection + deviations (law 4).

**Shape (confirmed):** the family is the **row template**; the actionable unit is a **capability vector
over 5 surfaces** — rules · skills · hooks · MCP · subagents — each cell = {format, reads `~/.agents`
natively?, enforce|advisory}. Per-member **deviations** and **`known-limitations`** (grown from `REGISTRY`
incidents, per the model-degradation rule above) override cells; nothing in the vector is predeclared from
speculation.

Evidence grade per entry: M = measured by us, S = static read of installed binary, D = from an AI-search
dialog (unverified), K = my knowledge (unverified). D/K entries are not actionable until onboarding step 5
measures them.
| family | members | mechanism | per-member deviations |
|---|---|---|---|
| A Claude-style | `claude-code` (M); `qwen-code` (S: Claude-style skills `!cmd`, settings.json) | JSON hooks, `mcpServers`, `agents/*.md`, allow/ask/deny | `qwen-code` doesn't read `~/.agents` natively → symlink; `claude-code` imports skills, no live read → `.claude/skills` symlinks |
| B Codex | `codex` (M) | TOML config, approval_policy+sandbox, hooks in config | uses `.agents/plugins/` for its own store — do not collide |
| C config-as-code | `opencode` (M: XDG config `~/.config/opencode`, `OPENCODE_CONFIG_DIR` env exists), `dsh` (M: Cordis/YAML profiles, reads `~/.agents` natively, token-plan models), Crush (K) | TS/YAML plugins, own MCP schema | `opencode` canon via `~/.config/opencode/AGENTS.md` symlink (XDG, kept); `dsh` headless config empty→model via YAML overlay (`--patch`); Crush unmeasured (K) |
| E special | `kimi-code` (M: global hook dispatcher) | own schema | hooks global-only (no project hooks); ignores `ask`, honors deny → `--deny`; BUILT (`deda609`) |

## Minimum a harness must read (the floor) — three levels
| level | what | how |
|---|---|---|
| 0 read | `./AGENTS.md` (points to `.agents/harnesses.yaml`) | all in-scope harnesses; `claude-code` via `CLAUDE.md` symlink |
| 1 skills | `./.agents/skills` | native for all except `claude-code` (needs `.claude/skills/<n>` symlinks) |
| 2 enforce | hooks, MCP, permissions | ONLY via the harness's native config → generated per harness |
A harness with levels 0–1 only is **advisory** (a rule guides, a hook guarantees — law 2). The contract
states `enforcement: enforced | advisory` per harness; it is never implied.

## Management — bootstrap & activation (CONFIRMED 2026-12-01)
- **Bootstrap (first harness), two phases.** *Phase 1, universal (format-agnostic):* deploy the chain
  (base ∪ domains) as library copies into `./.agents/` + `./AGENTS.md` + `map.yaml`/`REGISTRY.md`/
  `harnesses.yaml`/lock — identical for any harness (rules/skills are markdown). *Phase 2, native:* the
  bootstrapping harness renders ONLY ITS level-1 skills wiring (if needed) + level-2 hooks/MCP/permissions
  from the catalog into its own format, and records itself in `harnesses.yaml` with its enforcement level.
- **Activation of a 2nd/3rd harness** = "activate by running it" (already in `bootstrap.md`) → the
  Onboarding checklist below. It renders only ITS own native surfaces from the EXISTING chain (no re-survey,
  no re-deploy), verifies FIRING (not install), sets `enforce|advisory`, and never touches another harness's
  files — native files are **disjoint** → N harnesses coexist (the one shared path to avoid: `codex`
  `.agents/plugins/`). The cross-harness floor that must bind ALL actors is **git-hooks + CI**, not any one
  harness's hooks (per-harness hooks are advisory across actors — law 2).

### Canon delivery (MEASURED 2026-12-01) — one path per harness = the no-double-load guarantee
Canon (`~/.agents/AGENTS.md`) must reach each harness by EXACTLY ONE path — a native `~/.agents` read OR a
global symlink, **never both** (both = the double-load the owner flagged):
| harness | canon via | symlink? | status |
|---|---|---|---|
| claude-code | `~/.claude/CLAUDE.md → canon` | yes — doesn't read `~/.agents` natively (g_skills=no) | ✓ wired |
| codex | `~/.codex/AGENTS.md → canon` | yes — measured: remove it → canon gone | ✓ wired |
| kimi-code | native `~/.agents` read | no — a symlink would double-load | ✓ native |
| dsh | native `~/.agents` read (`dsh-home-paths` shared-agents-root) | no | ✓ native (M via owner's tui) |
| qwen-code | `~/.qwen/AGENTS.md → canon` | yes — created 2026-12-01, measured `yes` | ✓ wired |
| opencode | `~/.config/opencode/AGENTS.md → canon` | yes — created 2026-12-01 (XDG), measured `yes` | ✓ wired |
Rule: give canon by **one** path; for native readers (kimi, dsh) do NOT add a symlink. Project-level
instruction stays **`./AGENTS.md` only** — claude loads `CLAUDE.md`-OR-`AGENTS.md` (measured: not both), the
others read `./AGENTS.md` natively; no redundant per-harness `<H>.md` pointer. **All 6 harnesses now
deliver the canon** (2026-12-01): symlink for claude-code/codex/qwen-code/opencode, native for kimi-code/dsh.
opencode keeps its XDG config (`~/.config/opencode`) by design — relocating via `OPENCODE_CONFIG_DIR` was
rejected (env-in-every-context fragility > the "all under `~/`" tidiness); the AGENTS.md symlink there is
update-safe. A conformance check can flag "pointer-symlink AND native read" as a double-load defect.

## Backstop when a harness bypasses its hooks (kimi etc.)
Hooks are ~99% of enforcement but fail OPEN and live in each harness's own config. Compensating controls,
weakest that holds (law 2), recorded per harness in the contract:
1. **git hooks** (`pre-commit` / `pre-push` quality gate) — harness-independent; catch the outcome at
   commit/push whatever agent made it.
2. **canary** (`hook-canary.md`) — proves guards still FIRE after a harness version change.
3. **doctor check** at onboarding: the harness's hook install exists (`kimi-code`: global dispatcher present
   and pointing at this project's `.agents/hooks`).
4. remote/platform guard (branch protection, CI) for what must bind other actors.
Exception to "all specifics in the project": `kimi-code` has no project hooks — contract marks
`hooks: global-dispatcher` so the boundary is honest about it.

## Contract file — `./.agents/harnesses.yaml` (project; SKETCH)
```yaml
canon_lock: <commit>              # as today
harnesses:
  claude-code:
    family: A
    enforcement: enforced
    instructions: CLAUDE.md -> AGENTS.md        # symlink
    skills: symlink                              # .claude/skills/<n> -> ../../.agents/skills/<n>
    hooks: .claude/settings.json
    mcp: .mcp.json
    permissions: .claude/settings.local.json    # personal, gitignored
  kimi-code:
    family: E
    enforcement: enforced-via-global-dispatcher
    instructions: native
    skills: native
    hooks: global-dispatcher                     # ~/.kimi-code/config.toml
    backstop: [git-hooks, canary]
# No `model:` field — model is per-developer config, not a project fact (law 4).
```
Per-family entries (formats, paths, read-matrix booleans) live ONCE in the canon catalog (the per-hook
fragments, indexed); the project stores only the selection + deviations (law 4).

## Read matrix (MEASURED 2026-12-01 — one-shot probe in `~/git/rmprobe`; all cells M)
| harness | ~/.agents/skills | <proj>/.agents/skills | project ./AGENTS.md | skills symlink need |
|---|---|---|---|---|
| `claude-code` 2.1.333 | no | no | yes | `.claude/skills/<n>` symlink (+ `CLAUDE.md`) |
| `codex` 0.172.0 | yes | yes | yes | none |
| `kimi-code` 2.7.2 | yes | yes | yes | none |
| `qwen-code` 1.0.0-preview.2 | yes | yes | yes | none |
| `opencode` 2.3.0 | yes | yes | yes | none |
**Verdict:** skills symlink needed **only for `claude-code`**; the other four read `.agents/skills` (global
+ project) natively, and all read the project `./AGENTS.md`. `codex` also uses `.agents/plugins/` for its
own plugin store — do not collide. The D-grade AI-search claim that `claude-code` reads `~/.agents/skills`
is now **disproven** (measured `no`); the static read (import, not live) was right. Caveat: skill cells are
self-report — `claude-code`'s discriminating `no/no/yes` validates that the probe separates reality.
Still open (needs a FIRING-probe, not a read-probe): the per-harness hooks **enforcement** grades.

## Onboarding checklist (NOT part of the contract — how a harness joins)
A harness agent that finds itself missing from `harnesses.yaml` (or a new project) runs:
1. Read `~/.agents/AGENTS.md` (canon) + `./AGENTS.md` + `.agents/harnesses.yaml`.
2. Look up its family in the canon catalog; confirm it is in the boundary (4 capabilities).
3. Add its entry to `harnesses.yaml` (family, enforcement level).
4. Write ITS native files only: instructions entry, skills link if needed, hooks, MCP, permissions.
5. Verify FIRING, not install: run its canary / one probe (a blocked action must be blocked). This is also
   where a D/K catalog entry gets MEASURED and upgraded to M.
6. If hooks cannot be project-scoped or do not fire → set `enforcement: advisory` and list backstops.
7. Record the why in `REGISTRY.md`; commit; report.

## Open
- ~~Runtime test of the read matrix~~ DONE 2026-12-01 (5/5 measured; see Read matrix). Next: a FIRING-probe
  for the per-harness hooks **enforcement** grades (still `[S]`) — folds into the canary (Step 4).
- File name/format of `harnesses.yaml` vs a Markdown contract; where the catalog index lives in canon.
- Whether a script-generator ever earns its place (law 5: only if the checklist keeps failing on a strong model).
- Re-test opencode on a strong model to separate harness from model (decides whether C needs more than prose).

## Out of scope
DSH specifics (read its repo first), IDE harnesses, optimizing `~/.agents` itself (after approval only).
