---
name: code-review
description: Code review protocol — gates first, trace to task, severity-tagged feedback. Apply when reviewing a diff or PR.
---

# code-review

The review side of `proof-loop` (independent verification, not self-certification).

## Before review
- Pull the change locally (or open the PR). Run the quality gates (`quality-*`): lint / typecheck / build.
- If a gate fails — that is already a blocker; stop there.

## What to check
1. **Fit to task** — every changed line traces to a task item; stray edits → ask "why this?".
2. **Security** — secrets, input validation, auth guards on protected routes (see `secrets`).
3. **Edge-compat** — no Node APIs in runtime code, where the project targets CF Workers (see `edge-compat`).
4. **Schema/migrations** — a schema change is a new migration, not an edit to a committed one.
5. **Tests** — coverage matches the change, by the project's standard.
6. **The project's own rules** — boundaries, conventions, ownership.
7. **In a shared repo, review is MUTUAL** — if you request acceptance on your PRs/MRs you owe the same on
   the other side's; enumerate inbound reviews, don't demand one-way (see `repo-collaboration`).
8. **No frozen sources** — user-facing text as a literal in code instead of the locale/content layer, or
   data/config with an authoritative source (an API, a table) inlined; a new case should be a data/config
   change, not a code edit + redeploy (see `no-hardcode`, `i18n`).

## Reviewing a change you authored
Self-review is not review (see `proof-loop`). Hand the diff to an independent reviewer:
- **Who:** a harness of a *different model family* than yours, **read-only**, on that harness's top
  model tier at `high` effort (consult procedure: `codex-consult` / `kimi-consult`). If no such
  harness is available, use a fresh session of your own family and mark the PR "intra-family review".
  If the top tier or `high` is unavailable, say which fallback ran — do not downgrade silently.
- **Triage:** verify every finding against the code yourself; fix the confirmed ones. A finding you
  reject needs a one-line reason; a rejected **Critical** is the owner's call, not yours.
- **Re-check:** re-run the review in the **same reviewer session** to confirm the fixes. At most two
  re-runs; if Critical items remain after that, stop and escalate to the owner.
- **Record in the PR description:** each finding as accepted / rejected + reason, the reviewer's
  harness, tier and effort, and the rounds run.
- **An advisor** (a stronger model consulted mid-work, where the harness has one) is an addition on top
  of this review, never a replacement for it.

## Feedback
- **Critical** — blocks merge: security, edge-compat, schema drift, broken build.
- **Warning** — strongly advised: boundary violations, inconsistent shapes, missing auth guard.
- **Info** — style, naming, minor improvements.

Each item is `file:line` + a recommendation. No vague comments.

## After
- Critical → back to the author with a handoff spec.
- Warning / Info → in the review response; merge at the lead's discretion.
