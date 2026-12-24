// Targeted follow-up checks. Usage: node checks.mjs <local|liveperf> <base> <out dir> <pw dir> [admin key]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [MODE, BASE, OUT, PWDIR, ADMIN] = process.argv.slice(2);
const { chromium } = createRequire(path.join(PWDIR, 'x.js'))('playwright-core');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--lang=en-US'] });
const out = {};
const settle = async (page, ms = 700) => { try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch { /* go on */ } try { await page.waitForFunction(() => !document.querySelector('.busy-overlay'), null, { timeout: 30000 }); } catch { /* go on */ } await page.waitForTimeout(ms); };

if (MODE === 'local') {
  const api = async (p) => (await fetch(`${BASE}/api${p}`, { headers: { cookie: `piq_admin=${ADMIN}` } })).json();
  const key = (await api('/admin/clients/acme')).client.access_key;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await ctx.addCookies([{ name: 'piq_client', value: key, url: BASE }]);
  const page = await ctx.newPage();
  const Q2 = encodeURIComponent('Fire protection equipment manufacturers in the United States');

  // 1. what a focused control looks like: style before and after keyboard focus
  const focusLook = async (selector, label) => {
    const el = page.locator(selector).first(); if (!(await el.count())) return `${label}: not found`;
    const read = () => el.evaluate((e) => { const c = getComputedStyle(e); const p = e.closest('form, .ask-pill, .chips, .secret, .search-row') || e.parentElement; const pc = getComputedStyle(p); return { outline: `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}`, shadow: c.boxShadow, border: c.borderColor, bg: c.backgroundColor, color: c.color, pShadow: pc.boxShadow, pBorder: pc.borderColor, pCls: p.className }; });
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const before = await read();
    // reach it with the keyboard so :focus-visible applies
    for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); if (await el.evaluate((e) => e === document.activeElement)) break; }
    const focused = await el.evaluate((e) => e === document.activeElement);
    const after = await read();
    const changed = Object.keys(before).filter((k) => before[k] !== after[k]);
    const box = await el.boundingBox();
    if (box) await page.screenshot({ path: path.join(OUT, `focus-${label}.png`), clip: { x: Math.max(0, box.x - 30), y: Math.max(0, box.y - 20), width: Math.min(700, box.width + 60), height: box.height + 40 } });
    return `${label}: reached=${focused}; changed=[${changed.join(', ') || 'nothing'}]; outline after=${after.outline}; shadow after=${after.shadow.slice(0, 60)}; parent shadow after=${after.pShadow.slice(0, 70)}`;
  };
  out.focus = [];
  await page.goto(`${BASE}/?q=${Q2}`); await settle(page);
  out.focus.push(await focusLook('button.btn.ghost', 'ghost-button'));
  out.focus.push(await focusLook('.ask-pill input, form input[type=text]', 'scout-input'));
  out.focus.push(await focusLook('nav.tabs a >> nth=2', 'tab-link'));
  out.focus.push(await focusLook('.cards .lead input[type=checkbox]', 'card-checkbox'));
  out.focus.push(await focusLook('button.btn.secondary', 'secondary-button'));
  await page.goto(`${BASE}/people`); await settle(page);
  out.focus.push(await focusLook('.rail input[type=text], aside input[type=text], .chips input', 'filter-input'));
  out.focus.push(await focusLook('details.fg summary', 'filter-group-summary'));

  // 2. does a filter group snap shut when its last value is removed?
  const grp = page.locator('details.fg', { hasText: 'Seniority' }).first();
  if (await grp.count()) {
    await grp.locator('summary').click(); await page.waitForTimeout(200);
    const box = grp.locator('input[type=checkbox]').first();
    await box.check(); await page.waitForTimeout(200);
    const openAfterTick = await grp.evaluate((d) => d.open);
    await box.uncheck(); await page.waitForTimeout(300);
    out.filterGroup = { openAfterTick, openAfterUntick: await grp.evaluate((d) => d.open) };
  }
  // 3. Search pressed with no filters, and the same search pressed twice: is anything requested?
  const calls = []; page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/') && r.method() !== 'GET') calls.push(`${r.method()} ${u.pathname.replace(/^.*\/api/, '')}`); });
  await page.goto(`${BASE}/companies`); await settle(page);
  const searchBtn = page.locator('button:has-text("Search")').first();
  await searchBtn.click(); await settle(page, 500);
  out.emptySearch = { requests: [...calls], message: await page.evaluate(() => [...document.querySelectorAll('[role=alert], .err, .hint.warn')].map((e) => e.innerText.slice(0, 80))) };

  // 4. the drawer and the Back button
  await page.goto(`${BASE}/finders`); await settle(page);
  await page.goto(`${BASE}/?q=${Q2}`); await settle(page);
  await page.locator('.cards .lead .lead-top .btn').first().click(); await page.waitForSelector('.drawer .plist li');
  await page.goBack(); await settle(page, 500);
  out.drawerBack = { urlNow: page.url().replace(BASE, ''), drawerStillOpen: (await page.locator('.drawer').count()) > 0, pageHeading: await page.evaluate(() => (document.querySelector('.page h2') || {}).innerText || '') };
  if (out.drawerBack.drawerStillOpen) await page.keyboard.press('Escape');

  // 5. the blocking overlay: is the page behind it still reachable by keyboard, and is it announced?
  await page.goto(`${BASE}/`); await settle(page);
  await page.route('**/api/ask*', async (route) => { await new Promise((r) => setTimeout(r, 4000)); route.continue(); });
  await page.locator('.ask-pill input, form input[type=text]').first().fill('plant managers at pump makers in Ohio');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.busy-overlay', { timeout: 5000 }).catch(() => {});
  out.overlay = await page.evaluate(() => { const o = document.querySelector('.busy-overlay'); if (!o) return { shown: false }; const cs = getComputedStyle(o); return { shown: true, role: o.getAttribute('role'), live: o.getAttribute('aria-live') || (o.querySelector('[aria-live]') ? 'inner' : null), modal: o.getAttribute('aria-modal'), hasButton: !!o.querySelector('button, a'), text: o.innerText.replace(/\s+/g, ' ').slice(0, 120), position: cs.position, bgInert: document.querySelector('#root')?.hasAttribute('inert') || !!document.querySelector('[inert]'), activeEl: document.activeElement?.tagName }; });
  let behind = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); behind.push(await page.evaluate(() => { const a = document.activeElement; return a ? (a.closest('.busy-overlay') ? 'overlay:' : 'PAGE:') + a.tagName.toLowerCase() + ' ' + (a.innerText || a.getAttribute('aria-label') || '').slice(0, 14) : 'none'; })); }
  out.overlay.tabReaches = behind;
  await page.screenshot({ path: path.join(OUT, 'overlay.png') });
  await settle(page, 400);
  // 6. the sticky push bar's share of a phone screen
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await m.addCookies([{ name: 'piq_client', value: key, url: BASE }]);
  const mp = await m.newPage(); await mp.goto(`${BASE}/?q=${encodeURIComponent('Purchasing managers at valve makers in Texas')}`); await settle(mp);
  out.pushbar390 = await mp.evaluate(() => { const b = document.querySelector('.pushbar'); if (!b) return null; const r = b.getBoundingClientRect(); return { height: Math.round(r.height), shareOfViewport: Math.round((r.height / innerHeight) * 100), position: getComputedStyle(b).position }; });
  await mp.screenshot({ path: path.join(OUT, 'results-390-viewport.png') });
  await mp.goto(`${BASE}/finders`); await settle(mp);
  out.finders390 = await mp.evaluate(() => { const f = document.querySelector('.finder'); if (!f) return null; const nm = f.querySelector('.nm'); const tools = f.querySelector('.rowtools'); const a = nm.getBoundingClientRect(), b = tools.getBoundingClientRect(); const overlap = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top); return { nameBox: `${Math.round(a.width)}x${Math.round(a.height)}`, toolsBox: `${Math.round(b.width)}x${Math.round(b.height)}`, overlap, display: getComputedStyle(f).display, cols: getComputedStyle(f).gridTemplateColumns }; });
  await mp.screenshot({ path: path.join(OUT, 'finders-390-viewport.png') });
  await m.close(); await ctx.close();
} else {
  // live: cold loads of the link, nothing else running. Non-GET requests are refused except the link's own sign-in.
  const key = fs.readFileSync(path.join(HERE, 'live-key.txt'), 'utf8').trim();
  out.runs = [];
  for (const [w, h] of [[1440, 900], [1440, 900], [1440, 900], [390, 844], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.route('**/*', (route) => { const rq = route.request(); if (rq.method() !== 'GET' && !new URL(rq.url()).pathname.endsWith('/api/auth/key')) return route.abort(); return route.continue(); });
    const page = await ctx.newPage();
    const timings = [];
    page.on('requestfinished', async (rq) => { const u = new URL(rq.url()); const t = rq.timing(); if (/\/api\//.test(u.pathname) || /assets\//.test(u.pathname) || u.pathname.endsWith('/prospectiq/')) timings.push(`${rq.method()} ${u.pathname.replace(/^.*\/(api|assets)/, '/$1').replace(/index-[^.]+/, 'index')} ${Math.round(t.responseEnd - t.requestStart)}ms(ttfb ${Math.round(t.responseStart - t.requestStart)})`); });
    const t0 = Date.now();
    await page.goto(`${BASE}/?key=${encodeURIComponent(key)}`);
    await page.waitForSelector('nav.tabs', { timeout: 60000 });
    const usable = Date.now() - t0;
    await page.waitForTimeout(1500);
    const perf = await page.evaluate(() => new Promise((resolve) => { const o = { cls: 0 }; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) o.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); new PerformanceObserver((l) => { const e = l.getEntries().pop(); if (e) o.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* none */ } setTimeout(() => { const nav = performance.getEntriesByType('navigation')[0]; const p = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint'); o.ttfb = Math.round(nav.responseStart); o.fcp = p ? Math.round(p.startTime) : 0; o.dcl = Math.round(nav.domContentLoadedEventEnd); o.cls = Math.round(o.cls * 1000) / 1000; resolve(o); }, 600); }));
    out.runs.push({ width: w, usableMs: usable, ...perf, requests: timings.slice(0, 12) });
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, `checks-${MODE}.json`), JSON.stringify(out, null, 1).replace(/([?&]key=)[^&"\s]+/g, '$1[REDACTED]'));
console.log(JSON.stringify(out, null, 1).replace(/([?&]key=)[^&"\s]+/g, '$1[REDACTED]'));
