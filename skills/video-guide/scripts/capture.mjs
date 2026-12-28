#!/usr/bin/env node
// Live capture of a guide, paced by its voice.
//
//   node capture.mjs <material dir> <voice report.json> [--base http://localhost:3000] [--setup setup.mjs]
//
// Each script row lasts its audio + pause; inside a row the program waits for the zoom (the `^`
// word), performs the row's actions with its own cursor and logs the target and result boxes.
// Frames come from the CDP screencast with their own timestamps.
//
// The browser is always a clean one. Signing in and test data are the PROJECT's part: a setup module
// (references/formats.md) returns cookies and values and undoes its work at the end. With a setup only a
// local site is accepted; a remote site is captured signed out. A form is never submitted.
//
// Output: <tmp>/video-guide/<id>/capture/{frames/*.jpg, timeline.json}
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const VIEW = { width: 1920, height: 1080 };
const ZOOM_IN_S = 1.0;

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { base: { type: 'string' }, setup: { type: 'string' }, check: { type: 'boolean' } } });
const [materialArg, reportArg] = positionals;
if (opt.check) {
  const type = chromium();
  console.log(executable(type) ?? type.executablePath());
  process.exit(0);
}
if (!materialArg || !reportArg) {
  console.error('usage: capture.mjs <material dir> <voice report.json> [--base URL] [--setup setup.mjs]');
  process.exit(2);
}
const material = path.resolve(materialArg);
const plan = JSON.parse(fs.readFileSync(path.join(material, 'capture.json'), 'utf8'));
const report = JSON.parse(fs.readFileSync(reportArg, 'utf8'));
const voice = Object.values(report.voices)[0];
const id = report.material;
if (!id || !voice) throw new Error('material id or voice missing in the report');
const base = (opt.base ?? plan.base ?? '').replace(/\/$/u, '');
if (!/^https?:\/\//u.test(base)) throw new Error('no base URL: --base or "base" in capture.json');
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/u.test(base);
const setupFile = opt.setup ? path.resolve(opt.setup) : plan.setup ? path.resolve(material, plan.setup) : null;
if (setupFile && !local) throw new Error(`refusing a signed-in capture of a non-local site: ${base}`);

const out = path.join(os.tmpdir(), 'video-guide', id, 'capture');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });

// Playwright: the project's own, else the skill's (install.py), else a global one.
function chromium() {
  const root = spawnSync('npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).stdout?.trim();
  const share = path.join(os.homedir(), '.local/share');
  const own = [process.env.VIDEO_GUIDE_TOOLS, path.join(share, 'video-guide'), path.join(share, 'make-tutorial')].filter(Boolean).map((d) => path.join(d, 'node'));
  const places = [process.cwd(), ...(materialArg ? [path.resolve(materialArg)] : []), ...own, root].filter(Boolean);
  for (const dir of places) for (const name of ['playwright', 'playwright-core']) {
    try { return createRequire(path.join(dir, 'x.js'))(name).chromium; } catch { /* next place */ }
  }
  throw new Error('playwright not found: run install.py --check');
}
function executable(type) {
  if (fs.existsSync(type.executablePath())) return undefined;
  const cache = path.join(os.homedir(), '.cache/ms-playwright');   // another revision is good enough
  const dir = fs.existsSync(cache) && fs.readdirSync(cache).filter((d) => /^chromium-\d+$/u.test(d)).sort().at(-1);
  const file = dir && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((p) => path.join(cache, dir, p)).find((p) => fs.existsSync(p));
  if (!file) throw new Error('no Chromium: npx playwright install chromium');
  return file;
}

const type = chromium();
const executablePath = executable(type);
let browser;
let project = {};
try {
  if (setupFile) project = await (await import(pathToFileURL(setupFile).href)).default({ base, plan, material });
  const vars = project.vars ?? {};
  const fill = (u) => u.replace(/\{seed\.(\w+)\}/gu, (_, k) => {
    if (!(k in vars)) throw new Error(`setup returned no value "${k}"`);
    return vars[k];
  });

  const locale = plan.browser_locale ?? 'en-US';
  // Linux Chrome takes its UI language (date pickers) from LANG, not from --lang.
  const lang = locale.replace('-', '_');
  browser = await type.launch({ executablePath, args: [`--lang=${locale}`, '--hide-scrollbars'], env: { ...process.env, LANG: `${lang}.UTF-8`, LANGUAGE: lang } });
  const ctx = await browser.newContext({ viewport: VIEW, locale, timezoneId: plan.timezone ?? 'UTC', deviceScaleFactor: 1 });
  if (project.cookies?.length) await ctx.addCookies(project.cookies);
  await ctx.addInitScript(({ maskSel, hideSel }) => {
    // Nothing is painted until the mask is on: the screencast records frames while a page loads, and a
    // reload once showed names and emails in clear for two frames.
    const veil = document.createElement('style');
    veil.textContent = 'html{visibility:hidden!important}';
    if (document.documentElement) document.documentElement.append(veil);
    else new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.append(veil); o.disconnect(); } }).observe(document, { childList: true });
    // A guide shows the button, it does not press it: no form leaves the page.
    window.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
    const css = `${['astro-dev-toolbar', 'nextjs-portal', 'vite-error-overlay', ...hideSel].join(',')}{display:none!important}
      html,*{scroll-behavior:auto!important}
      #vg-cursor{position:fixed;z-index:2147483647;width:28px;height:28px;pointer-events:none;left:-40px;top:-40px;
      background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M3 2l7 19 2.6-7.4L20 11z' fill='white' stroke='black' stroke-width='1.4'/></svg>") no-repeat}
      .vg-mask{filter:blur(6px)!important}`;
    const hits = {};
    const mask = () => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement;
        if (el && /\S+@\S+\.\S+/u.test(n.nodeValue ?? '') && !el.closest('input,textarea,script,style')) el.classList.add('vg-mask');
      }
      document.querySelectorAll('input,textarea').forEach((el) => { if (/\S+@\S+\.\S+/u.test(el.value)) el.classList.add('vg-mask'); });
      for (const sel of maskSel) document.querySelectorAll(sel).forEach((el) => { hits[sel] = 1; el.classList.add('vg-mask'); });
      const hide = (localStorage.getItem('vg-hide') ?? '').split('\n').filter(Boolean);
      document.querySelectorAll('tbody tr').forEach((tr) => { tr.style.display = hide.some((h) => tr.textContent?.includes(h)) ? 'none' : ''; });
    };
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style'); s.textContent = css; document.head.append(s);
      const c = document.createElement('div'); c.id = 'vg-cursor'; document.body.append(c);
      const at = (localStorage.getItem('vg-cursor') ?? '').split(',').map(Number);
      if (at.length === 2) { c.style.left = `${at[0]}px`; c.style.top = `${at[1]}px`; }
      document.addEventListener('mousemove', (e) => {
        c.style.left = `${e.clientX}px`; c.style.top = `${e.clientY}px`;
        localStorage.setItem('vg-cursor', `${e.clientX},${e.clientY}`);
      }, true);
      mask(); new MutationObserver(mask).observe(document.body, { subtree: true, childList: true, characterData: true });
      veil.remove();
      Object.assign(window, { __vgMasked: true, __vgHits: hits });
    });
  }, { maskSel: plan.mask ?? [], hideSel: plan.hide ?? [] });

  const page = await ctx.newPage();
  let navs = 0;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
  const maskHits = new Set();
  // A capture without its mask must stop, not record.
  const masked = async () => {
    await page.waitForFunction(() => window.__vgMasked === true, null, { timeout: 10000 });
    for (const sel of await page.evaluate(() => Object.keys(window.__vgHits))) maskHits.add(sel);
  };
  const hidden = (plan.seed ?? []).filter((x) => x.hidden_before_row);
  await page.goto(`${base}/favicon.ico`).catch(() => {});
  await page.evaluate((v) => localStorage.setItem('vg-hide', v), hidden.map((x) => x.find).join('\n')).catch(() => {});
  await page.goto(base + fill(plan.start), { waitUntil: local ? 'networkidle' : 'load' });
  await masked();

  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let n = 0;
  cdp.on('Page.screencastFrame', async (f) => {
    const file = `${String(n++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(out, 'frames', file), Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIEW.width, maxHeight: VIEW.height, everyNthFrame: 1 });

  const box = async (sels) => {
    const bs = [];
    for (const s of sels ?? []) {
      const b = await page.locator(s).first().boundingBox({ timeout: 5000 });
      if (!b) throw new Error(`not visible: ${s}`);
      bs.push(b);
    }
    if (!bs.length) return null;
    const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.width)) - x, h: Math.max(...bs.map((b) => b.y + b.height)) - y };
  };
  const moveTo = async (sel) => {
    const b = await page.locator(sel).first().boundingBox({ timeout: 5000 });
    if (!b) throw new Error(`not visible: ${sel}`);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
  };
  const sleepUntil = async (t) => { const ms = t * 1000 - Date.now(); if (ms > 0) await page.waitForTimeout(ms); };

  await page.waitForTimeout(600);
  const t0 = Date.now() / 1000;
  let cursor = t0;
  const timeline = [];
  const overran = [];
  for (const row of voice.rows) {
    const spec = plan.rows[String(row.row)] ?? {};
    const start = cursor, dur = row.seconds + row.pause;
    const zoomAt = start + Math.min(row.zoom_share * row.seconds, Math.max(dur - 2.2, 0.3));
    const shown = hidden.filter((x) => x.hidden_before_row <= row.row).map((x) => x.find);
    if (shown.length) await page.evaluate((v) => {
      const left = (localStorage.getItem('vg-hide') ?? '').split('\n').filter((h) => h && !v.includes(h));
      localStorage.setItem('vg-hide', left.join('\n'));
    }, shown);
    for (const p of spec.prepare ?? []) {
      if (p.scroll) await page.locator(p.scroll).first().evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    }
    await page.waitForTimeout(350);
    const target = await box(spec.target);
    await sleepUntil(zoomAt + ZOOM_IN_S);
    const actStart = Date.now() / 1000;
    // A page load inside the actions is a cut: the render holds the last frame before it.
    let cut = null;
    for (const a of spec.actions ?? []) {
      const navBefore = navs;
      let tBefore = Date.now() / 1000;
      if (a.click) { await moveTo(a.click); await page.waitForTimeout(250); tBefore = Date.now() / 1000; await page.mouse.down(); await page.mouse.up(); }
      if (a.hover) await moveTo(a.hover);
      if (a.type) { await moveTo(a.type); await page.locator(a.type).first().click(); await page.keyboard.type(a.text, { delay: 70 }); await page.locator(a.type).first().blur(); }
      if (a.fill) { await moveTo(a.fill); await page.locator(a.fill).first().fill(a.text); await page.locator(a.fill).first().blur(); }
      if (a.goto) { await page.waitForTimeout(400); tBefore = Date.now() / 1000; await page.goto(base + fill(a.goto)); }
      if (a.wait) await page.locator(a.wait).first().waitFor({ timeout: 10000 });
      await masked();
      if (navs > navBefore && cut === null) cut = tBefore - t0;
    }
    await page.waitForTimeout(200);
    const result = await box(spec.result);
    const actEnd = Date.now() / 1000;
    cursor = start + dur;
    timeline.push({ row: row.row, start: start - t0, end: cursor - t0, zoom: zoomAt - t0, act: [actStart - t0, actEnd - t0], cut, target, result, text: row.text, seconds: row.seconds });
    if (actEnd > cursor + 0.3) overran.push(`row ${row.row}: ${(actEnd - cursor).toFixed(2)} s`);
    await sleepUntil(cursor);
  }
  await masked();
  await page.waitForTimeout(300);
  await cdp.send('Page.stopScreencast');
  const missed = (plan.mask ?? []).filter((s) => !maskHits.has(s));
  if (missed.length) {
    fs.rmSync(out, { recursive: true, force: true });
    throw new Error(`mask matched nothing, the capture is deleted: ${missed.join(', ')}`);
  }
  if (overran.length) throw new Error(`actions longer than the voice, the picture would lag: ${overran.join('; ')} — lengthen the line or its pause`);
  fs.writeFileSync(path.join(out, 'timeline.json'), JSON.stringify({ id, t0, view: VIEW, accent: plan.accent, frames, rows: timeline, preview: voice.preview }, null, 1));
  console.log(JSON.stringify({ timeline: path.join(out, 'timeline.json'), frames: frames.length, seconds: +(cursor - t0).toFixed(2) }));
} finally {
  await browser?.close();
  await project.teardown?.();
}
