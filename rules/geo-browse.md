---
name: geo-browse
description: Viewing a site from another country. Apply when what a page shows (content, prices, SERP, redirects, availability, blocking) may depend on the visitor's country, or when a site does not open from our network.
---

# geo-browse

Our own network is not a neutral vantage point (a workstation may itself sit behind a VPN). When the
answer depends on where the visitor is, look from that country explicitly — never infer it from
what the page shows us.

0. It needs a paid GoLogin account and its token. No token on this machine → say so and use the fallbacks
   below; do not buy or register anything.
1. Name the country (or countries) the question is about before opening anything.
2. Use the **`geo-browse` skill**: a GoLogin cloud browser with a residential proxy of that country,
   driven through the `geo-browser` MCP (chrome-devtools tools on a remote browser).
3. Prove the vantage point first: `check` must show the target country; report it with the finding
   ("seen from DE, Vodafone residential, 2026-10-13").
4. Read with text snapshots; close pages; `stop` the cloud browser when the step is done.
5. Comparing countries → the same URL from each, one `country` switch per country, results side by side.

[CRITICAL] The GoLogin account is the user's: touch only the `research-cloud` profile and
`geo-browse-*` proxies; never print or commit the API token.

Fallbacks when GoLogin is unavailable: a proxy/VPN exit the project already owns (say which and
where it exits), or ask the user to check from their device. Say which vantage point was used.
