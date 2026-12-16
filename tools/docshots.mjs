// Screenshots for the docs (docs/img), client and admin. SAMPLE MODE ONLY: it refuses to run against a server
// that is not in sample mode, so no real lead or key can end up in a picture.
//
// 1. Build, then start a server on an empty data folder with every API key empty (that forces sample mode):
//      PORT=3098 DATA_DIR=<empty folder> ADMIN_KEY=scratch-admin APOLLO_API_KEY= OPENAI_API_KEY= TREG_API_KEY= \
//      SERPAPI_KEY= GOOGLE_MAPS_KEY= PUBLIC_URL=http://127.0.0.1:3098 BASE_PATH= node server/dist/index.js
// 2. node tools/docshots.mjs http://127.0.0.1:3098 scratch-admin <the data folder> <out folder> <folder with node_modules/playwright-core>
//    (playwright-core is not a dependency of this repo: "npm i playwright-core" in any scratch folder; it drives the installed Edge.)
// 3. python tools/docshots-shrink.py <out folder> docs/img   (1200 px wide, 256 colours)
//
// It seeds the sample accounts itself on the first run: Acme Industrial, Harbor Hotels on a free trial, and a month
// of made-up email waterfall rows for the waterfall page.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [BASE, ADMIN, DATA, OUT, PWDIR] = process.argv.slice(2);
const { chromium } = createRequire(path.join(PWDIR, 'x.js'))('playwright-core');
fs.mkdirSync(OUT, { recursive: true });

const adminCookie = `piq_admin=${ADMIN}`;
const call = async (p, { method, body, cookie } = {}) => {
  const r = await fetch(`${BASE}/api${p}`, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return r.json();
};

/* ---- the sample accounts ---- */
let acme = (await call('/admin/clients/acme', { cookie: adminCookie })).client;
if (!acme) {
  acme = (await call('/admin/clients', { cookie: adminCookie, body: { slug: 'acme', name: 'Acme Industrial', trial: false } })).client;
  const p = acme.profile;
  p.company = 'Acme Industrial'; p.sells = 'Custom machined and cast components for OEMs'; p.sells_to = 'Purchasing, sourcing and engineering leaders at industrial OEMs';
  p.industries = ['industrial valves', 'pumps', 'hvac', 'fire protection equipment', 'industrial automation'];
  p.default_titles = ['purchasing manager', 'sourcing manager', 'engineering manager', 'plant manager'];
  p.roles = ['Purchasing', 'Engineering', 'Operations', 'Executive', 'Other'];
  p.templates = { Purchasing: ['Purchasing managers at valve makers in Texas with 100 to 1,000 employees', 'Sourcing leaders at pump manufacturers in the Midwest', 'Supply chain managers at HVAC equipment makers with over $50M revenue'], Engineering: ['Engineering managers at industrial automation companies in Ohio', 'Plant managers at food processing equipment makers'], Markets: ['Fire protection equipment manufacturers in the United States', 'Pump manufacturers in Pennsylvania'] };
  await call('/admin/clients/acme', { method: 'PUT', cookie: adminCookie, body: { profile: p, flags: { email_waterfall: true } } });
  await call('/admin/clients', { cookie: adminCookie, body: { slug: 'harbor-hotels', name: 'Harbor Hotels', trial: false } });
  await call('/admin/clients/harbor-hotels/trial', { cookie: adminCookie, body: { action: 'start', days: 7, credits: 50, max_finders: 1, then: 'lock' } });
  await call('/admin/settings', { method: 'PUT', cookie: adminCookie, body: { support_email: 'support@launchpadinnovations.ai' } });
  // a month of email waterfall lookups for the waterfall page (made-up sample rows, the same shape the app writes)
  const now = Date.now();
  const rows = [];
  const src = [['research:push', 17, 12, 9, 1], ['finder:Valve makers in Texas', 15, 11, 9, 0], ['admin:waterfall', 15, 12, 10, 0]];
  const prov = ['source-a', 'source-b', 'source-c', 'source-d'];
  let k = 0;
  for (const [ctx, tried, found, verified, errors] of src) {
    for (let i = 0; i < tried; i++) {
      k++;
      const t = now - Math.round(((k * 37) % 29 + 0.3 + (i % 5) / 7) * 86400000);
      if (i < errors) rows.push({ t, ctx, p: 'treg', ep: 'people.email.find', ok: 0, ms: 30000, err: 'timed out' });
      else if (i < errors + found) rows.push({ t, ctx, p: 'treg', ep: 'people.email.find', ok: 1, ms: 2400 + ((k * 613) % 3800), cost: 0.009 + ((k * 7) % 5) / 1000, n: 1, kind: prov[k % 4], model: i < errors + verified ? 'verified' : 'unverified' });
      else rows.push({ t, ctx, p: 'treg', ep: 'people.email.find', ok: 1, ms: 5200 + ((k * 331) % 2600), cost: 0, n: 0, model: 'none' });
    }
  }
  rows.sort((a, b) => a.t - b.t);
  fs.appendFileSync(path.join(DATA, 'clients', 'acme', 'usage.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log('seeded acme, harbor-hotels and', rows.length, 'waterfall rows');
}
const KEY = acme.access_key;
const clientCookie = `piq_client=${KEY}`;

const me = await call('/me', { cookie: clientCookie });
if (!me.sample) { console.error('NOT in sample mode: refusing to take docs screenshots.'); process.exit(2); }
console.log('sample mode confirmed for', me.client.name);

/* a finder for the finders screenshot */
const Q = 'Purchasing managers at valve makers in Texas';
const have = await call('/finders', { cookie: clientCookie });
if (!(have.finders || []).length) {
  const ask = await call('/ask', { cookie: clientCookie, body: { q: Q, page: 1, pp: 10 } });
  if (!ask.sample) { console.error('ask did not come back as sample data'); process.exit(2); }
  await call('/finders', { cookie: clientCookie, body: { name: 'Valve makers in Texas · purchasing', q: Q, intent: ask.intent, per_run: 5, start: new Date().toISOString().slice(0, 10), time: '08:00', repeat: 'weekdays', notify: true } });
  console.log('finder created');
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--lang=en-US'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 940 }, deviceScaleFactor: 2, reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US', timezoneId: 'America/New_York' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
// The docs show the product, not the demo banner: take the sample badges and notes out, and show buttons as they are when live.
const CLEAN = () => {
  document.querySelectorAll('.badge').forEach((e) => e.remove());
  [...document.querySelectorAll('.ok, .notice')].filter((e) => /sample/i.test(e.textContent || '')).forEach((e) => e.remove());
  [...document.querySelectorAll('p, span, .hint')].filter((e) => e.children.length <= 2 && /sample/i.test(e.textContent || '')).forEach((e) => e.remove());
  document.querySelectorAll('button[disabled]').forEach((b) => b.removeAttribute('disabled'));
};
const idle = async () => { await page.waitForFunction(() => !document.querySelector('.busy-overlay'), null, { timeout: 30000 }); await page.waitForTimeout(700); };
const fonts = () => page.evaluate(() => document.fonts.ready.then(() => true));
const snap = async (name, height) => {
  await page.setViewportSize({ width: 1280, height });
  await page.waitForTimeout(250);
  await fonts();
  await page.evaluate(CLEAN);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), clip: { x: 0, y: 0, width: 1280, height } });
  console.log('shot', name);
};

/* ---- the client's tabs ---- */
await page.goto(`${BASE}/?key=${KEY}`);
await page.waitForSelector('.ask-stage');
await idle();
await snap('scout-landing', 860);

await page.goto(`${BASE}/?q=${encodeURIComponent(Q)}`);
await page.waitForSelector('.cards .lead');
await idle();
for (const i of [0, 1, 3]) await page.locator('.cards .lead input[type=checkbox]').nth(i).check();
await snap('scout-results', 1150);

await page.goto(`${BASE}/?q=${encodeURIComponent('Fire protection equipment manufacturers in the United States')}`);
await page.waitForSelector('.cards .lead');
await idle();
await snap('scout-companies', 900);
await page.setViewportSize({ width: 1280, height: 860 });
await page.locator('.cards .lead .lead-top .btn').first().click();
await page.waitForSelector('.drawer .plist li');
await page.waitForTimeout(500);
for (const i of [0, 2]) await page.locator('.drawer .plist input[type=checkbox]').nth(i).check();
await page.evaluate(CLEAN);
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(OUT, 'people-panel.png'), clip: { x: 0, y: 0, width: 1280, height: 860 } });
console.log('shot people-panel');
await page.keyboard.press('Escape');

await page.goto(`${BASE}/lookup?q=${encodeURIComponent('Northline Pumps')}`);
await page.waitForSelector('.choices li');
await idle();
await snap('lookup-choices', 760);

await page.goto(`${BASE}/finders`);
await page.waitForSelector('.finder, .emptys');
await idle();
await snap('finders', 480);

/* ---- the agency side, in its light theme ---- */
await ctx.clearCookies();
await ctx.addCookies([{ name: 'piq_admin', value: ADMIN, url: BASE }]);
await page.goto(`${BASE}/login?admin=1`);
await page.evaluate(() => { try { sessionStorage.clear(); localStorage.setItem('piq_admin_theme', 'light'); } catch { /* blocked */ } });

await page.goto(`${BASE}/admin`);
await page.waitForSelector('.kpis');
await page.waitForSelector('.feed li, .feed-tools');
await idle();
await snap('admin-overview', 860);

await page.goto(`${BASE}/admin/clients/acme`);
await page.waitForSelector('.subnav');
await idle();
await snap('admin-client', 640);

await page.goto(`${BASE}/admin/clients/acme?tab=features`);
await page.waitForSelector('.feat-grid');
await idle();
await snap('admin-features', 1290);

await page.goto(`${BASE}/admin/clients/harbor-hotels?tab=trial`);
await page.waitForSelector('#te-ends');
await idle();
await snap('admin-trial', 1120);

await page.goto(`${BASE}/admin/waterfall`);
await page.waitForSelector('.kpis');
await idle();
await snap('admin-waterfall', 1180);

await browser.close();
if (errors.length) { console.error('PAGE ERRORS', errors); process.exit(1); }
console.log('done, no page errors');
