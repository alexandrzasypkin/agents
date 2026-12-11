---
name: browser-use
description: Playwright browser usage — console/result mode vs UI/user-in-the-loop. Apply when driving a real browser (auth, forms, UI verification), not headless scraping.
---

# browser-use

Two modes — pick by who must act. (Headless scraping for research is `search-escalation`.)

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
- Close only the tabs **you opened**, via `browser_tabs` (action close) — the shared browser's other tabs
  belong to the lead/user (see below).
- **Do not call `browser_close` on the shared server** — it is not needed and once wedged the headless server
  for all sessions (observed; cause NOT reproduced — a 2-client test on the same version only closed the
  caller's page). End a session by closing your own tab. If the server is wedged:
  `systemctl --user restart playwright-mcp-shared`, then reconnect; capture
  `journalctl --user -u playwright-mcp-shared` and the exact call first, to find the real cause.

## UI mode — agent prepares, the user commits
A visible browser; the agent acts on the page like a user.

- The agent **fills form fields from prepared data** (the tedious part).
- [CRITICAL] **Passwords and secrets: the user types them.** The agent never enters or reads a password.
- The agent fills, then **waits** — the **user clicks submit / the final button**. The agent
  does not commit a consequential action itself (submit, pay, delete, deploy); it stages it
  and hands the click to the user.

## Which browser: own instance or the user's own session
Same driver (`@playwright/mcp`), same tools and same rules; what differs is whose browser and how you get in.
Recipes: `mcp-configs.yaml`.
- **Own browser** (`playwright`) — a DEDICATED browser with its own persistent profile; the owner logs in
  once (headed), the agent rides the session. **Default.** The shared server runs headless, so a login needs
  a headed instance with a visible window.
- **The user's session, user at the screen** (`chrome`, `--cdp-endpoint remote-debugging://chrome`) — the
  user turns on the toggle in `chrome://inspect/#remote-debugging`. Chrome asks **"Allow" on every
  connection** and does not remember it (measured: Chrome 158, @playwright/mcp 0.0.87). The agent sees the
  **whole browser**, every tab.
- **The user's session, unattended** (`chrome-ext`, `--extension`) — the Playwright Extension in one profile;
  with that profile's token there is no prompt. The agent reaches only the tabs the user shared and its own,
  but **not isolated**: cookies of the profile are readable.

Choose by **"is someone there to click Allow?"**, not by tmux. If `chrome` does not connect, say so; do not
switch to another lane on your own. `--remote-debugging-port` on the everyday profile does not work since
Chrome 136.

## The shared browser is single-context — only the lead drives it
A browser MCP server exposes ONE shared browser; two actors driving it fight over tabs (a subagent has
hijacked the lead's open tab mid-session). A subagent with an explicit `tools:` allowlist that omits
`mcp__playwright__*` / `mcp__chrome__*` / `mcp__chrome-ext__*` is kept out by that list; a subagent WITHOUT an explicit allowlist
(`general-purpose`, `Explore`, `Plan`, `claude`, `fork`) inherits the session's tools — **every** browser,
and `chrome` / `chrome-ext` are the worse ones: they are your daily Chrome. (Whether a frontmatter allowlist also excludes
MCP for a BACKGROUND subagent is runtime-dependent and unverified — treat the allowlist as the design, not a
proven lock.)

[CRITICAL] The lead owns the browser. Never add the shared browser MCP to a subagent's tools, and do not
spawn a broad-capability subagent to act while a lead browser session is open. A subagent that genuinely
needs its own browser (isolated E2E) gets a SEPARATE isolated instance (its own server / `--isolated`
profile), never the lead's shared one.

## Before any action
- Confirm destructive operations (delete, bulk, deploy, pay) with the user; use dry-run where available.
- Log the result in the conversation (audit trail).
- Endpoint, auth, and account specifics are project-specific — see the project, not this rule.

## Three lanes — pick by goal
1. **Scripted tests** (`playwright test`, `.spec.ts` in `tests/e2e/`) — deterministic, versioned,
   network interception + built-in asserts/retry. Install-agnostic: native if present (no Docker),
   Docker only where a native install is blocked, or CI. **Default for regression / CI / critical paths.**
2. **Interactive MCP → QA** — the agent drives the real browser: exploratory checks, live debugging,
   interactive auth (captcha/2FA/Turnstile). No built-in asserts/retry; the accessibility tree may not
   match the visual state. (console vs UI mode above = who commits the consequential click.)
3. **Interactive MCP → content** — the same drive-the-UI mechanic, but the OUTPUT is instructional
   material: walk a real user flow, `browser_take_screenshot` each step, narrate → a how-to / onboarding
   walkthrough. Feeds `user-docs` (product users) or `content` (marketing/onboarding); screenshots are
   assets (by the guide / `content/attachments`).

Structured UI / E2E testing (read-only, UI-only, screenshot per step, pass/fail report) → the `e2e` agent.
(Local-first / interactive-only-when-needed is the general MCP principle — not restated per-tool here.)
