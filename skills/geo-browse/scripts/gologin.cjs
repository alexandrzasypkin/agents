#!/usr/bin/env node
// geo-browse: one GoLogin cloud profile, its residential proxy country switched per task, driven
// through chrome-devtools-mcp over the cloud CDP endpoint. Node 22+ (global fetch / WebSocket).
//
//   node gologin.cjs status            profile, proxy country, cloud traffic used/limit
//   node gologin.cjs country <cc> [city]   stop the cloud browser, link a fresh residential proxy, drop the old one
//   node gologin.cjs check [url]       open a page in the cloud browser over raw CDP, print its text (default ipinfo)
//   node gologin.cjs read <dir> [--links] <url...>  full text (or every link) of each page -> <dir>/page-NN.txt
//   node gologin.cjs stop              stop the cloud browser (it keeps running and spending traffic otherwise)
//   node gologin.cjs mcp               stdio MCP server: chrome-devtools-mcp attached to the cloud browser
//
// Token: GOLOGIN_API_TOKEN, else the file GOLOGIN_ENV, else ~/.config/gologin/.env (or the older api.env)
// (`API_TOKEN=<jwt>` or a bare jwt). Profile name: GOLOGIN_PROFILE, default `research-cloud`.
// The token is never printed.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execSync } = require('child_process');

const API = 'https://api.gologin.com';
const PROFILE = process.env.GOLOGIN_PROFILE || 'research-cloud';
const OWN_PROXY_PREFIX = 'geo-browse-';

function loadToken() {
  if (process.env.GOLOGIN_API_TOKEN) return process.env.GOLOGIN_API_TOKEN.trim();
  const dir = path.join(os.homedir(), '.config', 'gologin');
  const file = process.env.GOLOGIN_ENV || ['.env', 'api.env'].map(f => path.join(dir, f)).find(f => fs.existsSync(f)) || path.join(dir, '.env');
  if (!fs.existsSync(file)) die(`no token: set GOLOGIN_API_TOKEN or create ${file} with API_TOKEN=<token>`);
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(s => s.trim())
    .find(s => s && !s.startsWith('#') && (s.startsWith('API_TOKEN=') || !s.includes('=')));
  if (!line) die(`no API_TOKEN line in ${file}`);
  return line.startsWith('API_TOKEN=') ? line.slice(10).trim() : line;
}
function die(msg) { console.error('geo-browse: ' + msg); process.exit(1); }
const token = loadToken();
const mask = (s) => String(s).split(token).join('<TOKEN>');

// api.gologin.com sits behind Cloudflare; connect timeouts happen — retry network errors only.
async function api(method, p, body) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(API + p, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
      const text = await r.text();
      let json; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      if (r.status >= 400) throw Object.assign(new Error(`${method} ${p} -> ${r.status} ${mask(text).slice(0, 300)}`), { http: true });
      return json;
    } catch (e) {
      if (e.http || attempt >= 3) throw e;
      await new Promise(res => setTimeout(res, 2000 * attempt));
    }
  }
}

async function findProfile() {
  for (let page = 1; page < 50; page++) {
    const j = await api('GET', `/browser/v2?search=${encodeURIComponent(PROFILE)}&page=${page}`);
    const hit = (j.profiles || []).find(p => p.name === PROFILE);
    if (hit) return hit;
    if (!j.profiles || j.profiles.length < 30) return null;
  }
  return null;
}
async function ensureProfile() {
  const found = await findProfile();
  if (found) return found;
  const created = await api('POST', '/browser/quick', { name: PROFILE, os: 'lin' });
  console.log(`created profile ${PROFILE} ${created.id}`);
  return api('GET', '/browser/' + created.id);
}
async function stopCloud(id) {
  try { await api('DELETE', `/browser/${id}/web`); } catch (e) { console.error('stop: ' + e.message); }
}
async function traffic() {
  const t = await api('GET', '/users-proxies/geolocation/traffic');
  const r = t.residentTrafficData || {};
  return `residential ${(r.trafficUsedBytes / 1048576).toFixed(1)} MB of ${(r.trafficLimitBytes / 1048576).toFixed(0)} MB`;
}
const wsEndpoint = (id) => `wss://cloudbrowser.gologin.com/connect?token=${token}&profile=${id}`;

async function status() {
  const p = await findProfile();
  if (!p) { console.log(`profile ${PROFILE}: absent (run: country <cc>)`); }
  else {
    const px = p.proxy || {};
    console.log(`profile ${PROFILE} ${p.id} os=${p.os} proxy=${px.mode || 'none'} ${px.customName || ''}`);
  }
  console.log(await traffic());
}

async function country(cc, city) {
  if (!/^[a-z]{2}$/i.test(cc || '')) die('usage: country <two-letter code> [city]');
  const p = await ensureProfile();
  await stopCloud(p.id);                       // a running session keeps the old exit IP
  const oldProxy = p.proxy && p.proxy.id && String(p.proxy.customName || '').startsWith(OWN_PROXY_PREFIX) ? p.proxy.id : null;
  const body = { countryCode: cc.toLowerCase(), profileIdToLink: p.id, isMobile: false, isDC: false,
    customName: OWN_PROXY_PREFIX + cc.toLowerCase() + (city ? '-' + city : '') };
  if (city) body.city = city;
  const px = await api('POST', '/users-proxies/mobile-proxy', body);
  console.log(`linked proxy ${px.id} ${body.customName} (${px.mode})`);
  if (oldProxy && oldProxy !== px.id) {
    try { await api('DELETE', '/proxy/' + oldProxy); console.log(`deleted old proxy ${oldProxy}`); }
    catch (e) { console.error('old proxy not deleted: ' + e.message); }
  }
  console.log('next: `check` to confirm the exit country');
}

function check(url = 'https://ipinfo.io/json') {
  return findProfile().then(p => new Promise((resolve) => {
    if (!p) die(`profile ${PROFILE} absent (run: country <cc>)`);
    const ws = new WebSocket(wsEndpoint(p.id));
    let n = 0; const wait = new Map();
    const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
      const id = ++n; wait.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const timer = setTimeout(() => { console.error('check: timeout'); ws.close(); resolve(); }, 90000);
    ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = m.id && wait.get(m.id);
      if (w) { wait.delete(m.id); m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result); } };
    ws.onerror = (e) => { console.error('check: websocket error ' + mask(e.message || e.type)); };
    ws.onclose = () => { clearTimeout(timer); resolve(); };
    ws.onopen = async () => {
      try {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        await send('Page.enable', {}, sessionId);
        await send('Page.navigate', { url }, sessionId);
        await new Promise(r => setTimeout(r, 6000));
        const r = await send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText.slice(0, 2000) : ""', returnByValue: true }, sessionId);
        console.log(r.result.value);
        await send('Target.closeTarget', { targetId });
      } catch (e) { console.error('check: ' + mask(e.message)); }
      ws.close();
    };
  })).then(() => traffic().then(console.log));
}

// A second websocket to a cloud session whose previous client went away answers `ws error`
// (seen 2026-10-13, three times running) — so `read` stops the session before connecting and after.
async function read(args) {
  const links = args.includes('--links');
  const [outDir, ...urls] = args.filter(a => a !== '--links');
  if (!outDir || !urls.length) die('usage: read <outDir> [--links] <url> [url...]');
  fs.mkdirSync(outDir, { recursive: true });
  const p = await findProfile();
  if (!p) die(`profile ${PROFILE} absent (run: country <cc>)`);
  await stopCloud(p.id);
  // innerText of the page, or every link as "text -> href"; newline built in-page so no escaping reaches the expression
  const expr = links
    ? '[...document.querySelectorAll("a[href]")].map(a => a.innerText.trim().replace(/\\s+/g, " ").slice(0, 60) + " -> " + a.href).join(String.fromCharCode(10))'
    : '(document.body ? document.body.innerText : "")';
  await new Promise((resolve) => {
    const ws = new WebSocket(wsEndpoint(p.id));
    let n = 0; const wait = new Map();
    const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
      const id = ++n; wait.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const timer = setTimeout(() => { console.error('read: timeout'); ws.close(); }, 60000 + urls.length * 30000);
    ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = m.id && wait.get(m.id);
      if (w) { wait.delete(m.id); m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result); } };
    ws.onerror = (e) => { console.error('read: websocket error ' + mask(e.message || e.type)); };
    ws.onclose = () => { clearTimeout(timer); resolve(); };
    ws.onopen = async () => {
      try {
        const { targetInfos } = await send('Target.getTargets');
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        // restored tabs reload through the new IP and can be heavy apps — close them first
        for (const t of targetInfos) if (t.type === 'page') await send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        await send('Page.enable', {}, sessionId);
        let i = 0;
        for (const url of urls) {
          await send('Page.navigate', { url }, sessionId);
          await new Promise(r => setTimeout(r, 12000));   // client-rendered T&C pages need the time
          const r = await send('Runtime.evaluate', { expression: `location.href + "\\n=====\\n" + ${expr}`, returnByValue: true }, sessionId);
          const text = String(r.result.value || '');
          const f = path.join(outDir, `page-${String(++i).padStart(2, '0')}.txt`);
          fs.writeFileSync(f, url + '\n' + text);
          console.log(`${f}  ${text.length} chars  ${text.split('\n')[0]}`);
        }
        await send('Target.closeTarget', { targetId });
      } catch (e) { console.error('read: ' + mask(e.message)); }
      ws.close();
    };
  });
  await stopCloud(p.id);
  console.log(await traffic());
}

function devtoolsBin() {
  if (process.env.CHROME_DEVTOOLS_MCP_BIN) return process.env.CHROME_DEVTOOLS_MCP_BIN;
  const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
  const bin = path.join(root, 'chrome-devtools-mcp', 'build', 'src', 'bin', 'chrome-devtools-mcp.js');
  if (!fs.existsSync(bin)) die(`chrome-devtools-mcp not installed globally (npm i -g chrome-devtools-mcp@1.10.1); looked at ${bin}`);
  return bin;
}

// stdout belongs to the MCP protocol here: diagnostics go to stderr only.
async function mcp() {
  const p = await findProfile();
  if (!p) die(`profile ${PROFILE} absent — run: node gologin.cjs country <cc>`);
  const child = spawn(process.execPath, [devtoolsBin(), '--wsEndpoint', wsEndpoint(p.id),
    '--no-usage-statistics', '--no-performance-crux'], { stdio: 'inherit' });
  const finish = async (code) => { await stopCloud(p.id); process.exit(code || 0); };
  child.on('exit', finish);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill());
}

const [cmd, ...rest] = process.argv.slice(2);
const run = { status, country: () => country(...rest), check: () => check(rest[0]), read: () => read(rest),
  stop: async () => { const p = await findProfile(); if (p) { await stopCloud(p.id); console.log('stopped ' + p.id); } }, mcp }[cmd];
if (!run) die('usage: status | country <cc> [city] | check [url] | read <outDir> [--links] <url...> | stop | mcp');
Promise.resolve(run()).catch(e => die(mask(e.message)));
