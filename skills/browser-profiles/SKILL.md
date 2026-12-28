---
name: browser-profiles
description: Find the one or two tabs a task needs when several Chrome browsers (profiles) with many tabs are open. Use before the first `mcp__chrome__*` action on a site, when the owner names a browser ("in work", "the second browser"), or when the account in a tab is not the expected one.
---

# browser-profiles

`chrome` sees the tabs of all open Chrome profiles in one unlabelled list. Browsers and tabs differ every
time, so there is no map to keep: look up only what the owner's words name, and leave the rest alone.

## Find
From the project root, one argument per tab, taken from the owner's words:

```bash
python3 .agents/skills/browser-profiles/find-tab.py "work:stripe" "personal:cloudflare"   # "profile:site"; no profile -> "stripe"
```
Then `mcp__chrome__browser_run_code_unsafe` with `filename: .playwright-mcp/find-tab.js`. It returns only the
matches: `index`, `id`, `site`, `title` and, where it matters, the `profile` folder (the first command prints
folder = name).

| Result | Do |
|---|---|
| one tab | work in it |
| several | show the owner only these, ask which |
| none | ask which profile, open a new tab there (below); never take a similar tab from another browser |
| profile not named, site open in two profiles | ask: the accounts may differ |
| `profile: unknown` | ask |

No such profile name → the command lists the names; ask. "The second browser" is not a name: ask for it.

## Work
- Say where, briefly: "work, Stripe".
- Keep each tab's `id` for the whole task. The index shifts when tabs open or close: before going back to a tab,
  repeat the search with `"id:<id>"` and `browser_tabs` select the index it returns.
- Do not list, describe or touch the other tabs.
- **A test under roles**: prepare the search with the `id:` of every role's tab and hand it to `e2e`, which only runs it.
- Before a consequential step check in the page which account is signed in.

To name a profile the search opens a blank tab in it for a moment and closes it (the owner may see a flicker);
it does so only for a profile with a match, when the profile was named or the site is open in several.

## A new tab in the right browser
When the site is open nowhere and the owner named the profile. `browser_tabs` new opens in the LAST-USED profile, so
open from a tab of the right one: search for `"work:*"` (returns any one tab of that profile, without its address),
select it, then run the code below. Nothing found → the profile is not open: ask the owner to open it.

```js
async (page) => {
  const opened = page.context().waitForEvent('page', { timeout: 4000 });
  const s = await page.context().newCDPSession(page);
  await s.send('Runtime.evaluate', { expression: 'void window.open("about:blank", "_blank", "noopener")', userGesture: true });
  const p = await opened;
  await p.goto('https://example.com/');
  return p.url();
}
```
Close it when the step is done.
