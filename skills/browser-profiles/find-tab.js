// Filled in by find-tab.py (WANT); run through mcp__chrome__browser_run_code_unsafe. Returns only the tabs asked for.
// Opens a blank tab for a moment only in a profile that has a match AND whose name matters; closes it at once.
async (page) => {
  const WANT = [/*WANT*/];
  const ctx = page.context();
  const tabs = [];
  for (const [index, p] of ctx.pages().entries()) {
    const s = await ctx.newCDPSession(p);
    const { targetInfo: t } = await s.send('Target.getTargetInfo');
    await s.detach();
    tabs.push({ index, p, id: t.targetId, owner: t.browserContextId, url: t.url, title: t.title });
  }
  const names = new Map();
  const profileOf = async (owner) => {
    if (names.has(owner)) return names.get(owner);
    let name = null;
    for (const { p } of tabs.filter((t) => t.owner === owner && /^https?:/.test(t.url)).slice(0, 3)) {
      let probe = null;
      try {
        const opened = ctx.waitForEvent('page', { timeout: 4000 });
        opened.catch(() => {});
        const s = await ctx.newCDPSession(p);
        await s.send('Runtime.evaluate', { expression: 'void window.open("about:blank", "_blank", "noopener")', userGesture: true });
        await s.detach();
        probe = await opened;
        await probe.goto('chrome://version');
        name = (await probe.textContent('#profile_path', { timeout: 4000 })).split(/[\\/]/).pop();
      } catch { /* try the next tab of this profile */ }
      if (probe) await probe.close().catch(() => {});
      if (name) break;
    }
    names.set(owner, name);
    return name;
  };
  const out = {};
  for (const w of WANT) {
    const site = (t) => { try { const u = new URL(t.url); return u.host + u.pathname; } catch { return ''; } };
    const hits = tabs.filter((t) => (w.any ? /^https?:/.test(t.url) : w.id ? t.id === w.id : `${site(t)} ${t.title}`.toLowerCase().includes(w.text)));
    const several = new Set(hits.map((t) => t.owner)).size > 1;
    const found = [];
    for (const t of hits) {
      const folder = w.folder || several ? await profileOf(t.owner) : undefined;
      if (w.folder && folder && folder !== w.folder) continue;
      if (w.any && !folder) continue;
      if (w.any) { found.push({ index: t.index, id: t.id, profile: folder }); break; }
      found.push({ index: t.index, id: t.id, site: site(t).slice(0, 60), title: t.title.slice(0, 60), ...(folder === undefined ? {} : { profile: folder ?? 'unknown' }) });
    }
    out[w.ask] = found;
  }
  return out;
}
