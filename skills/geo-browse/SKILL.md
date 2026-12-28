---
name: geo-browse
description: See a site as a visitor from another country — a GoLogin cloud browser behind a residential proxy of that country, driven through chrome-devtools MCP. Apply when content, prices, SERPs, redirects or blocking depend on the visitor's region, or a site is closed from our network.
---

# geo-browse — a browser from another country

One GoLogin **cloud** profile (`research-cloud`, Linux Orbita, runs on GoLogin's servers — not on
this machine). Its residential proxy country is switched per task; the agent drives it with the
ordinary chrome-devtools tools through the `geo-browser` MCP. Launcher:
`~/.agents/skills/geo-browse/scripts/gologin.cjs` (Node 22+, no dependencies).

## Setup (once per machine)

1. GoLogin plan with API access and cloud browser (Professional, any profile count — measured
   2026-10-13 on the 10-profile tier: REST, cloud browser and 2 GB residential traffic included).
2. Token: GoLogin app → **API & MCP** → create token → the user writes it to
   `~/.config/gologin/.env` as `API_TOKEN=<token>` (outside every repo; `secrets-guard` guards that name,
   and `secret-handoff take <name> --into ~/.config/gologin/.env --key API_TOKEN` can deliver it). An
   older `api.env` there still works but is NOT guarded: rename it. Override with `GOLOGIN_ENV=<file>` or `GOLOGIN_API_TOKEN`.
3. `npm i -g chrome-devtools-mcp@1.10.1` (already there if the `chrome-devtools` recipe is installed).
4. Register the MCP for the project (recipe `geo-browser` in `mcp-configs.yaml`). It loads at the
   NEXT session start. The connection to the cloud is lazy: an idle session costs nothing.

## Per task

1. `node gologin.cjs country <cc> [city]` — stops the cloud browser, links a fresh residential proxy
   of country `<cc>` (ISO two letters, lowercase), deletes the previous `geo-browse-*` proxy.
   Creates the `research-cloud` profile on first use.
2. `node gologin.cjs check` — opens `ipinfo.io/json` in the cloud browser and prints it. The
   country in the answer is the proof; a browser `navigator.language` and UI language follow the IP.
3. Browse with `mcp__geo-browser__*` (same tool set as chrome-devtools): `new_page` → `take_snapshot`
   → `close_page`. Prefer text snapshots; screenshots and heavy pages spend proxy traffic.
   **After every `country` switch and every session start, run `list_pages` and close or re-navigate
   every restored tab before you read anything.** The cloud profile restores old tabs, and it does so
   even after they were closed or set to `about:blank`. A restored tab reloads through the NEW IP. If the
   site redirects by country, that reload can be a heavy app: on 2026-10-13 a restored
   `<brand>.com/robots.txt` reloaded from DE as the brand's local-domain app. It cost ~20 MB and hung the MCP,
   so `navigate_page`, `new_page` and `evaluate_script` all timed out until `stop`.
   **For text, prices, licence lines and geo-redirects, fetch the HTML from inside the page instead of
   loading it.** This was verified on 2026-10-13. Open a light **same-origin** URL (`/robots.txt` is
   ideal), then:
   `evaluate_script(async () => { const r = await fetch('/'); return { url: r.url, redirected: r.redirected, html: (await r.text()).slice(0, N) } })`.
   The request leaves through the same proxy IP and follows the server's geo-redirect. On one such site, US
   stayed on `/` and GB was sent to `/en-gb/`, and `r.redirected` shows the redirect. One server-rendered
   page cost **17–18 KB** of transfer; a full netflix.com load cost ~3–4 MB. Measure it with
   `performance.getEntriesByType('resource')` → `transferSize`. Limits:
   - CORS: only same-origin fetches return a body, so open a page on the same host first.
   - An app that builds its page with scripts returns an empty shell.
   - When the light URL itself redirects to another domain's app (as above, from DE), stop
     there. The redirect target already is the answer; read it with `gologin.cjs check <url>` (raw CDP,
     prints text) rather than through the MCP.
4. `node gologin.cjs stop` when the step is done. The MCP launcher also stops the cloud browser
   when the session ends, but a long session should not keep it running between steps.
5. `node gologin.cjs status` — profile, current proxy country, residential traffic used.

## Reading pages without the MCP — `read`

When the `geo-browser` MCP is not loaded in the session (it loads only at session start), or when you
need whole pages rather than a 2,000-character `check`:

```
node gologin.cjs read <outDir> <url> [url...]           # full innerText -> <outDir>/page-NN.txt
node gologin.cjs read <outDir> --links <url> [url...]   # every link as "text -> href"
```

It stops the cloud session, connects, closes the restored tabs, opens each URL in one tab, waits 12 s
(client-rendered T&C pages need it), writes line 1 = requested URL, line 2 = final URL after redirects,
then the text. It then stops the session and prints the traffic counter.

- **Stop before every new websocket.** A second raw-CDP connection to a session whose previous client
  went away answered `websocket error` three times running on 2026-10-13; after `stop` it connected at
  once. `read` does this itself; a hand-written CDP script must do it too. A `websocket error` printed
  after the last page was written is the close and does no harm.
- In a hand-written CDP expression never put `\n` inside the JS string you send: it arrives as a raw
  newline inside a string literal, the expression throws and comes back empty. Build it in the page
  (`String.fromCharCode(10)`), as `read --links` does.
- Pattern that works: `--links` on the home page to find the promo / terms URLs, then plain `read` on
  those URLs in one call (one session for many pages).
- Cross-origin images (a brand's CDN) do not come back through in-page `fetch()`; use
  `Network.getResponseBody` or a clipped `Page.captureScreenshot` in a CDP script.

### Worked example — one brand, three markets (2026-10-13)

| Exit | Lands on | Legal line | Currency, offers |
|---|---|---|---|
| GB | the same domain, `/en-gb/`; terms under a separate path | the local company and its local licence | GBP, UK-only offers |
| QA | a mirror on another domain | an offshore licence | USD, regional offers |
| US | the same domain, `/` | an offshore licence | USD, "rest of world" offers |

Same brand, three different offers. The visitor's country decides the facts, so read from the country you are
writing for. The T&C's restricted list is per site: a mirror's list differs from the main one.

## Limits and gotchas (measured 2026-10-13)

- **Traffic is the budget**: 2 GB residential per month on the plan. A fresh profile's first two
  sessions (one ipinfo page each) cost 13.6 MB — first-run extension and component downloads; the
  next two sessions on the same profile cost 1.4 MB together. So keep ONE profile and switch its
  proxy rather than creating profiles. The counter lags by minutes — read it before and after a
  session, not right after a page.
- **The exit IP is sticky per cloud session**; a new country needs `country` (which stops the
  session first). Repeated `check` in one session shows the same IP.
- **Proxy quotas**: only residential (`isMobile:false, isDC:false`) has traffic on the plan; mobile
  and datacenter are 0 unless bought.
- Token goes in the websocket URL query (`?token=`): the cloudbrowser endpoint answered 400 to an
  `Authorization` header via `--wsHeaders`. The token therefore appears in the local command line of
  the chrome-devtools-mcp child — local only, never in a config file or output.
- `api.gologin.com` (behind Cloudflare) sometimes times out on connect; the launcher retries.
- This is a **remote** browser: no second local Chrome is launched, and the local machine's own
  VPN does not colour the result (the page sees only the proxy IP).
- The user's own GoLogin profiles are theirs: the launcher touches only the profile named
  `research-cloud` (`GOLOGIN_PROFILE` to change) and proxies named `geo-browse-*`.
- Measured cost, 2026-10-13 (warm profile): two ipinfo pages plus two full netflix.com home pages (DE
  and US) cost ~8 MB in total. So 2 GB covers roughly 250–500 heavy pages or thousands of light ones per
  month.
- The official `gologin-mcp` (npm) manages profiles/proxies only — no navigation; it loads ~60 tools
  generated at start from a remote OpenAPI file. Not needed for this flow.

## Own proxies — on demand only

The plan's 2 GB of rotating residential traffic is the default and enough for one-off looks. Ask the
user to buy a proxy **only** when the task actually needs one of these:

1. **The same IP for days**: logged-in accounts, repeated actions under one identity, watching a page
   over time. The plan's residential IP changes with every cloud session.
2. **More than ~2 GB a month**: regular SERP or price monitoring across many countries.
3. **A mobile or datacenter exit**: their quota on the plan is 0.
4. **A specific city or ISP** that the GoLogin pool does not cover.

Say which of these applies and the country; the user buys it (their money, their account) and links it to
`research-cloud` in the GoLogin app. The launcher deletes only `geo-browse-*` proxies, so a bought one
survives. Prove the exit with `check` as usual. Check current prices on the seller's site before advising.

Never point a mass tool at the GoLogin residential traffic.
