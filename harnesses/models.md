# Model tiers by harness

Canon artifacts (rules, skills, agents) name a **tier** and an **effort**, never a model or a version.
This file is the one place that says which model *line* each harness offers for each tier. It is a
**recommendation**; what actually runs behind a tier is the owner's config (see Ownership below).

## Tiers

| tier | use |
|---|---|
| junior | search, bulk and cheap work |
| middle | the main working agent; consultations |
| senior | adviser; review of a change (always at `high` effort) |

The effort is set per role (a pair "tier + effort"), and must be one the model lists in its catalog.

## Lines per harness

Lines only — version numbers drift and are read from the harness's own catalog.

| harness | junior | middle | senior | notes |
|---|---|---|---|---|
| `claude-code` | sonnet | opus | fable | alias → model resolved by the harness; `haiku` is a lighter slot below junior (used by `searcher`) |
| `codex` | luna | sol | astra | `terra` is a modality specialization (vision, computer use), not a tier — pick it by capability |
| `qwen` models via `claude-code` (Token Plan) | qwen3.8-flash | qwen3.8-max | qwen4-max | slots are set in the launch wrapper, not in the central config |
| `kimi-code`, `opencode`, `qwen-code`, `dsh` | not measured | | | add a row only after measuring the harness's own catalog |

Sources for the codex lines: OpenAI Codex models page (Astra: hardest end-to-end work; Sol: everyday
coding; Luna: high-volume structured tasks). Claude lines follow `provider_alias_targets` in the catalog.

## Where each harness keeps its own catalog (capabilities, effort levels)

| harness | catalog | key fields |
|---|---|---|
| `claude-code` | `~/.claude/cache/model-catalog/*-cc.json` | `provider_alias_targets`, `runtime.effort_levels`, `runtime.max_input_tokens`, `capabilities` |
| `codex` | `~/.codex/models_cache.json` | `visibility`, `supported_reasoning_levels`, `input_modalities`, `context_window` |
| `qwen` (Token Plan) | `~/.qwen/settings.json` → `providers.*.models` | kept by the owner by hand; an empty field means unknown, not unsupported |

A gateway endpoint may list its own models (`CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY`); prefer the
harness's own discovery to a hand-copied list where it exists.

## How an agent resolves a role

1. Take the role's tier and effort (e.g. review of a change = senior + `high`).
2. Look the tier up in the **owner's config first** (the slot as the owner mapped it); if the owner did
   not map it, use the line in the table above.
3. Confirm in that harness's catalog that the model exists for this account and lists the needed effort
   (and any needed capability, e.g. image input).
4. If it does not hold, use the nearest permitted option and **say which one ran** (in the PR for a
   review). Never degrade silently.

## Checking and updating (propose, never write)

At init and refresh, for each installed harness: read its catalog and confirm that the lines in the table
still exist, are listed for this account, and offer the efforts the roles need. On a mismatch, **propose**
the change to the owner — either to this file or to the owner's own config.

## Ownership

| what | owner |
|---|---|
| tiers, roles, this table | canon (`~/.agents`) |
| slot → model mapping, endpoints, keys, context size, anything for a non-native model | the owner: the harness's central config for native models, a launch wrapper for foreign ones |

An agent never edits the owner's harness config or wrapper: they hold keys and personal choices. Settings
that apply only to a foreign model (endpoint, per-model effort, model picker lists) stay in that model's
launch wrapper, not in the central config.
