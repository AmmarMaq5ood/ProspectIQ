// Read-only UI/UX inspection of ProspectIQ through headless Edge.
// Usage: node audit.mjs <local|live> <base> <out dir> <dir with node_modules/playwright-core> [admin key for local]
// The access key is read from live-key.txt (live) or asked from the local admin API; it is never printed.
// In live mode every request that is not a GET is refused before it leaves the browser, except the sign-in
// call the link itself makes, so nothing is searched, saved or pushed on the live account.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [MODE, BASE, OUT, PWDIR, ADMIN] = process.argv.slice(2);
const { chromium } = createRequire(path.join(PWDIR, 'x.js'))('playwright-core');
fs.mkdirSync(OUT, { recursive: true });
const redact = (s) => String(s).replace(/([?&](key|k)=)[^&\s"']+/g, '$1[REDACTED]');
const log = (...a) => console.log(redact(a.join(' ')));

const VIEWPORTS = [['1440', 1440, 900], ['1280', 1280, 800], ['768', 768, 1024], ['390', 390, 844]];

/* ---- what is measured on a page (runs in the page) ---- */
const MEASURE = () => {
  const vw = document.documentElement.clientWidth;
  const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
  const sel = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); if (c) s += '.' + c; return s; };
  const txt = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  // horizontal overflow and who causes it
  const overflowX = document.documentElement.scrollWidth - vw;
  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && r.left < vw) {
      let p = el.parentElement, clipped = false;
      while (p && p !== document.documentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { clipped = true; break; } p = p.parentElement; }
      if (!clipped) offenders.push(`${sel(el)} right=${Math.round(r.right)}`);
    }
  }
  // scroll containers the user has to swipe sideways
  const sideScroll = [...document.querySelectorAll('body *')].filter((el) => vis(el) && el.scrollWidth > el.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)).map((el) => `${sel(el)} ${el.clientWidth}/${el.scrollWidth}`);
  const clippedText = [...document.querySelectorAll('body *')].filter((el) => vis(el) && el.scrollWidth > el.clientWidth + 4 && getComputedStyle(el).overflowX === 'hidden' && getComputedStyle(el).textOverflow !== 'ellipsis' && txt(el).length > 0 && el.children.length < 3).map((el) => `${sel(el)} ${el.clientWidth}/${el.scrollWidth}`);
  // landmarks, headings, title
  const count = (q) => [...document.querySelectorAll(q)].filter(vis).length;
  const landmarks = { header: count('header'), nav: count('nav'), main: count('main,[role=main]'), footer: count('footer'), aside: count('aside'), dialog: count('[role=dialog],dialog') };
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5')].filter(vis).map((h) => `${h.tagName.toLowerCase()}:${txt(h).slice(0, 34)}`);
  // names and labels
  const labelOf = (el) => {
    if (el.getAttribute('aria-label')) return 'aria-label';
    const lb = el.getAttribute('aria-labelledby'); if (lb && lb.split(/\s+/).some((id) => document.getElementById(id))) return 'aria-labelledby';
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return 'label-for';
    if (el.closest('label')) return 'wrapped';
    if (el.getAttribute('title')) return 'title';
    return '';
  };
  const fields = [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(vis);
  const unlabelled = fields.filter((el) => !labelOf(el)).map((el) => `${sel(el)}${el.getAttribute('placeholder') ? ' (placeholder only)' : ''}`);
  const controls = [...document.querySelectorAll('button,a,[role=button],[role=switch],[role=tab],[role=checkbox]')].filter(vis);
  const nameOf = (el) => el.getAttribute('aria-label') || txt(el) || el.getAttribute('title') || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ');
  const unnamed = controls.filter((el) => !nameOf(el)).map(sel);
  const anchorsNoHref = [...document.querySelectorAll('a:not([href])')].filter(vis);
  const clickableNonControls = [...document.querySelectorAll('tr,div,span,li,td')].filter((el) => vis(el) && getComputedStyle(el).cursor === 'pointer' && !el.closest('button,a,label,select,input,summary,[role]') && !el.querySelector('button,a,input'));
  const imgsNoAlt = [...document.querySelectorAll('img:not([alt])')].filter(vis).length;
  // tap targets and small text
  const targets = [...new Set([...controls, ...fields])];
  const sizes = targets.map((el) => { const r = el.getBoundingClientRect(); const box = el.matches('input[type=checkbox],input[type=radio]') && el.closest('label') ? el.closest('label').getBoundingClientRect() : r; return { s: sel(el), w: Math.round(box.width), h: Math.round(box.height) }; });
  const under44 = sizes.filter((x) => x.w < 44 || x.h < 44);
  const under24 = sizes.filter((x) => x.w < 24 || x.h < 24);
  const smallText = {};
  const contrast = {};
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const parse = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(/[, /]+/).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
  const bgOf = (el) => { let stack = []; let p = el; let img = false; while (p && p.nodeType === 1) { const cs = getComputedStyle(p); if (cs.backgroundImage && cs.backgroundImage !== 'none') img = true; const c = parse(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } p = p.parentElement; } let base = [243, 241, 251]; for (const c of stack.reverse()) base = over(c, base); return { rgb: base, img }; };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t.length < 2) continue;
    const el = n.parentElement; if (!el || !vis(el)) continue;
    const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize);
    if (fs < 12) smallText[`${fs}px ${sel(el)}`] = (smallText[`${fs}px ${sel(el)}`] || 0) + 1;
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const fgc = over(fg, bg.rgb);
    const ratio = (Math.max(lum(fgc), lum(bg.rgb)) + 0.05) / (Math.min(lum(fgc), lum(bg.rgb)) + 0.05);
    const large = fs >= 24 || (fs >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) {
      const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
      const k = `${hex(fgc)} on ${hex(bg.rgb)}${bg.img ? ' (over a picture or gradient: approximate)' : ''} = ${ratio.toFixed(2)} (needs ${need})`;
      if (!contrast[k]) contrast[k] = { n: 0, eg: `${sel(el)} ${Math.round(fs)}px "${t.slice(0, 28)}"` };
      contrast[k].n++;
    }
  }
  const top = document.querySelector('header.top'); const topCs = top ? getComputedStyle(top) : null;
  return {
    title: document.title, vw, overflowX, offenders: offenders.slice(0, 6), sideScroll: sideScroll.slice(0, 6), clippedText: clippedText.slice(0, 5),
    landmarks, headings: headings.slice(0, 14), fields: fields.length, unlabelled: unlabelled.slice(0, 10), unlabelledCount: unlabelled.length,
    controls: controls.length, unnamed: unnamed.slice(0, 8), unnamedCount: unnamed.length, anchorsNoHref: anchorsNoHref.length, anchorsNoHrefEg: anchorsNoHref.slice(0, 4).map((a) => `${sel(a)} "${txt(a).slice(0, 20)}" tabindex=${a.getAttribute('tabindex')}`),
    clickableNonControls: clickableNonControls.slice(0, 5).map(sel), clickableNonControlsCount: clickableNonControls.length, imgsNoAlt,
    targets: targets.length, under44: under44.length, under24: under24.length, under24Eg: under24.slice(0, 6).map((x) => `${x.s} ${x.w}x${x.h}`), smallestEg: under44.sort((a, b) => a.h * a.w - b.h * b.w).slice(0, 6).map((x) => `${x.s} ${x.w}x${x.h}`),
    smallText: Object.entries(smallText).slice(0, 8).map(([k, v]) => `${k} x${v}`), contrast: Object.entries(contrast).sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, v]) => `${k} x${v.n} e.g. ${v.eg}`),
    sticky: top ? { position: topCs.position, height: Math.round(top.getBoundingClientRect().height), share: Math.round((top.getBoundingClientRect().height / innerHeight) * 100) } : null,
    docHeight: document.documentElement.scrollHeight, htmlLang: document.documentElement.lang,
  };
};

const PERF = () => new Promise((resolve) => {
  const out = { cls: 0, lcp: 0, fcp: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) out.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
  try { new PerformanceObserver((l) => { const e = l.getEntries().pop(); if (e) { out.lcp = Math.round(e.startTime); out.lcpEl = e.element ? e.element.tagName.toLowerCase() + '.' + (e.element.className || '').toString().split(' ')[0] : ''; } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* unsupported */ }
  setTimeout(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paint = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
    out.fcp = paint ? Math.round(paint.startTime) : 0;
    out.dcl = nav ? Math.round(nav.domContentLoadedEventEnd) : 0; out.load = nav ? Math.round(nav.loadEventEnd) : 0; out.ttfb = nav ? Math.round(nav.responseStart) : 0;
    const res = performance.getEntriesByType('resource');
    const kind = (r) => (/\.js(\?|$)/.test(r.name) ? 'js' : /\.css(\?|$)|css2\?/.test(r.name) ? 'css' : /\.(woff2?|ttf)/.test(r.name) ? 'font' : /\.(png|jpg|svg|ico|webp)/.test(r.name) ? 'img' : /\/api\//.test(r.name) ? 'api' : 'other');
    out.res = {};
    for (const r of res) { const k = kind(r); out.res[k] = out.res[k] || { n: 0, transfer: 0, decoded: 0 }; out.res[k].n++; out.res[k].transfer += r.transferSize || 0; out.res[k].decoded += r.decodedBodySize || 0; }
    out.cls = Math.round(out.cls * 1000) / 1000;
    out.third = [...new Set(res.map((r) => new URL(r.name).host).filter((h) => h !== location.host))];
    resolve(out);
  }, 1200);
});

/* ---- a keyboard walk: Tab through the page and note what gets focus and whether it shows ---- */
async function tabWalk(page, steps = 28) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement && document.activeElement.blur(); });
  const seen = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      const c = (el.getAttribute('class') || '').trim().split(/\s+/).slice(0, 2).join('.');
      return { s: el.tagName.toLowerCase() + (c ? '.' + c : ''), name: (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 26), ring: !!ring, outline: `${cs.outlineStyle} ${cs.outlineWidth}`, inView: r.top >= 0 && r.bottom <= innerHeight + 2, w: Math.round(r.width) };
    });
    if (!info) continue;
    seen.push(info);
  }
  return seen;
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--lang=en-US'] });
const report = { mode: MODE, base: BASE, pages: {}, notes: [] };
const blocked = [];
const pageErrors = [];

async function context(vp, { cookies = [], reduced = false } = {}) {
  const [, width, height] = vp;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'America/New_York', reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: width < 800, isMobile: false });
  if (cookies.length) await ctx.addCookies(cookies.map((c) => ({ ...c, url: BASE })));
  if (MODE === 'live') {
    await ctx.route('**/*', (route) => {
      const req = route.request(); const u = new URL(req.url());
      if (req.method() !== 'GET' && req.method() !== 'HEAD' && !u.pathname.endsWith('/api/auth/key')) { blocked.push(`${req.method()} ${u.pathname.replace(/^.*\/api/, '/api')}`); return route.abort(); }
      return route.continue();
    });
  }
  return ctx;
}

async function settle(page, ms = 900) {
  try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch { /* keep going */ }
  try { await page.waitForFunction(() => !document.querySelector('.busy-overlay'), null, { timeout: 30000 }); } catch { /* keep going */ }
  await page.waitForTimeout(ms);
}

async function visit(name, vp, url, opts = {}) {
  const ctx = await context(vp, opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${name}@${vp[0]}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`${name}@${vp[0]} console: ${redact(m.text()).slice(0, 160)}`); });
  await page.goto(BASE + url);
  await settle(page);
  if (opts.act) { await opts.act(page); await settle(page, 700); }
  const m = await page.evaluate(MEASURE);
  m.url = redact(page.url().replace(BASE, ''));
  if (opts.perf) m.perf = await page.evaluate(PERF);
  if (opts.walk) m.walk = await tabWalk(page, opts.walk === true ? 28 : opts.walk);
  if (opts.extra) m.extra = await opts.extra(page);
  if (opts.shot !== false) await page.screenshot({ path: path.join(OUT, `${name}-${vp[0]}.png`), fullPage: opts.full !== false && vp[1] < 1000 });
  report.pages[name] = report.pages[name] || {};
  report.pages[name][vp[0]] = m;
  await ctx.close();
  return m;
}

const click = (text) => async (page) => { const b = page.locator(`button:has-text("${text}"), a:has-text("${text}")`).first(); if (await b.count()) await b.click(); };

if (MODE === 'local') {
  const adminCookie = { name: 'piq_admin', value: ADMIN };
  const api = async (p) => (await fetch(`${BASE}/api${p}`, { headers: { cookie: `piq_admin=${ADMIN}` } })).json();
  const key = async (slug) => (await api(`/admin/clients/${slug}`)).client.access_key;
  const K = { acme: await key('acme'), trial: await key('harbor-hotels'), ended: await key('ended-co') };
  const linkSecret = new URL((await api('/admin/link')).url.replace('{{location.id}}', 'x')).searchParams.get('k');
  const C = (k) => [{ name: 'piq_client', value: k }];
  const Q1 = encodeURIComponent('Purchasing managers at valve makers in Texas');
  const Q2 = encodeURIComponent('Fire protection equipment manufacturers in the United States');

  const pages = [
    ['scout-landing', '/', { cookies: C(K.acme), walk: true, perf: true }],
    ['scout-results-people', `/?q=${Q1}`, { cookies: C(K.acme), walk: 40 }],
    ['scout-results-ticked', `/?q=${Q1}`, { cookies: C(K.acme), act: async (p) => { for (const i of [0, 1]) await p.locator('.cards .lead input[type=checkbox]').nth(i).check(); } }],
    ['scout-results-companies', `/?q=${Q2}`, { cookies: C(K.acme) }],
    ['people-drawer', `/?q=${Q2}`, { cookies: C(K.acme), act: async (p) => { await p.locator('.cards .lead .lead-top .btn').first().click(); await p.waitForSelector('.drawer .plist li'); },
      extra: async (p) => {
        const d = await p.evaluate(() => { const dr = document.querySelector('.drawer'); const cs = getComputedStyle(dr); return { role: dr.getAttribute('role'), modal: dr.getAttribute('aria-modal'), labelled: dr.getAttribute('aria-label') || dr.getAttribute('aria-labelledby'), width: Math.round(dr.getBoundingClientRect().width), vw: innerWidth, focusInside: dr.contains(document.activeElement), active: document.activeElement.tagName, bodyOverflow: getComputedStyle(document.body).overflow, backdrop: !!document.querySelector('.drawer-back, .drawer-bg, .scrim, .overlay') }; });
        // does Tab stay inside?
        let left = false; for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => document.querySelector('.drawer')?.contains(document.activeElement)))) { left = true; break; } }
        d.tabLeavesDrawer = left;
        await p.keyboard.press('Escape'); await p.waitForTimeout(400);
        d.escapeCloses = !(await p.locator('.drawer').count());
        d.focusAfterClose = await p.evaluate(() => { const a = document.activeElement; return a ? a.tagName.toLowerCase() + '.' + (a.className || '') + ' "' + (a.innerText || '').slice(0, 16) + '"' : 'none'; });
        return d;
      } }],
    ['research-people', '/people', { cookies: C(K.acme), walk: true }],
    ['research-companies', '/companies', { cookies: C(K.acme) }],
    ['research-industries', '/industries', { cookies: C(K.acme) }],
    ['lookup-empty', '/lookup', { cookies: C(K.acme) }],
    ['lookup-choices', `/lookup?q=${encodeURIComponent('Northline Pumps')}`, { cookies: C(K.acme) }],
    ['lookup-result', `/lookup?q=${encodeURIComponent('northlinepumps.example.com')}`, { cookies: C(K.acme) }],
    ['local-empty', '/local', { cookies: C(K.acme) }],
    ['local-results', `/local?what=hotels&where=Miami`, { cookies: C(K.acme) }],
    ['finders', '/finders', { cookies: C(K.acme), walk: true }],
    ['finders-empty-trial', '/finders', { cookies: C(K.trial) }],
    ['targeting', '/targeting', { cookies: C(K.acme), walk: true }],
    ['activity', '/activity', { cookies: C(K.acme) }],
    ['usage', '/usage', { cookies: C(K.acme) }],
    ['trial-header', '/', { cookies: C(K.trial) }],
    ['trial-ended', '/', { cookies: C(K.ended), walk: 6 }],
    ['login', '/login', { walk: 8 }],
    ['bad-key', '/?key=not-a-real-key', {}],
    ['bad-link-secret', '/?loc=abc&k=wrong', {}],
    ['not-set-up', `/?loc=no-such-account&k=${encodeURIComponent(linkSecret)}`, {}],
    ['unknown-route', '/no/such/page', { cookies: C(K.acme) }],
    ['signed-out-root', '/', {}],
    ['push-in-sample', `/?q=${Q1}`, { cookies: C(K.acme), act: async (p) => { await p.locator('.cards .lead input[type=checkbox]').first().check(); const b = p.locator('button:has-text("Push to Launchpad")').first(); await b.evaluate((el) => el.removeAttribute('disabled')); await b.click({ force: true }); await p.waitForTimeout(1200); },
      extra: async (p) => p.evaluate(() => ({ alerts: [...document.querySelectorAll('[role=alert],[role=status],.err,.notice,.ok')].map((e) => `${e.getAttribute('role') || '-'} ${e.className}: ${(e.innerText || '').slice(0, 90)}`).slice(0, 6), inView: (() => { const e = document.querySelector('.err,[role=alert]'); if (!e) return null; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })() })) }],
    ['admin-overview', '/admin', { cookies: [adminCookie], walk: 14 }],
    ['admin-clients', '/admin/clients', { cookies: [adminCookie] }],
    ['admin-client', '/admin/clients/acme', { cookies: [adminCookie] }],
    ['admin-client-trial', '/admin/clients/harbor-hotels?tab=trial', { cookies: [adminCookie] }],
    ['admin-client-credits', '/admin/clients/acme?tab=credits', { cookies: [adminCookie] }],
    ['admin-costs', '/admin/costs', { cookies: [adminCookie] }],
    ['admin-waterfall', '/admin/waterfall', { cookies: [adminCookie] }],
    ['admin-settings', '/admin/settings', { cookies: [adminCookie] }],
  ];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const [name, url, opts] of pages) {
    if (only && !only.includes(name)) continue;
    for (const vp of VIEWPORTS) {
      const light = vp[0] !== '1440';
      try { await visit(name, vp, url, { ...opts, walk: light ? false : opts.walk, perf: light ? false : opts.perf, extra: vp[0] === '1440' || vp[0] === '390' ? opts.extra : undefined }); }
      catch (e) { report.notes.push(`${name}@${vp[0]} failed: ${redact(e.message).slice(0, 200)}`); }
    }
    log('done', name);
  }

  // history: does Back return to the search you came from, and is the state restored without a new request?
  {
    const ctx = await context(VIEWPORTS[0], { cookies: C(K.acme) });
    const page = await ctx.newPage(); const calls = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/')) calls.push(`${r.method()} ${u.pathname.replace(/^.*\/api/, '')}`); });
    await page.goto(`${BASE}/?q=${Q1}`); await settle(page);
    const n1 = calls.filter((c) => c === 'POST /ask').length;
    await page.locator('nav.tabs a:has-text("Daily finders")').click(); await settle(page, 500);
    await page.goBack(); await settle(page, 600);
    const afterBack = { url: page.url().replace(BASE, ''), askCalls: calls.filter((c) => c === 'POST /ask').length - n1, cards: await page.locator('.cards .lead').count() };
    await page.locator('nav.tabs a:has-text("People")').first().click(); await settle(page, 500);
    await page.locator('nav.tabs a:has-text("Scout")').click(); await settle(page, 600);
    const tabReturn = { url: page.url().replace(BASE, ''), cards: await page.locator('.cards .lead').count(), askCalls: calls.filter((c) => c === 'POST /ask').length - n1 };
    await page.reload(); await settle(page, 600);
    const afterReload = { cards: await page.locator('.cards .lead').count(), askCalls: calls.filter((c) => c === 'POST /ask').length - n1 };
    // the key is taken out of the address
    await page.goto(`${BASE}/?key=${K.acme}&view=finders`); await settle(page, 500);
    const keyStrip = { url: redact(page.url().replace(BASE, '')), historyLength: await page.evaluate(() => history.length) };
    report.history = { afterBack, tabReturn, afterReload, keyStrip };
    await ctx.close();
  }

  // reduced motion: are animations and transitions really off?
  {
    const ctx = await context(VIEWPORTS[0], { cookies: C(K.acme), reduced: true });
    const page = await ctx.newPage(); await page.goto(`${BASE}/?q=${Q1}`); await settle(page);
    report.reducedMotion = await page.evaluate(() => {
      const moving = []; const dur = (s) => Math.max(...s.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 1 : 1000)));
      for (const el of document.querySelectorAll('body *')) { const cs = getComputedStyle(el); if (cs.animationName !== 'none' && dur(cs.animationDuration) > 50) moving.push('anim ' + el.tagName.toLowerCase() + '.' + (el.className || '').toString().split(' ')[0] + ' ' + cs.animationName); else if (dur(cs.transitionDuration) > 50 && cs.transitionProperty !== 'none') moving.push('trans ' + el.tagName.toLowerCase() + '.' + (el.className || '').toString().split(' ')[0]); }
      const u = {}; for (const m of moving) u[m] = (u[m] || 0) + 1; return Object.entries(u).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} x${v}`);
    });
    await ctx.close();
  }

  // typing cost: how long the main thread is busy per keystroke in the Scout box and in a filter field
  {
    const ctx = await context(VIEWPORTS[0], { cookies: C(K.acme) });
    const page = await ctx.newPage(); await page.goto(`${BASE}/?q=${Q1}`); await settle(page);
    const time = async (selector) => { const el = page.locator(selector).first(); if (!(await el.count())) return null; await el.click(); const t0 = Date.now(); await page.keyboard.type('purchasing managers at pump makers', { delay: 0 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return Date.now() - t0; };
    report.typing = { scoutBoxMsFor34Chars: await time('.ask-box input, .ask-box textarea, input[name=q], .ask input') };
    report.storageWrites = await page.evaluate(() => Object.keys(sessionStorage).map((k) => `${k.replace(/[A-Za-z0-9_-]{16,}/g, '[key]')} ${sessionStorage.getItem(k).length}B`).slice(0, 12));
    await ctx.close();
  }
} else {
  const key = fs.readFileSync(path.join(HERE, 'live-key.txt'), 'utf8').trim();
  // who is this, without doing anything
  const me = await (await fetch(`${BASE}/api/me`, { headers: { 'X-PIQ-Key': key } })).json();
  report.account = me.client ? { sample: me.sample, admin: me.admin, has_launchpad: me.client.has_launchpad, has_research_key: me.client.has_apollo, trial: me.client.trial ? me.client.trial.state : 'none', features: me.client.features, show_usage: me.client.show_usage, show_activity: me.client.show_activity, creditsLeft: me.client.credits.left, creditsTotal: me.client.credits.total } : { signedIn: false };
  const head = await fetch(`${BASE}/`, { method: 'GET' });
  report.headers = Object.fromEntries(['content-security-policy', 'x-robots-tag', 'referrer-policy', 'cache-control', 'content-encoding', 'strict-transport-security', 'x-frame-options', 'x-content-type-options', 'permissions-policy'].map((h) => [h, head.headers.get(h)]));
  for (const f of ['assets']) { /* asset headers below */ }
  const html = await head.text();
  const assets = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+)"/g)].map((m) => m[1]);
  report.assets = [];
  for (const a of assets) { const r = await fetch(new URL(a, BASE + '/').href, { headers: { 'accept-encoding': 'gzip, br' } }); const buf = await r.arrayBuffer(); report.assets.push({ file: a.split('/').pop(), decodedBytes: buf.byteLength, encoding: r.headers.get('content-encoding'), cache: r.headers.get('cache-control') }); }
  const C = [{ name: 'piq_client', value: key }];
  // the link exactly as a client opens it
  for (const vp of VIEWPORTS) {
    await visit('live-entry', vp, `/?key=${encodeURIComponent(key)}`, { perf: true, walk: vp[0] === '1440' ? 20 : false,
      extra: async (p) => ({ urlAfter: redact(p.url().replace(BASE, '')), keyInUrl: /[?&]key=/.test(p.url()), cookieNames: (await p.context().cookies()).map((c) => `${c.name} sameSite=${c.sameSite} secure=${c.secure} httpOnly=${c.httpOnly}`), sessionKeys: await p.evaluate(() => Object.keys(sessionStorage).length) }) });
  }
  for (const [name, url] of [['live-finders', '/finders'], ['live-lookup', '/lookup'], ['live-people', '/people'], ['live-local', '/local'], ['live-targeting', '/targeting'], ['live-activity', '/activity'], ['live-usage', '/usage']]) {
    for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) { try { await visit(name, vp, url, { cookies: C }); } catch (e) { report.notes.push(`${name}@${vp[0]} failed: ${redact(e.message).slice(0, 160)}`); } }
    log('done', name);
  }
  report.blocked = [...new Set(blocked)];
}

report.pageErrors = [...new Set(pageErrors)].slice(0, 30);
await browser.close();
fs.writeFileSync(path.join(OUT, `report-${MODE}.json`), redact(JSON.stringify(report, null, 1)));
log('written', `report-${MODE}.json`, 'pages', Object.keys(report.pages).length, 'errors', report.pageErrors.length, 'notes', report.notes.length);
