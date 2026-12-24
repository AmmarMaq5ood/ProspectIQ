// Checks for the QA fixes the audit's own script does not cover.
// Usage: node fixes.mjs <base> <out dir> <pw dir> <admin key>
// Local sample server only. Push answers are faked in the browser; nothing reaches a CRM.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [BASE, OUT, PWDIR, ADMIN] = process.argv.slice(2);
const { chromium } = createRequire(path.join(PWDIR, 'x.js'))('playwright-core');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--lang=en-US'] });
const out = {};
const results = [];
const check = (id, name, pass, detail = '') => { results.push({ id, name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name}${detail ? ' :: ' + detail : ''}`); };
const settle = async (page, ms = 600) => { try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch { /* go on */ } try { await page.waitForFunction(() => !document.querySelector('.busy-overlay'), null, { timeout: 30000 }); } catch { /* go on */ } await page.waitForTimeout(ms); };
const adminApi = async (p) => (await fetch(`${BASE}/api${p}`, { headers: { cookie: `piq_admin=${ADMIN}` } })).json();
const key = (await adminApi('/admin/clients/acme')).client.access_key;
const Q = encodeURIComponent('Purchasing managers at valve makers in Texas');
const QC = encodeURIComponent('Fire protection equipment manufacturers in the United States');

const client = async (vw = 1440, vh = 900, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, locale: 'en-US', ...opts });
  await ctx.addCookies([{ name: 'piq_client', value: key, url: BASE }]);
  return ctx;
};
/** Pretend the account is live and connected (or not), so the Push button can be pressed; every push is answered here. */
const pretendLive = async (ctx, { connected = true, push } = {}) => {
  await ctx.route('**/api/me*', async (route) => {
    const r = await route.fetch(); const j = await r.json();
    j.sample = false; if (j.client) j.client.has_launchpad = connected;
    await route.fulfill({ response: r, json: j });
  });
  await ctx.route('**/api/push/**', async (route) => { const a = push(); await route.fulfill({ status: a.status || 200, contentType: 'application/json', body: JSON.stringify(a.body) }); });
};

/* ---------- 1. links without an address [A-1] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  await page.goto(`${BASE}/`); await settle(page);
  const bare = await page.evaluate(() => [...document.querySelectorAll('a')].filter((a) => !a.hasAttribute('href')).length);
  check('A-1', 'landing: no link without an address', bare === 0, `${bare} left`);
  const acts = await page.evaluate(() => [...document.querySelectorAll('a[role=button]')].filter((a) => a.tabIndex === 0).length);
  check('A-1', 'landing: action links are in the tab order', acts > 0, `${acts} focusable`);
  // pick a template with the keyboard
  await page.locator('.ptabs button', { hasText: 'Templates' }).click();
  const tpl = page.locator('.tpl a[role=button]').first();
  if (await tpl.count()) {
    await tpl.focus(); await page.keyboard.press('Enter'); await settle(page);
    check('A-1', 'Enter on a template runs the search', /[?&]q=/.test(page.url()), page.url().replace(BASE, '').slice(0, 60));
  } else check('A-1', 'Enter on a template runs the search', false, 'no template found');
  for (const p of ['/people', '/companies', '/finders', '/activity', '/local', `/?q=${Q}`]) {
    await page.goto(`${BASE}${p}`); await settle(page);
    const n = await page.evaluate(() => [...document.querySelectorAll('a')].filter((a) => !a.hasAttribute('href')).length);
    check('A-1', `${p.slice(0, 12)}: no link without an address`, n === 0, `${n} left`);
  }
  // pager with the keyboard
  await page.goto(`${BASE}/?q=${Q}`); await settle(page);
  const next = page.locator('.pager a[role=button]', { hasText: 'Next' });
  if (await next.count()) {
    const dis = await next.getAttribute('aria-disabled');
    if (!dis) { await next.focus(); await page.keyboard.press(' '); await settle(page); check('A-1', 'Space on Next changes the page', /page=2/.test(page.url()), page.url().replace(BASE, '').slice(-20)); }
    else check('A-1', 'Next is marked disabled on a single page', dis === 'true');
  }
  const prevDis = await page.locator('.pager a[role=button]', { hasText: 'Previous' }).first().evaluate((a) => ({ dis: a.getAttribute('aria-disabled'), tab: a.tabIndex })).catch(() => null);
  out.pagerPrev = prevDis;
  await ctx.close();
}

/* ---------- 2. push that writes nothing, fails, or is partial [W-1, F-1] ---------- */
{
  let answer = { body: { results: [], errors: ['Launchpad is not connected for this client.'], links: [], bd: '' } };
  let pushes = 0;
  const ctx = await client(); await pretendLive(ctx, { push: () => { pushes++; return answer; } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?q=${Q}`); await settle(page);
  const boxes = page.locator('.cards .lead input[type=checkbox]');
  await boxes.nth(0).check(); await boxes.nth(1).check();
  const btn = page.locator('.pushbar button', { hasText: 'Push to Launchpad' });
  check('W-1', 'push button is on for a connected live account', await btn.isEnabled());
  await btn.click(); await settle(page);
  const red = await page.locator('.err', { hasText: 'Nothing was pushed' }).count();
  const green = await page.locator('.ok', { hasText: 'Pushed to Launchpad' }).count();
  const ticked = await page.locator('.cards .lead input[type=checkbox]:checked').count();
  check('W-1', 'nothing written: red "Nothing was pushed", no green', red === 1 && green === 0, `red=${red} green=${green}`);
  check('W-1', 'nothing written: the reason is shown', (await page.locator('.err', { hasText: 'not connected' }).count()) > 0);
  check('W-1', 'nothing written: ticks are kept', ticked === 2, `${ticked} ticked`);
  await page.screenshot({ path: path.join(OUT, 'push-nothing.png') });

  // a refused request: the error sits in the bar
  answer = { status: 500, body: { error: 'Launchpad did not answer. Try again in a minute.' } };
  await page.locator('.pushbar button', { hasText: 'Push to Launchpad' }).click(); await settle(page);
  const inBar = await page.locator('.pushbar .push-err').innerText().catch(() => '');
  const y = await page.evaluate(() => { const e = document.querySelector('.pushbar .push-err'); if (!e) return null; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  check('F-1', 'failed push: the error is in the push bar and on screen', /did not answer/.test(inBar) && y === true, inBar.slice(0, 80));
  check('F-1', 'failed push: ticks are kept', (await page.locator('.cards .lead input[type=checkbox]:checked').count()) === 2);
  await page.screenshot({ path: path.join(OUT, 'push-failed.png') });

  // partial: one written, one not
  answer = { body: { results: [{ company: { name: 'Lone Star Valve', id: 'c1' }, contacts: [{ name: 'Dana Reyes', role: 'Buyer', id: 'k1', new: true, email: 'dana@example.com' }], note_added: true, opportunity: { id: 'o1', name: 'Lone Star Valve', created: true }, log: [] }], errors: ['Morgan L. could not be added: the email is already on another record.'], links: [{ company: '', opportunity: '', contacts: [''] }], bd: '', credits_spent: 1, credits_left: 99 } };
  await page.locator('.pushbar button', { hasText: 'Push to Launchpad' }).click(); await settle(page);
  const okN = await page.locator('.ok', { hasText: 'Pushed to Launchpad' }).count();
  const errN = await page.locator('.err', { hasText: 'One problem' }).count();
  check('W-1', 'partial push: success and the problem are separate notices', okN === 1 && errN === 1, `ok=${okN} err=${errN}`);
  check('W-1', 'partial push: ticks are cleared', (await page.locator('.cards .lead input[type=checkbox]:checked').count()) === 0);
  await page.screenshot({ path: path.join(OUT, 'push-partial.png') });
  out.pushCalls = pushes;
  await ctx.close();

  // not connected: the button is off and says why
  const c2 = await client(); await pretendLive(c2, { connected: false, push: () => ({ body: {} }) });
  const p2 = await c2.newPage(); await p2.goto(`${BASE}/?q=${Q}`); await settle(p2);
  await p2.locator('.cards .lead input[type=checkbox]').first().check();
  const off = await p2.locator('.pushbar button', { hasText: 'Push to Launchpad' }).isDisabled();
  const why = await p2.locator('.pushbar .warn', { hasText: 'not connected' }).count();
  check('W-1', 'not connected: Push is off and the bar says why', off && why === 1);
  await c2.close();
}

/* ---------- 3. busy: Push is off while a request runs; a long search can be stopped [F-2] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  await page.goto(`${BASE}/`); await settle(page);
  await page.route('**/api/ask*', async (route) => { await new Promise((r) => setTimeout(r, 22000)); route.continue().catch(() => {}); });
  await page.locator('.ask-pill input').first().fill('plant managers at pump makers in Ohio');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.busy-overlay');
  const early = await page.locator('.busy-overlay button').count();
  await page.waitForSelector('.busy-long', { timeout: 20000 });
  const text = await page.locator('.busy-long').innerText();
  const stop = page.locator('.busy-overlay button', { hasText: 'Stop waiting' });
  check('F-2', 'no stop button in the first seconds, "Still working" after 15 s', early === 0 && /Still working/.test(text), text.slice(0, 60));
  await page.screenshot({ path: path.join(OUT, 'overlay-long.png') });
  await stop.click(); await page.waitForTimeout(500);
  const gone = (await page.locator('.busy-overlay').count()) === 0;
  const msg = await page.locator('.err').first().innerText().catch(() => '');
  const inertLeft = await page.evaluate(() => document.querySelectorAll('[inert]').length);
  check('F-2', 'Stop waiting closes the card and says what happened', gone && /stopped/.test(msg), msg.slice(0, 70));
  check('F-2', 'the page is usable again after the card closes', inertLeft === 0, `${inertLeft} inert`);
  await ctx.close();
}

/* ---------- 4. finders: Run now and Remove ask in the page [W-4] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  const posts = []; page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\/finders/.test(r.url())) posts.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^.*\/api/, '')}`); });
  let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  await page.goto(`${BASE}/finders`); await settle(page);
  const row = page.locator('.finder').first();
  const name = (await row.locator('.nm').innerText()).split('\n')[0].replace(/\s*(Active|Paused)\s*$/, '').trim();
  await row.locator('button', { hasText: 'Run now' }).click(); await page.waitForTimeout(300);
  const q1 = await row.locator('.confirm').innerText().catch(() => '');
  check('W-4', 'Run now asks first, naming the finder and the cost', posts.length === 0 && q1.includes(name) && /up to \d+/.test(q1), q1.replace(/\n/g, ' ').slice(0, 150));
  await page.screenshot({ path: path.join(OUT, 'finder-run-confirm.png') });
  await row.locator('.confirm button', { hasText: 'Cancel' }).click(); await page.waitForTimeout(200);
  check('W-4', 'Cancel closes the question without running', posts.length === 0 && (await row.locator('.confirm').count()) === 0);
  await row.locator('button', { hasText: 'Remove' }).click(); await page.waitForTimeout(300);
  const q2 = await row.locator('.confirm.danger').innerText().catch(() => '');
  check('W-4', 'Remove asks in the page, naming the finder; no browser dialog', dialogs === 0 && q2.includes(name) && posts.length === 0, q2.replace(/\n/g, ' ').slice(0, 120));
  await page.screenshot({ path: path.join(OUT, 'finder-remove-confirm.png') });
  await row.locator('.confirm button', { hasText: 'Keep it' }).click();
  // and the run itself still works (sample mode: nothing is written)
  await row.locator('button', { hasText: 'Run now' }).click(); await row.locator('.confirm button', { hasText: 'Yes, run it' }).click(); await settle(page);
  check('W-4', 'confirming runs the finder once', posts.filter((p) => /\/run$/.test(p)).length === 1, posts.join(', '));
  out.finderRunNotice = (await page.locator('.ok, .err').first().innerText().catch(() => '')).slice(0, 100);
  await ctx.close();
}

/* ---------- 5. Research: a failed search can be run again [W-2] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  let n = 0;
  await page.route('**/api/search*', async (route) => { n++; if (n === 1) return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The research database did not answer.' }) }); return route.continue(); });
  await page.goto(`${BASE}/companies`); await settle(page);
  await page.locator('.sugg a[role=button]').first().click(); await settle(page);
  const failed = await page.locator('.err', { hasText: 'did not answer' }).count();
  const again = page.locator('.err button', { hasText: 'Try again' });
  check('W-2', 'a failed search shows the error with Try again', failed === 1 && (await again.count()) === 1);
  await page.locator('.rail button[type=submit]').click(); await settle(page);
  check('W-2', 'pressing Search again re-runs the same search', n === 2 && (await page.locator('.rhead').count()) > 0, `${n} requests`);
  await ctx.close();
}

/* ---------- 6. Lookup: findings do not follow to the next company [W-3] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  const sent = []; page.on('request', (r) => { if (/\/api\/lookup/.test(r.url()) && r.method() === 'POST') sent.push(JSON.parse(r.postData() || '{}')); });
  await page.goto(`${BASE}/lookup`); await settle(page);
  await page.locator('details.lookup-more summary').click();
  await page.locator('#imports').fill('14 shipments in 12 months, HTS 8481');
  await page.locator('.search-row input').fill('flowserve.com'); await page.keyboard.press('Enter'); await settle(page);
  if (await page.locator('.choices button').count()) { await page.locator('.choices button').first().click(); await settle(page); }
  const first = sent[sent.length - 1];
  await page.locator('.search-row input').fill('emerson.com'); await page.keyboard.press('Enter'); await settle(page);
  if (await page.locator('.choices button').count()) { await page.locator('.choices button').first().click(); await settle(page); }
  const second = sent[sent.length - 1];
  const field = await page.locator('#imports').inputValue();
  check('W-3', 'findings go with the company they were typed for', /14 shipments/.test(first?.imports || ''), `first: "${(first?.imports || '').slice(0, 30)}"`);
  check('W-3', 'the next company is looked up without them and the box is empty', (second?.imports || '') === '' && field === '', `second: "${second?.imports || ''}" field: "${field}"`);
  out.lookupRequests = sent.map((s) => `${s.q} | imports=${(s.imports || '').length} chars`);
  await ctx.close();
}

/* ---------- 7. phone and tablet layout [R-1..R-8, D-1] ---------- */
{
  const m = await client(390, 844, { hasTouch: true }); const mp = await m.newPage();
  await mp.goto(`${BASE}/`); await settle(mp);
  const land = await mp.evaluate(() => { const i = document.querySelector('.ask-pill'); const h = document.querySelector('.ask-stage h2'); return { promptTop: Math.round(i.getBoundingClientRect().top), h2: getComputedStyle(h).fontSize, overflow: document.documentElement.scrollWidth - innerWidth }; });
  check('R-3', 'phone: the Scout prompt starts in the top half', land.promptTop < 422, `top ${land.promptTop} of 844, heading ${land.h2}`);
  await mp.screenshot({ path: path.join(OUT, 'landing-390.png') });
  await mp.goto(`${BASE}/people`); await settle(mp);
  const fs16 = await mp.evaluate(() => [...document.querySelectorAll('.rail input[type=text], .rail input[type=number], .rail select, .chips input')].map((e) => parseFloat(getComputedStyle(e).fontSize)));
  check('R-6', 'phone: filter fields are 16px (no zoom on focus)', fs16.length > 0 && fs16.every((x) => x >= 16), `${fs16.length} fields, min ${Math.min(...fs16)}`);
  for (const p of ['/usage', '/finders', '/activity', `/?q=${Q}`]) {
    await mp.goto(`${BASE}${p}`); await settle(mp);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check('R-4', `phone ${p.slice(0, 10)}: the page does not scroll sideways`, over <= 0, `${over}px`);
  }
  await mp.goto(`${BASE}/?q=${Q}`); await settle(mp);
  const bar = await mp.evaluate(() => { const b = document.querySelector('.pushbar'); const c = document.querySelector('.card'); const r = b.getBoundingClientRect(), k = c.getBoundingClientRect(); return { h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), cardLeft: Math.round(k.left), cardRight: Math.round(k.right) }; });
  check('D-1', 'phone: push bar no taller than 130px and no wider than the cards', bar.h <= 130 && bar.left >= bar.cardLeft - 1 && bar.right <= bar.cardRight + 1, JSON.stringify(bar));
  await m.close();
  const d = await client(1280, 800); const dp = await d.newPage(); await dp.goto(`${BASE}/?q=${Q}`); await settle(dp);
  const bar2 = await dp.evaluate(() => { const b = document.querySelector('.pushbar'); const c = document.querySelector('.card'); const r = b.getBoundingClientRect(), k = c.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), cardLeft: Math.round(k.left), cardRight: Math.round(k.right) }; });
  check('D-1', 'desktop: push bar lines up with the cards', bar2.left === bar2.cardLeft && bar2.right === bar2.cardRight, JSON.stringify(bar2));
  await dp.screenshot({ path: path.join(OUT, 'results-1280.png') });
  // muted text and placeholder contrast
  const col = await dp.evaluate(() => { const s = getComputedStyle(document.documentElement); return { muted: s.getPropertyValue('--muted').trim(), good: s.getPropertyValue('--good-text').trim() }; });
  check('A-3', 'muted text colour is the darker one', col.muted === '#686582', JSON.stringify(col));
  // logo: the dark files are not fetched in the client app
  const imgs = await dp.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\/logo\//.test(e.name)).map((e) => `${e.name.split('/').pop()} ${e.transferSize || e.encodedBodySize}`));
  check('P-3', 'client app fetches only the light logo files', imgs.length > 0 && !imgs.some((x) => /-dark/.test(x)), imgs.join(', '));
  await d.close();
}

/* ---------- 8. admin: tablet, phone, links, dark pills [R-2, R-8, A-4, D-4] ---------- */
{
  const mk = async (w, h) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); await ctx.addCookies([{ name: 'piq_admin', value: ADMIN, url: BASE }]); return ctx; };
  const t = await mk(768, 1024); const tp = await t.newPage(); await tp.goto(`${BASE}/admin`); await settle(tp);
  const side = await tp.evaluate(() => { const s = document.querySelector('.side'); const m = document.querySelector('.main'); return { sideH: Math.round(s.getBoundingClientRect().height), mainTop: Math.round(m.getBoundingClientRect().top), over: document.documentElement.scrollWidth - innerWidth }; });
  check('R-2', 'tablet admin: content starts in the first screen', side.mainTop < 400 && side.over <= 0, JSON.stringify(side));
  await tp.screenshot({ path: path.join(OUT, 'admin-768.png') });
  for (const p of ['/admin/costs', '/admin/clients']) { await tp.goto(`${BASE}${p}`); await settle(tp); const o = await tp.evaluate(() => document.documentElement.scrollWidth - innerWidth); check('R-4', `tablet ${p}: no sideways scroll`, o <= 0, `${o}px`); }
  await t.close();
  const ph = await mk(390, 844); const pp = await ph.newPage();
  for (const p of ['/admin', '/admin/clients', '/admin/costs', '/admin/settings']) { await pp.goto(`${BASE}${p}`); await settle(pp); const o = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth); check('R-2', `phone ${p}: no sideways scroll`, o <= 0, `${o}px`); }
  await pp.goto(`${BASE}/admin`); await settle(pp); await pp.screenshot({ path: path.join(OUT, 'admin-390.png') });
  await ph.close();
  const w = await mk(1024, 768); const wp = await w.newPage(); await wp.goto(`${BASE}/admin`); await settle(wp);
  const tiles = await wp.evaluate(() => [...document.querySelectorAll('.kpis .kpi')].map((k) => { const v = k.querySelector('.v'); return { w: Math.round(k.getBoundingClientRect().width), clipped: v ? v.scrollWidth > v.clientWidth + 1 : false }; }));
  check('R-8', '1024 admin: tiles are at least 150px and no number is clipped', tiles.length > 0 && tiles.every((x) => x.w >= 150 && !x.clipped), `${tiles.length} tiles, min ${Math.min(...tiles.map((x) => x.w))}px`);
  // keyboard: client name is a link
  const links = await wp.evaluate(() => [...document.querySelectorAll('table.clients .nm a')].map((a) => a.getAttribute('href')));
  check('A-4', 'admin: each client name is a link', links.length > 0 && links.every((h) => /\/admin\/clients\//.test(h || '')), `${links.length} links`);
  await wp.locator('table.clients .nm a').first().focus(); await wp.keyboard.press('Enter'); await settle(wp);
  check('A-4', 'Enter on a client name opens the client', /\/admin\/clients\/[^/]+$/.test(new URL(wp.url()).pathname), new URL(wp.url()).pathname);
  // dark theme pills
  await wp.goto(`${BASE}/admin/clients`); await settle(wp);
  await wp.evaluate(() => { document.documentElement.dataset.adminTheme = 'dark'; }); await wp.waitForTimeout(300);
  const pills = await wp.evaluate(() => [...document.querySelectorAll('.pill.good, .pill.bad')].slice(0, 6).map((p) => { const c = getComputedStyle(p); return { cls: p.className, bg: c.backgroundColor, color: c.color }; }));
  check('D-4', 'dark admin: status pills keep a background', pills.length > 0 && pills.every((p) => p.bg !== 'rgba(0, 0, 0, 0)'), JSON.stringify(pills.slice(0, 2)));
  await wp.screenshot({ path: path.join(OUT, 'admin-dark-clients.png') });
  await w.close();
}

/* ---------- 9. Activity wording [M-6] ---------- */
{
  const ctx = await client(); const page = await ctx.newPage();
  const seen = [];
  for (const k of ['', 'push', 'search', 'finder', 'lookup', 'credits']) { await page.goto(`${BASE}/activity${k ? `?kind=${k}` : ''}`); await settle(page, 300); seen.push((await page.locator('.rhead .n').innerText().catch(() => '')).replace(/\s+/g, ' ').trim()); }
  check('M-6', 'Activity counts read correctly', !seen.some((s) => /pushs|searchs|creditss|\b1 events\b|\b1 \w+s\b/.test(s)), seen.join(' | '));
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(path.join(OUT, 'fixes.json'), JSON.stringify({ results, out }, null, 1));
console.log(`\n${results.length - failed.length} of ${results.length} checks pass`);
console.log(JSON.stringify(out, null, 1));
