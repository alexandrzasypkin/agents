---
name: browser-use
description: Driving a real browser — which connection (the owner's signed-in Chrome or a separate one), how to act in the owner's tabs, console/result vs UI/user-in-the-loop. Apply before the first browser action of a session; not for headless scraping.
---

# browser-use

Pick the connection, find the tab the task names, then the mode by who must act. (Headless scraping for
research is `search-escalation`.)

## Which browser
Signed-in work goes through the owner's **running Chrome**; everything else through a separate browser. Same
driver (`@playwright/mcp`) and tools everywhere. Recipes: `mcp-configs.yaml`.

| Connection | Reaches | Use for |
|---|---|---|
| `playwright` | a separate browser, signed in nowhere by default | public pages, layout, guest flows, local builds, search level 3, suspicious sites |
| `chrome` (remote debugging) | **every tab of every open profile**, in one list | **all signed-in work** |
| `chrome-ext` (extension + token) | one profile; only the tabs the owner shared and its own | only when the owner asks for it: other tabs must stay out of the agent's sight |

- `chrome`: the owner turns on the toggle in `chrome://inspect/#remote-debugging`; Chrome asks **"Allow" on every
  connection** and does not remember it (measured: Chrome 158, @playwright/mcp 0.0.87). It does not connect →
  say so; do not switch to another connection on your own. `--remote-debugging-port` on the everyday profile
  does not work since Chrome 136.
- `chrome-ext` is **not isolated**: the cookies of the whole profile are readable.
- The shared `:8931` server runs headless: a login in a separate browser needs a headed instance.

## In the owner's Chrome
Browsers and tabs differ every time: keep no list or map. Find only the tabs the task names, by the owner's words,
with the skill `browser-profiles`. Profile named → look only there; not named → in all of them.

| Found | Do |
|---|---|
| one tab | work in it, say where: "work, Stripe" |
| several | show only those, ask which |
| none | ask which profile, open a new tab there |
| tab found, not signed in | the owner signs in |

- Do not list, describe or touch the other tabs. `chrome` answers carry the titles and URLs of ALL tabs into the
  transcript and write their console logs to `./.playwright-mcp/`: keep calls few, never commit that folder.
- Do not reload or navigate away a tab with half-done work; never sign out. Close only the tabs **you** opened.
- Everything here is real: a `fetch` that writes is a real write under the owner's account.

[CRITICAL] **Take no snapshot or screenshot of a login page, or of a page showing a token.** Autofill puts the
saved password into the form and a snapshot prints input values. The owner signs in and says when it is done.

## Console mode — agent drives, the user sees only the result
The agent runs the work through the browser (e.g. `browser_evaluate` with inline JS: fetch
an authed endpoint, read the return value / console). The user sees the outcome, not the steps.

- Use for: authed reads, verification, an action under a session/fingerprint-bound auth.
- Authed/session work goes through the user's **already-logged-in browser**, NOT curl (an
  agent-shell curl fails fingerprint/cookie checks → 401). No secret or token is passed to the agent.

## Economy — read cheap signals first
- Diagnose from **console and network** (`browser_console_messages`, `browser_network_requests`) before any
  image; a screenshot is for layout/visual checks, or as evidence when the `e2e` agent asks for one.
- Prefer `browser_snapshot` (text) over a screenshot to read page state.
- **Never `browser_close` in the owner's Chrome** (`chrome`, `chrome-ext`) or on the shared `:8931` server; close
  your own tab. On that server it once wedged the headless browser
  for all sessions (observed; cause NOT reproduced — a 2-client test on the same version only closed the
  caller's page). If the server is wedged:
  `systemctl --user restart playwright-mcp-shared`, then reconnect; capture
  `journalctl --user -u playwright-mcp-shared` and the exact call first, to find the real cause.
- A `playwright` started per session (stdio) is yours: `browser_close` when the task is done, then check by the
  process list that its Chrome (`ms-playwright/mcp-chrome*`) is gone — a leftover blocks the next session.

## UI mode — agent prepares, the user commits
A visible browser; the agent acts on the page like a user.

- The agent **fills form fields from prepared data** (the tedious part).
- [CRITICAL] **Passwords and secrets: the user types them.** The agent never enters or reads a password.
- The agent fills, then **waits** — the **user clicks submit / the final button**. The agent
  does not commit a consequential action itself (submit, pay, delete, deploy); it stages it
  and hands the click to the user. **Exception: a test user** — see "Testing under roles".

## Testing under roles
The `e2e` agent tests in **any open browsers with an active session**, through `chrome`; without a sign-in, in
`playwright`.

1. **Assign roles for this test only.** The owner named them → use those. Otherwise find the open tabs of the site,
   see who is signed in, propose in one line ("student: personal, admin: work. Start?") and wait for "yes".
2. The assignment holds until the test ends; then forget it, write it nowhere. Next time it may differ.
3. No session, or it expired → the owner signs in, in the browser they choose.
4. **A test user goes the whole way without asking**: register, buy, cancel, delete their own. Stop and ask when a
   payment is not in test mode, or the action touches anyone else's data (a letter to a real person, a real record).
   The owner's working admin login is not a test user.

## One driver at a time
All connections of a session are shared between the lead and its subagents; two actors fight over tabs (a subagent
has hijacked the lead's tab mid-session).

[CRITICAL] The lead owns the browser and hands it over only to `e2e`, for one test: until the report comes back the
lead does not touch any browser. No other subagent gets browser tools. A subagent without an explicit `tools:` list
(`general-purpose`, `Explore`, `Plan`, `claude`, `fork`) inherits **every** browser: do not spawn one while a browser
session is open. (Whether the list also holds for a BACKGROUND subagent is unverified.)

## Before any action
- Confirm destructive operations (delete, bulk, deploy, pay) with the user; use dry-run where available. Not
  needed for a test user's own test data.
- Log the result in the conversation (audit trail).
- Endpoint, auth, and account specifics are project-specific — see the project, not this rule.

## Three lanes — pick by goal
1. **Scripted tests** (`playwright test`, `.spec.ts` in `tests/e2e/`) — deterministic, versioned,
   network interception + built-in asserts/retry. Install-agnostic: native if present (no Docker),
   Docker only where a native install is blocked, or CI. **Default for regression / CI / critical paths.**
   Clean browser, local build, session created by the test: never the owner's Chrome or accounts.
2. **Interactive MCP → QA** — the agent drives the real browser: exploratory checks, live debugging,
   interactive auth (captcha/2FA/Turnstile). No built-in asserts/retry; the accessibility tree may not
   match the visual state. (console vs UI mode above = who commits the consequential click.)
3. **Interactive MCP → content** — the same drive-the-UI mechanic, but the OUTPUT is instructional
   material: walk a real user flow, `browser_take_screenshot` each step, narrate → a how-to / onboarding
   walkthrough. Feeds `user-docs` (product users) or `content` (marketing/onboarding); screenshots are
   assets (by the guide / `content/attachments`).

## From an `e2e` check to a scripted test
| Checked | Goes to |
|---|---|
| a bug, now fixed | a test at once, with the fix: **fails on the old code, passes on the new** |
| a critical path (sign-in, purchase, role rights) that runs on a local build | propose at the end, the owner picks |
| external services (Discord, captcha, Stripe pages, mail), looks, wording | stays with `e2e` |

- The lead writes the test, not `e2e`. Take the simplest kind that catches it: no browser if a unit or API test does.
- The project has no scripted tests yet → ask first.
- [CRITICAL] **Existing tests, their config and CI are not changed because of this rule**; it covers new ones only.

Structured UI / E2E testing (read-only, UI-only, screenshot per step, pass/fail report) → the `e2e` agent.
(Local-first / interactive-only-when-needed is the general MCP principle — not restated per-tool here.)
