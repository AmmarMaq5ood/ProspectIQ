import { ARTMARK_PROFILE, agencySettings } from './clients.js';
import { cleanFilters, filtersActive, intentFilters, rulesIntent, BUYER_SENIORITIES, blankIntent, looksLikeDomain, relaxSteps, switchKind, widenKeywords } from './rules.js';
import { companyBody, peopleBody, DEP_CODES } from './apollo.js';
import { fitRule } from './llm.js';
import { sampleCompanies, sampleEnrich, sampleLookup, samplePeople, sampleNamed, sampleOrg } from './samples.js';
import { describe, isDue, nextRun, runFinder, zonedMidnight } from './finders.js';
import { usageCompute } from './usage.js';
import { draftNote, roleFromTitle, sizeBucket } from './launchpad.js';
import { matchesPerson, normCo, pickByName } from './lpindex.js';
import { creditCheck, creditsLeft, currentPeriod, resetDate } from './credits.js';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { logActivity, readActivity, readActivityAll } from './activity.js';
import { autoPushState, dayKeyIn, finderLimitText, maxFinders } from './autopush.js';
import { addRow, costReport, emptyLine, featureOf, lastMonths, monthKey } from './costs.js';
import { googlePlaceShape, parseAddress, placeShape, placeToOrg, samplePlaces } from './places.js';
import { isFreeMail, pickEmail, waterfall } from './treg.js';
import { DOC_PAGES, DOCS_DIR, fillPlaceholders, isTeam, notFoundPage, renderDoc } from './docs.js';
import { parsePeopleList, sourceOf, statsFromRows } from './wfadmin.js';
import type { Client, Finder, Person, UsageRow, Org } from './types.js';
import { blankTargeting, cleanTargeting, effectiveTargeting, featureOn, matchOrg, matchPerson, matchText, mentions, summaryRule, tagsFor, targetingActive } from './icp.js';
import { createClient, deleteClient, getClient } from './clients.js';
import { creditLedger, creditsView, spendCredits } from './credits.js';
import { SHARE_NAME, shareTags, withShareTags } from './share.js';
import { cleanTrial, cleanTrialSettings, convertTrial, endTrialNow, startTrial, trialLocked, trialRollover, trialView, updateTrial } from './trial.js';

/** Pure checks, no network: the parser, filters, samples, schedule maths, usage, drafting. */

let n = 0;
const ok = (name: string, cond: boolean) => { n++; if (!cond) { console.error('FAIL', name); process.exitCode = 1; } else console.log('PASS', name); };

const i = rulesIntent('Purchasing and supply chain managers at valve and pump makers in Texas, 100 to 1,000 employees', ARTMARK_PROFILE);
ok('rules: titles', i.titles.includes('purchasing manager') && i.titles.includes('supply chain manager'));
ok('rules: industries', i.industry_keywords.includes('industrial valves') && i.industry_keywords.includes('pumps') && !i.industry_keywords.includes('valves'));
ok('rules: person location + sizes', i.person_locations[0] === 'Texas, US' && i.employee_ranges.join() === '51,100,101,200,201,500,501,1000');
ok('rules: kind people, summary', i.kind === 'people' && /Purchasing/.test(i.summary));
const c = rulesIntent('Industrial valve manufacturers in Ohio and Pennsylvania');
ok('rules: companies with HQ states', c.kind === 'companies' && c.company_locations.join('|') === 'Ohio, US|Pennsylvania, US' && c.departments.length === 0);
const b = rulesIntent('Owners and executives of electrical equipment manufacturers with $10M to $200M revenue');
ok('rules: revenue + seniority', b.revenue_min === 10000000 && b.revenue_max === 200000000 && b.seniorities.includes('owner') && b.seniorities.includes('c_suite'));
const h = rulesIntent('Purchasing managers at hotel groups in Florida', { ...ARTMARK_PROFILE, industries: ['hotels', 'resorts'] });
ok('rules: profile industries extend the vocabulary', h.industry_keywords.includes('hotels') && h.person_locations[0] === 'Florida, US');
ok('rules: unknown words become keywords', rulesIntent('lorem ipsum dolor').keywords === 'lorem ipsum dolor');

const f = intentFilters(i);
const body = peopleBody(f);
ok('intent → filters → body', (body.person_titles as string[]).length === 2 && (body.person_locations as string[])[0] === 'Texas, US' && (body.organization_num_employees_ranges as string[]).length === 4);
const cf = cleanFilters({ titles: 'a|b', sen: ['vp', 'bogus'], dep: ['supply_chain', 'purchasing'], domains: ['https://www.DeZURIK.com/x'], rev_min: '10,000,000', oids: ['abc', 'bad id'] });
ok('cleanFilters validates', cf.titles.join() === 'a,b' && cf.sen.join() === 'vp' && cf.dep.join() === 'supply_chain' && cf.domains[0] === 'dezurik.com' && cf.rev_min === '10000000' && cf.oids.join() === 'abc' && filtersActive(cf));
ok('company body keys', Object.keys(companyBody(cleanFilters({ oname: 'x', okw: ['y'], fund: ['12'], tech: ['Sales Force'] }))).join() === 'q_organization_name,q_organization_keyword_tags,currently_using_any_of_technology_uids,organization_latest_funding_stage_cd');
ok('department codes exclude unverified ones', DEP_CODES.includes('supply_chain') && !DEP_CODES.includes('purchasing'));

const sp = samplePeople(f, 2, 25);
ok('sample people paged and masked', sp.rows.length === 25 && sp.total === 412 && sp.rows[0].id === 'sp25' && sp.rows[0].last_obf);
const sc = sampleCompanies({ okw: ['pumps'] }, 1, 10);
ok('sample companies enriched', sc.rows.length === 10 && sc.rows[0].employees > 0 && !!sc.rows[0].city);
const en = sampleEnrich(sp.rows[0]);
ok('sample enrich unmasks', !en.last_obf && !en.last.includes('*') && !!en.org?.name);
ok('fit line (people)', /role/.test(fitRule(sp.rows[0], i, 'people')) || /buying side/.test(fitRule(sp.rows[0], i, 'people')));
ok('fit line (company)', /employees/.test(fitRule(sc.rows[0], c, 'companies')));

ok('role mapping', roleFromTitle('Purchasing Manager', ARTMARK_PROFILE.roles) === 'Purchasing' && roleFromTitle('VP Operations', ARTMARK_PROFILE.roles) === 'Executive' && roleFromTitle('Landscape Architect', ['Design', 'Other']) === 'Design');
ok('size bucket', sizeBucket(320) === '200-500' && sizeBucket(0) === '');
const lk = sampleLookup('gulfflowsystems.example.com');
const [note, msg] = draftNote(ARTMARK_PROFILE, lk.org, lk.people.slice(0, 2));
ok('draft note + message', note.startsWith('RESEARCH (ProspectIQ') && /Angle:/.test(note) && /Contacts: Dana Wh\*\*\*d/.test(note) && msg.startsWith('Hi Dana — Artmark helps manufacturers and OEMs in the Americas like Gulf Flow Systems with'));

const tz = 'America/New_York';
const mid = zonedMidnight(2026, 10, 13, tz);
ok('zoned midnight is 04:00 UTC in October', new Date(mid).toISOString() === '2026-10-13T04:00:00.000Z');
const fd: Finder = { id: 'x', name: 'T', q: '', intent: i, per_run: 5, hour: 8, minute: 30, start: zonedMidnight(2026, 10, 12, tz), repeat: 'weekdays', notify: true, enabled: true, created: 0, last_run: 0, last_result: '', seen: [] };
const mon = mid + 12 * 3600000; // Tue 13 Oct 2026 noon NY
const sat = zonedMidnight(2026, 10, 17, tz) + 12 * 3600000;
ok('weekdays finder due Tue noon, not Sat, not before 08:30', isDue(fd, tz, mon) && !isDue(fd, tz, sat) && !isDue(fd, tz, mid + 8 * 3600000));
ok('next run from Sat is Mon 08:30', new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(nextRun(fd, tz, sat))).replace(',', '') === 'Mon 08:30');
ok('describe', describe({ ...fd, start: 0 }, tz) === '5 a day at 08:30, weekdays');
ok('not twice a day', !isDue({ ...fd, last_run: mon - 60000 }, tz, mon));

const client: Client = { slug: 'test', name: 'Test', access_key: 'k', enabled: true, created: 0, launchpad: { location_id: '', token: '', app_url: '', pipeline: 'Business Development', quote_stage: '', owner: '', timezone: tz, users: {} }, keys: { openai: '', openai_model: '', apollo: '', treg: '' }, credits: { monthly: 1000, used: 0, period: '2026-10', extra: 0 }, flags: { show_usage: false, show_activity: true, email_waterfall: false, targeting: true, local: true }, auto_push: { daily: 50, day: '', used: 0 }, targeting: blankTargeting(), profile: ARTMARK_PROFILE };
process.env.DATA_DIR = process.env.DATA_DIR || './data-test';
const run = await runFinder(client, { ...fd, per_run: 4 }, false);
ok('finder sample run: 4 leads, nothing written', run.ok && run.pushed.length === 4 && /Sample run/.test(run.text) && run.seen.length >= 4);
const run2 = await runFinder(client, { ...fd, per_run: 4, seen: run.seen }, false);
ok('finder skips what it delivered', run2.pushed.length === 4 && run2.pushed[0].name !== run.pushed[0].name);

const rows: UsageRow[] = [
  { t: Date.now(), ctx: 'research:ask', p: 'apollo', ep: '/mixed_people/api_search', ok: 1, ms: 800, n: 10, credit: 0 },
  { t: Date.now(), ctx: 'research:ask', p: 'apollo', ep: '/people/match', ok: 1, ms: 900, n: 1, credit: 1 },
  { t: Date.now(), ctx: 'finder:V', p: 'openai', model: 'gpt-6-luna', kind: 'intent', ok: 1, ms: 1200, in: 1000, out: 200, cost: 0.0002 },
  { t: Date.now(), ctx: 'finder:V', p: 'openai', model: 'gpt-6-astra', kind: 'fits', ok: 1, ms: 1500, in: 2000, out: 400, cost: null },
];
const u = usageCompute(rows, 7, tz);
ok('usage totals', u.totals.searches === 1 && u.totals.lookups === 1 && u.totals.credits === 1 && u.totals.gpt_calls === 2 && u.totals.tokens_in === 3000 && !u.totals.cost_known && u.by_day.length === 7 && u.by_model['gpt-6-luna'].known && !u.by_model['gpt-6-astra'].known);

const lpc = { id: 'c1', first: 'Dana', last: 'Whitfield', company: 'Crane Pumps & Systems Inc.', email: 'dana@cranepumps.com' };
const masked = { ...sp.rows[0], first: 'Dana', last: 'Wh***d', last_obf: true, company: 'Crane Pumps and Systems', domain: 'cranepumps.com', email: '' };
ok('masked surname + company matches a Launchpad contact', matchesPerson(lpc, masked) && normCo('Crane Pumps & Systems Inc.') === normCo('crane pumps and systems'));
ok('masked surname with other letters does not match', !matchesPerson(lpc, { ...masked, last: 'Wa***d' }) && !matchesPerson(lpc, { ...masked, first: 'Dan' }));
ok('different company, no email: no match; same email: match', !matchesPerson(lpc, { ...masked, company: 'Other Co', domain: 'other.com' }) && matchesPerson(lpc, { ...masked, company: 'Other Co', domain: 'other.com', email: 'DANA@cranepumps.com' }));
const cr = (monthly: number, used: number, extra = 0) => ({ ...client, credits: { monthly, used, period: '2026-10', extra } });
ok('credit check', creditCheck(cr(10, 10), 1).startsWith('You are out of credits. Your 10 monthly credits reset on') && creditCheck(cr(10, 8), 3).includes('Only 2 credits left') && creditCheck(cr(10, 8), 2) === '' && creditsLeft(cr(5, 9)) === 0 && creditsLeft(cr(5, 5, 3)) === 3);
ok('period + reset date in a timezone', currentPeriod('America/New_York', Date.UTC(2026, 10, 1, 2, 0)) === '2026-10' && resetDate('America/New_York', Date.UTC(2026, 10, 1, 2, 0)).iso === '2026-11-01' && resetDate('UTC', Date.UTC(2026, 11, 15)).label === 'Jan 1, 2027');

fs.rmSync(path.join(config.dataDir, 'clients', 'test', 'activity.jsonl'), { force: true }); // the counts below assume an empty log
for (let k = 0; k < 7; k++) logActivity('test', { kind: k % 2 ? 'push' : 'finder', title: `event ${k}`, by: 'client', ok: true, credits: k, ref: k % 2 ? '' : 'f1' });
const pg = readActivity('test', { page: 2, per: 5 });
ok('activity paging newest first', pg.total === 7 && pg.pages === 2 && pg.page === 2 && pg.rows.map((r) => r.title).join() === 'event 1,event 0');
ok('activity filters', readActivity('test', { kind: 'push' }).total === 3 && readActivity('test', { ref: 'f1' }).total === 4 && readActivity('test', { page: 99, per: 10 }).page === 1);

/* ---- the daily cap on automatic pushes ---- */
{
  const tz = 'America/New_York';
  const noon = Date.UTC(2026, 9, 14, 16, 0); // 12:00 in New York on 14 Oct
  const base = { slug: 'x', launchpad: { timezone: tz } } as unknown as Client;
  ok('auto push: day key in the client timezone', dayKeyIn(tz, noon) === '2026-10-14' && dayKeyIn(tz, Date.UTC(2026, 9, 15, 3, 30)) === '2026-10-14');
  const same = autoPushState({ ...base, auto_push: { daily: 50, day: '2026-10-14', used: 12 } } as Client, noon);
  ok('auto push: used today counts', same.used === 12 && same.left === 38 && same.daily === 50);
  const next = autoPushState({ ...base, auto_push: { daily: 50, day: '2026-10-13', used: 50 } } as Client, noon);
  ok('auto push: a new day starts at zero', next.used === 0 && next.left === 50);
  const none = autoPushState({ ...base, auto_push: undefined as unknown as Client['auto_push'] } as Client, noon);
  ok('auto push: old records default to 50', none.daily === 50 && none.left === 50);
  const over = autoPushState({ ...base, auto_push: { daily: 50, day: '2026-10-14', used: 60 } } as Client, noon);
  ok('auto push: never negative', over.left === 0);
}

/* ---- the cost report ---- */
{
  const now = Date.UTC(2026, 9, 15, 12, 0); // 15 Oct 2026
  const sep = Date.UTC(2026, 8, 20, 12, 0), oct = Date.UTC(2026, 9, 3, 12, 0);
  const rows = (slug: string): UsageRow[] => [
    { t: sep, ctx: 'research:ask', p: 'apollo', ok: 1, ms: 10, ep: '/mixed_people/api_search', n: 50 },
    { t: oct, ctx: 'research:ask', p: 'apollo', ok: 1, ms: 10, ep: '/mixed_people/api_search', n: 50 },
    { t: oct, ctx: 'finder:Valves', p: 'apollo', ok: 1, ms: 10, ep: '/people/match', credit: 1 },
    { t: oct, ctx: 'finder:Valves', p: 'apollo', ok: 1, ms: 10, ep: '/people/match', credit: 1 },
    { t: oct, ctx: 'finder:Valves', p: 'openai', ok: 1, ms: 10, model: 'gpt-6-luna', kind: 'fit', in: 1000, out: 200, cost: 0.0002 },
    { t: oct, ctx: 'research:lookup', p: 'openai', ok: 1, ms: 10, model: 'mystery', kind: 'fit', in: 10, out: 10, cost: null },
    { t: oct, ctx: 'research:lookup', p: 'apollo', ok: 0, ms: 10, ep: '/people/match', err: 'boom' },
  ].map((r) => ({ ...r, ctx: slug === 'b' ? r.ctx.replace('finder:Valves', 'research:people') : r.ctx })) as UsageRow[];
  ok('costs: month keys and feature names', lastMonths(3, now).join() === '2026-08,2026-09,2026-10' && monthKey(oct, 'America/New_York') === '2026-10' && featureOf('finder:x') === 'Daily finders' && featureOf('research:lookup') === 'Company lookup');
  const rep = costReport([{ slug: 'a', name: 'A', timezone: 'America/New_York', rows: rows('a') }, { slug: 'b', name: 'B', timezone: 'UTC', rows: rows('b') }], { months: 3, creditCost: 0.5, now });
  ok('costs: selected month totals', rep.selected === '2026-10' && rep.totals.credits === 4 && rep.totals.research === 2 && Math.abs(rep.totals.gpt - 0.0004) < 1e-9 && rep.totals.searches === 2 && rep.totals.lookups === 4 && rep.totals.errors === 2 && !rep.totals.gpt_known);
  ok('costs: by month', rep.months.length === 3 && rep.months[1].month === '2026-09' && rep.months[1].searches === 2 && rep.months[1].total === 0 && rep.months[2].credits === 4);
  ok('costs: by account with shares', rep.clients.length === 2 && rep.clients[0].share === 50 && rep.clients[0].by_feature['Company lookup'].lookups === 0 && rep.totals.clients_active === 2);
  ok('costs: by feature', rep.features.find((f) => f.feature === 'Daily finders')!.credits === 2 && rep.features.find((f) => f.feature === 'People tab')!.credits === 2 && rep.features.find((f) => f.feature === 'Scout')!.searches === 2);
  ok('costs: models', rep.models.find((m) => m.model === 'mystery')!.known === false && rep.models.find((m) => m.model === 'gpt-6-luna')!.calls === 2);
  const unpriced = costReport([{ slug: 'a', name: 'A', timezone: 'UTC', rows: rows('a') }], { months: 2, now });
  ok('costs: no credit price means counts only', unpriced.credit_cost === 0 && unpriced.totals.research === 0 && unpriced.totals.credits === 2);
}

/* ---- the admin feed across clients ---- */
{
  fs.rmSync(path.join(config.dataDir, 'clients', 'test2', 'activity.jsonl'), { force: true });
  { const t0 = Date.now(); while (Date.now() === t0) { /* the second client's events must be strictly newer */ } }
  for (let k = 0; k < 3; k++) logActivity('test2', { kind: 'search', title: `other ${k}`, by: 'client', ok: true, items: [{ name: 'x' }] });
  const feed = readActivityAll([{ slug: 'test', name: 'Test' }, { slug: 'test2', name: 'Other' }], { page: 1, per: 5 });
  ok('admin feed: merged newest first, paged, items dropped', feed.total === 10 && feed.pages === 2 && feed.rows.length === 5 && feed.rows[0].client === 'Other' && feed.rows[0].title === 'other 2' && !('items' in feed.rows[0]));
  ok('admin feed: kind filter', readActivityAll([{ slug: 'test', name: 'Test' }, { slug: 'test2', name: 'Other' }], { kind: 'push' }).total === 3);
}

/* ---- the email waterfall ---- */
{
  ok('waterfall: free-mail domains are rejected', isFreeMail('a@gmail.com') && !isFreeMail('a@flowserve.com'));
  ok('waterfall: picks a verified work email on the company domain', JSON.stringify(pickEmail({ email: 'jane@gmail.com', emails: [{ email: 'jane@flowserve.com', verified: false }, { email: 'j.doe@flowserve.com', status: 'valid' }, { email: 'jane@other.io', verified: true }] }, 'flowserve.com')) === JSON.stringify({ email: 'j.doe@flowserve.com', verified: true }));
  ok('waterfall: nothing usable', pickEmail({ email: 'x@yahoo.com' }, 'acme.com') === null && pickEmail('not an object') === null);
  const mk = (id: string, email = '', last = 'Doe', obf = false): Person => ({ id, first: 'Jane', last, last_obf: obf, title: 'Buyer', seniority: '', linkedin: '', email, has_email: !!email, has_phone: false, city: '', has_city: false, company: 'Acme', company_id: '', domain: 'acme.com', departments: [] });
  const people = [mk('a', 'have@acme.com'), mk('b'), mk('c'), mk('d'), mk('e', '', 'Wh***d', true)];
  const calls: string[] = [];
  const fake = async (_t: unknown, p: { first: string; last: string; domain: string }) => { calls.push(p.last); return p.last === 'Doe' ? { email: `jane.${calls.length}@acme.com`, verified: calls.length % 2 === 1, provider: 'test', cost: 0.01 } : null; };
  const r = await waterfall({ slug: 'test', key: 'k', ctx: 'test' }, people, { budgetMs: 5000, maxFinds: 2, concurrency: 1, find: fake as never });
  ok('waterfall: fills the missing ones up to the credit room, skips masked surnames', r.found === 2 && r.tried === 2 && r.skipped === 1 && people[1].email_source === 'waterfall' && people[1].email_verified === true && people[2].tags!.includes('email-unverified') && !people[3].email && people[0].email === 'have@acme.com');
  let clock = 0;
  const slow = async () => { clock += 20000; return { email: 'late@acme.com', verified: true, provider: 'slow', cost: 0.02 }; };
  const r2 = await waterfall({ slug: 'test', key: 'k', ctx: 'test' }, [mk('x'), mk('y'), mk('z')], { budgetMs: 30000, maxFinds: 9, concurrency: 1, find: slow as never, now: () => clock });
  ok('waterfall: stops at the time budget', r2.tried === 2 && r2.found === 2);
}

/* ---- finders running at once ---- */
{
  const base = { slug: 'x', launchpad: { timezone: 'UTC' } } as unknown as Client;
  ok('finders at once: default 2, admin value wins', maxFinders({ ...base, auto_push: { daily: 50, day: '', used: 0 } } as Client) === 2 && maxFinders({ ...base, auto_push: { daily: 50, day: '', used: 0, max_finders: 5 } } as Client) === 5);
  ok('finders at once: room, then blocked, then off', finderLimitText(2, 1) === '' && /Pause or remove one/.test(finderLimitText(2, 2)) && /switched off/.test(finderLimitText(0, 0)));
}


/* ---- docs ---- */
{
  const pages = DOC_PAGES.map((p) => renderDoc(p.slug)!);
  ok('docs: every page renders with its title', pages.every((d, i) => d && d.html.includes(`<title>${DOC_PAGES[i].title}`) && /<h1[^>]*>/.test(d.body)));
  ok('docs: no placeholder left unfilled', pages.every((d) => !/\{\{\s*[a-z_]+\s*\}\}/.test(d.body)));
  ok('docs: numbers come from the app settings', pages.find((d) => d.page.slug === 'overview')!.body.includes('50, all finders together') && pages.find((d) => d.page.slug === 'client-guide')!.body.includes('<strong>2 finders</strong>'));
  ok('docs: headings get ids and an on-this-page list', pages.find((d) => d.page.slug === 'client-guide')!.toc.some((t) => t.id === 'daily-finders') && pages.find((d) => d.page.slug === 'client-guide')!.body.includes('<h2 id="scout">'));
  ok('docs: links between pages resolve under /docs', pages.find((d) => d.page.slug === 'overview')!.body.includes('/docs/admin-guide"'));
  ok('docs: unknown placeholders are left alone, known ones filled', fillPlaceholders('a {{daily_cap}} b {{nope}}', { daily_cap: '50' }) === 'a 50 b {{nope}}');
  ok('docs: unknown page is null', renderDoc('nope') === null);
  const clientView = renderDoc('client-guide', false)!.html;
  const teamView = renderDoc('client-guide', true)!.html;
  ok('docs: the client view lists only the client guide and has no link out of Launchpad', !clientView.includes('/docs/admin-guide') && !clientView.includes('/docs/overview') && !clientView.includes('Open the admin panel') && clientView.includes('Print or save as PDF'));
  ok('docs: the team view lists every page', teamView.includes('/docs/admin-guide') && teamView.includes('/docs/overview') && teamView.includes('/docs/changelog') && teamView.includes('Open the admin panel'));
  ok('docs: the not-found page for clients does not reveal the team pages', !notFoundPage(false).includes('/docs/admin-guide') && notFoundPage(true).includes('/docs/admin-guide'));
  const secret = agencySettings().docs_secret;
  const fakeReq = (q: Record<string, string>, cookies: Record<string, string>) => ({ query: q, cookies, secure: false } as unknown as import('express').Request);
  let setCookie = '';
  const fakeRes = { cookie: (name: string, value: string) => { setCookie = `${name}=${value}`; } } as unknown as import('express').Response;
  ok('docs: the team link token unlocks the team pages and sets the cookie; a wrong token does not', secret.length > 10 && isTeam(fakeReq({ k: secret }, {}), fakeRes) && setCookie === `piq_docs=${secret}` && !isTeam(fakeReq({ k: 'nope' }, {})) && isTeam(fakeReq({}, { piq_docs: secret })) && !isTeam(fakeReq({}, {})));
  const imgs = DOC_PAGES.flatMap((p) => [...fs.readFileSync(path.join(DOCS_DIR, p.file), 'utf8').matchAll(/\]\(img\/([^)]+)\)/g)].map((m) => m[1]));
  ok('docs: every screenshot a guide references exists and is captioned', imgs.length >= 6 && imgs.every((f) => fs.existsSync(path.join(DOCS_DIR, 'img', f))) && pages.find((d) => d.page.slug === 'overview')!.body.includes('<p class="cap">'));
}


/* ---- email waterfall admin ---- */
{
  const ppl = parsePeopleList('Jane Smith, acme.com\n# a comment\nJohn Q Doe www.Example.co.uk\nhttps://www.linkedin.com/in/someone-123/\nOnly Name\nMary Jones <https://linkedin.com/in/mary> acme.com\n');
  ok('waterfall tester: parses name + domain, multi-word surnames, LinkedIn URLs; skips comments and incomplete lines', ppl.length === 4 && ppl[0].first === 'Jane' && ppl[0].last === 'Smith' && ppl[0].domain === 'acme.com' && ppl[1].last === 'Q Doe' && ppl[1].domain === 'example.co.uk' && ppl[2].linkedin === 'https://www.linkedin.com/in/someone-123' && ppl[3].linkedin === 'https://linkedin.com/in/mary' && ppl[3].domain === 'acme.com');
  const multi = parsePeopleList('Muhammad Zeeshan\nhttps://plumtreegroup.net/\nhttps://www.linkedin.com/in/muhammad-zeeshan-6b4a921b5/?lipi=urn%3Ali%3Apage\nAda Lovelace (ada@analytical.co)\nhttps://www.acme.com/about-us\nGrace Hopper');
  ok('waterfall tester: a name followed by website and LinkedIn lines is one person; URLs and emails give the domain; a lone name is dropped', multi.length === 2 && multi[0].first === 'Muhammad' && multi[0].last === 'Zeeshan' && multi[0].domain === 'plumtreegroup.net' && multi[0].linkedin === 'https://www.linkedin.com/in/muhammad-zeeshan-6b4a921b5' && multi[1].first === 'Ada' && multi[1].domain === 'analytical.co' && !multi[1].linkedin);
  const now = Date.UTC(2026, 9, 16, 12);
  const rows: UsageRow[] = [
    { t: now - 1000, ctx: 'research:ask', p: 'treg', ok: 1, ms: 4000, n: 1, model: 'verified', kind: 'prov-a', cost: 0.012 },
    { t: now - 2000, ctx: 'finder:abc', p: 'treg', ok: 1, ms: 6000, n: 1, model: 'unverified', kind: 'prov-b', cost: 0.008 },
    { t: now - 3000, ctx: 'admin:waterfall', p: 'treg', ok: 1, ms: 5000, n: 0, model: 'none', cost: 0 },
    { t: now - 4000, ctx: 'research:ask', p: 'treg', ok: 0, ms: 30000, err: 'timeout' },
    { t: now - 40 * 86400000, ctx: 'research:ask', p: 'treg', ok: 1, ms: 1000, n: 1, model: 'verified', cost: 0.01 },
    { t: now - 500, ctx: 'research:ask', p: 'apollo', ok: 1, ms: 100, ep: '/people/match', n: 1, credit: 1 },
  ];
  const st = statsFromRows([{ slug: 'a', name: 'Acme', rows }], 30, now);
  ok('waterfall stats: counts tried, found, verified, errors, cost within the period, ignores other providers', st.totals.tried === 4 && st.totals.found === 2 && st.totals.verified === 1 && st.totals.errors === 1 && Math.abs(st.totals.cost - 0.02) < 1e-9);
  ok('waterfall stats: hit rate on calls that answered, verified share, cost per email', Math.abs(st.totals.hit_rate - 2 / 3) < 1e-9 && st.totals.verified_share === 0.5 && Math.abs(st.totals.cost_per_email - 0.01) < 1e-9);
  ok('waterfall stats: by source and by day, recent newest first', st.by_source.length === 3 && sourceOf('finder:x') === 'Daily finders' && sourceOf('admin:waterfall') === 'Tests' && st.by_day.length === 1 && st.by_day[0].tried === 4 && st.recent[0].t === now - 1000 && st.recent[3].err === 'timeout');
}


/* ---- targeting / ICP ---- */
{
  const t = cleanTargeting({ titles: ['purchasing manager', 'Sourcing'], industries: ['valves', 'pumps'], locations: ['Texas'], employee_ranges: ['51,100', '101,200'], revenue_min: '5000000', exclude: { titles: ['intern'], companies: ['Acme Rivals'] }, finders_icp_only: true });
  ok('targeting: cleaned lists, numbers and defaults', t.titles.length === 2 && t.revenue_min === 5000000 && t.revenue_max === 0 && t.exclude.industries.length === 0 && t.finders_icp_only && targetingActive(t) && !targetingActive(blankTargeting()));
  const org = (over: Partial<Org>): Org => ({ id: 'o', name: 'Lone Star Valves', domain: 'lsv.com', website: '', industry: 'industrial valves', industries: [], employees: 120, city: 'Austin', state: 'Texas', country: 'United States', phone: '', linkedin: '', logo: '', founded: 0, revenue: '12M', revenue_n: 12000000, growth12: null, sic: [], naics: [], description: '', keywords: [], enriched: true, ...over });
  const person = (over: Partial<Person>): Person => ({ id: 'p', first: 'Dana', last: 'Ward', last_obf: false, title: 'Purchasing Manager', seniority: 'manager', linkedin: '', email: '', has_email: false, has_phone: false, city: 'Austin, Texas', has_city: true, company: 'Lone Star Valves', company_id: '', domain: 'lsv.com', departments: [], org: org({}), ...over });
  const full = matchPerson(t, person({}))!;
  ok('targeting: every condition met is an ICP match', full.level === 'icp' && full.hits.length === 5 && full.misses.length === 0);
  const half = matchPerson(t, person({ title: 'Plant Manager', org: org({ employees: 5000 }) }))!;
  ok('targeting: most conditions met is a target match, with the misses named', half.level === 'target' && half.misses.includes('title') && half.misses.includes('company size') && /differ/.test(matchText(half)));
  const none = matchPerson(t, person({ title: 'Marketing Intern', org: org({ industry: 'advertising', employees: 9, revenue_n: 100000, state: 'Ohio' }) }))!;
  ok('targeting: exclusions win and read as such', none.level === 'none' && !!none.excluded && /Excluded/.test(matchText(none)));
  const unknown = matchPerson(t, person({ org: undefined, city: '' }))!;
  ok('targeting: unknown company facts never count as misses', unknown.level === 'target' && unknown.unknown.length === 4 && unknown.hits.length === 1 && unknown.misses.length === 0 && /not known yet/.test(matchText(unknown)));
  ok('targeting: words match in any order, plural forms, and not by accident', mentions('Manager, Purchasing & Supply', 'purchasing manager') && mentions('Industrial Valves Inc', 'valve') && !mentions('Sales Manager', 'purchasing') && mentions('Austin, TX, United States', 'US', true));
  ok('targeting: tags per level', tagsFor(full).join() === 'icp-match,hot-lead' && tagsFor(half).join() === 'target-match,high-priority' && tagsFor(none).length === 0);
  const sum = summaryRule(person({}), full, t, ARTMARK_PROFILE);
  ok('targeting: the rule summary says who, fit and priority', /Dana Ward is Purchasing Manager at Lone Star Valves/.test(sum) && /Hot lead/.test(sum) && /title/.test(sum));
  const co = matchOrg(t, org({}))!;
  ok('targeting: companies match on the company conditions only', co.level === 'icp' && co.hits.length === 4);
  // a finder set to ICP-only pushes the matches alone. Sample people all share one title here, so the
  // targeting matches on the title and excludes one company; the run must skip that company and keep the rest.
  const anyRun = await runFinder(client, { ...fd, per_run: 5, icp_only: true, seen: [] }, false);
  const skipCo = anyRun.pushed[0]?.company || '';
  const tc: Client = { ...client, targeting: cleanTargeting({ titles: ['supply chain'], exclude: { companies: [skipCo] } }) };
  const icpRun = await runFinder(tc, { ...fd, per_run: 5, icp_only: true, seen: [] }, false);
  ok('finder ICP-only: skips leads that do not meet the targeting, keeps the rest, and does nothing special without a targeting', !!skipCo && (icpRun.icp_skipped || 0) > 0 && icpRun.pushed.length >= 1 && icpRun.pushed.every((p) => p.company !== skipCo) && /not an ICP match/.test(icpRun.text) && (anyRun.icp_skipped || 0) === 0 && anyRun.pushed.length === 5);
}

/* ---- local businesses (Google Maps) ---- */
{
  const a = parseAddress('1200 Collins Ave, Miami Beach, FL 33139');
  const b = parseAddress('Calle de Alcalá 20, 28014 Madrid, Spain');
  const c2 = parseAddress('45 Queen St W, Toronto, ON M5H 2M9, Canada');
  const d = parseAddress('Main St', 'Austin, TX');
  ok('places: US, European and Canadian addresses parse to city, state and country', a.city === 'Miami Beach' && a.state === 'Florida' && a.country === 'United States' && b.city === 'Madrid' && b.country === 'Spain' && c2.country === 'Canada' && c2.city === 'Toronto' && d.city === 'Austin' && d.country === '');
  const p = placeShape({ place_id: 'ChIJ1', title: 'Harbor View Hotel', type: 'Hotel', types: ['Hotel', 'Resort'], address: '100 Ocean Dr, Miami Beach, FL 33139', phone: '+1 305-555-0101', website: 'https://www.harborviewhotel.com/rooms?src=maps', rating: 4.4, reviews: 1280, price: '$$$', gps_coordinates: { latitude: 25.78, longitude: -80.13 }, open_state: 'Open' }, 'Miami, FL');
  ok('places: a Maps result keeps its facts and gets a domain, a city and a Maps link', p.id === 'ChIJ1' && p.category === 'Hotel' && p.domain === 'harborviewhotel.com' && p.city === 'Miami Beach' && p.state === 'Florida' && p.rating === 4.4 && p.reviews === 1280 && p.lat === 25.78 && /place_id:ChIJ1/.test(p.maps_url));
  const noSite = placeShape({ title: 'Corner Deli', address: '1 Main St, Dallas, TX 75201' }, '');
  ok('places: no website means no domain, and a stable id from the name and address', noSite.domain === '' && noSite.website === '' && noSite.id === 'Corner Deli|1 Main St, Dallas, TX 75201' && noSite.rating === null);
  const o = placeToOrg(p);
  ok('places: pushed as a company with the Maps facts in the description', o.name === 'Harbor View Hotel' && o.domain === 'harborviewhotel.com' && o.industry === 'Hotel' && o.city === 'Miami Beach' && o.phone === p.phone && /4\.4 stars from 1,280 reviews/.test(o.description) && /Address: 100 Ocean Dr/.test(o.description) && o.employees === 0);
  const s1 = samplePlaces('hotels', 'Miami, FL', 1);
  const s1b = samplePlaces('hotels', 'Miami, FL', 1);
  const s3 = samplePlaces('hotels', 'Miami, FL', 3);
  ok('places: sample mode is deterministic, pages by twenty and ends on page three', s1.rows.length === 20 && s1.more && JSON.stringify(s1) === JSON.stringify(s1b) && s1.rows[0].name === 'Harbor View Hotel' && s1.rows[0].city === 'Miami' && s1.rows[0].state === 'Florida' && s3.rows.length === 20 && !s3.more && s3.total === 60 && s1.rows.some((x) => x.domain) );
  const g = googlePlaceShape({ id: 'ChIJg1', displayName: { text: 'Palmetto Inn', languageCode: 'en' }, formattedAddress: '200 Ocean Dr, Miami Beach, FL 33139, USA', addressComponents: [{ longText: '200', shortText: '200', types: ['street_number'] }, { longText: 'Miami Beach', shortText: 'Miami Beach', types: ['locality', 'political'] }, { longText: 'Florida', shortText: 'FL', types: ['administrative_area_level_1', 'political'] }, { longText: 'United States', shortText: 'US', types: ['country', 'political'] }], nationalPhoneNumber: '(305) 555-0199', websiteUri: 'https://palmettoinn.com/', rating: 4.6, userRatingCount: 812, priceLevel: 'PRICE_LEVEL_MODERATE', types: ['hotel', 'lodging'], primaryType: 'hotel', primaryTypeDisplayName: { text: 'Hotel' }, location: { latitude: 25.78, longitude: -80.13 }, currentOpeningHours: { openNow: true }, googleMapsUri: 'https://maps.google.com/?cid=1' }, 'Miami, FL');
  ok('places: a Google Places result maps to the same shape, with city, state and country from the components', g.id === 'ChIJg1' && g.name === 'Palmetto Inn' && g.category === 'Hotel' && g.city === 'Miami Beach' && g.state === 'Florida' && g.country === 'United States' && g.phone === '(305) 555-0199' && g.domain === 'palmettoinn.com' && g.rating === 4.6 && g.reviews === 812 && g.price === '$$' && g.open_state === 'Open' && g.maps_url === 'https://maps.google.com/?cid=1' && g.types.join() === 'Hotel,Lodging');
  const gBare = googlePlaceShape({ id: 'x', displayName: { text: 'Corner Deli' }, formattedAddress: '1 Main St, Dallas, TX 75201', primaryType: 'delicatessen' });
  ok('places: a bare Google result falls back to the address line and a humanised type', gBare.city === 'Dallas' && gBare.state === 'Texas' && gBare.category === 'Delicatessen' && gBare.rating === null && gBare.price === '' && gBare.open_state === '');
  const line = emptyLine();
  const rowOk: UsageRow = { t: 1, ctx: 'research:places', p: 'serpapi', ok: 1, ms: 900, ep: 'google_maps', n: 20, cost: 0 };
  const rowErr: UsageRow = { t: 2, ctx: 'research:places', p: 'gmaps', ok: 0, ms: 300, ep: 'google_maps', err: 'x', cost: 0 };
  addRow(line, rowOk, 0.03, 0.015); addRow(line, rowErr, 0.03, 0.015);
  ok('costs: Maps searches are counted, priced with the Maps rate and add to the total', line.maps_calls === 2 && line.searches === 2 && Math.abs(line.maps - 0.03) < 1e-9 && line.errors === 1 && Math.abs(line.total - 0.03) < 1e-9 && featureOf('research:places') === 'Local businesses');
  const u = usageCompute([rowOk, rowErr], 7, 'UTC');
  ok('usage: Maps searches show as searches with their result count', u.totals.maps_calls === 2 && u.totals.searches === 1 && u.totals.maps_results === 20);
}

/* feature access (admin → Features) */
{
  const legacy = { flags: { show_usage: false, show_activity: true, email_waterfall: false } } as unknown as Pick<Client, 'flags'>;
  ok('features: a record without the new flags has everything on', featureOn(legacy, 'targeting') && featureOn(legacy, 'local'));
  const noTargeting: Client = { ...client, flags: { ...client.flags, targeting: false }, targeting: cleanTargeting({ titles: ['buyer'] }) };
  ok('features: off is off, and only that feature', !featureOn(noTargeting, 'targeting') && featureOn(noTargeting, 'local'));
  ok('features: effective targeting is the saved one when on', targetingActive(effectiveTargeting({ ...noTargeting, flags: { ...noTargeting.flags, targeting: true } })));
  ok('features: effective targeting is blank when off, the saved one is kept', !targetingActive(effectiveTargeting(noTargeting)) && noTargeting.targeting.titles[0] === 'buyer');
}

/* 18 Nov 2026: industry words the research database matches, the companies/people switch, loosening an empty search, lookup by name */
{
  const kw = (x: string[]) => widenKeywords(x);
  ok('keywords: a maker phrase becomes the product, its plural and "<product> manufacturing"', ['valve', 'valves', 'valve manufacturing'].every((k) => kw(['valve manufacturers']).includes(k)));
  ok('keywords: a seller phrase becomes the distribution, supplies and wholesale tags, never the bare trade', ['electrical distribution', 'electrical supplies', 'electrical wholesale'].every((k) => kw(['electrical distributors']).includes(k)) && !kw(['electrical distributors']).includes('electrical'));
  ok('keywords: "… manufacturing" also searches the plain product, with no invented plural', kw(['fire protection equipment manufacturing']).includes('fire protection equipment') && !kw(['fire protection equipment manufacturing']).includes('fire protection equipments'));
  ok('keywords: a plain phrase is left as it is', kw(['industrial valves']).join() === 'industrial valves' && kw(['hvac']).join() === 'hvac');
  ok('keywords: filler words go', kw(['packaging companies'])[0] === 'packaging' && kw(['pump suppliers']).includes('pumps'));
  ok('keywords: plurals of -y and -ch words', kw(['foundry makers']).includes('foundries') && kw(['winch manufacturers']).includes('winches'));
  ok('keywords: no duplicates, at most eight', new Set(kw(['valves', 'Valves', 'valve makers', 'valve manufacturers', 'pump makers', 'pump distributors'])).size === kw(['valves', 'Valves', 'valve makers', 'valve manufacturers', 'pump makers', 'pump distributors']).length && kw(['valve makers', 'pump makers', 'pump distributors', 'actuator makers']).length <= 8);

  const co = rulesIntent('Industrial valve manufacturers in Ohio', ARTMARK_PROFILE);
  const asPeople = switchKind(co, 'people', ARTMARK_PROFILE);
  ok('switch: companies → people keeps the industry and the headquarters, adds the usual titles', asPeople.kind === 'people' && asPeople.titles.length > 0 && asPeople.industry_keywords.join() === co.industry_keywords.join() && asPeople.company_locations.join() === co.company_locations.join());
  const bare = switchKind(co, 'people', { ...ARTMARK_PROFILE, default_titles: [] });
  ok('switch: with no usual titles it is managers and up', bare.titles.length === 0 && bare.seniorities.join() === BUYER_SENIORITIES.join());
  const pe = rulesIntent('Purchasing managers at valve makers in Texas', ARTMARK_PROFILE);
  const asCo = switchKind(pe, 'companies');
  ok('switch: people → companies drops the role and moves the place to the headquarters', asCo.kind === 'companies' && !asCo.titles.length && !asCo.seniorities.length && asCo.company_locations.includes('Texas, US') && !asCo.person_locations.length);
  ok('switch: the same kind comes back untouched', switchKind(pe, 'people') === pe);

  const tight = { ...pe, seniorities: ['manager'], departments: ['supply_chain'], employee_ranges: ['51,100'], person_locations: ['Houston, Texas'] };
  const steps = relaxSteps(tight);
  ok('relax: department, then seniority, then size, then place, each on top of the last', steps.length === 4 && !steps[0].intent.departments.length && steps[0].intent.seniorities.length === 1 && !steps[1].intent.seniorities.length && steps[1].intent.employee_ranges.length === 1 && !steps[2].intent.employee_ranges.length && steps[3].intent.person_locations[0] === 'Texas');
  ok('relax: the request itself is never changed', tight.seniorities.length === 1 && tight.person_locations[0] === 'Houston, Texas');
  ok('relax: a state widens to the country by its full name', relaxSteps({ ...pe, seniorities: [], departments: [], person_locations: ['Texas, US'] }).pop()?.intent.person_locations[0] === 'United States');
  ok('relax: nothing to loosen, no steps', relaxSteps({ ...blankIntent(), kind: 'companies', industry_keywords: ['valves'], company_locations: ['Mexico'] }).length === 0);

  ok('domain: web addresses in any form', looksLikeDomain('flowserve.com') && looksLikeDomain('https://www.flowserve.com/en/products') && looksLikeDomain('rasco.co.in') && looksLikeDomain(' Reliablesprinkler.com '));
  ok('domain: names are not addresses', !looksLikeDomain('Rasco') && !looksLikeDomain('Reliable Automatic Sprinkler') && !looksLikeDomain('') && !looksLikeDomain('Smith & Co.') && !looksLikeDomain('acme inc.'));

  const A = { name: 'Reliable Automatic Sprinkler Co., Inc.', domain: 'reliablesprinkler.com' }, B = { name: 'Reliable Sprinkler Services', domain: 'rss.example' }, C = { name: 'No Site Ltd', domain: '' };
  const one = pickByName([A], 'anything');
  ok('name: a single candidate is the answer', 'domain' in one && one.domain === A.domain && one.others.length === 0);
  const exact = pickByName([B, A], 'reliable automatic sprinkler');
  ok('name: the exact name wins ("Co., Inc." aside) and the rest stay reachable', 'domain' in exact && exact.domain === A.domain && exact.others.length === 1 && exact.others[0] === B);
  const many = pickByName([A, B], 'reliable');
  ok('name: several and none exact, the visitor chooses', 'candidates' in many && many.candidates.length === 2);
  const none = pickByName([C], 'no site');
  ok('name: a company with no website cannot be looked up', 'candidates' in none && none.candidates.length === 0);

  const sp = samplePeople({}, 1, 25).rows, sc = sampleCompanies({}, 1, 25).rows;
  ok('samples: one page of people shows several titles', new Set(sp.map((x) => x.title)).size >= 4);
  ok('samples: one page of companies shows several cities and sizes', new Set(sc.map((x) => x.city)).size >= 4 && new Set(sc.map((x) => x.employees)).size >= 4);
  const named = sampleNamed('Acme Valve');
  ok('samples: a typed name gives three companies to choose from', named.length === 3 && 'candidates' in pickByName(named, 'Acme Valve'));
  ok('samples: the one picked comes back under its own name', sampleLookup(named[0].domain).org.name === 'Acme Valve Systems' && sampleLookup(named[0].domain).people[0].company === 'Acme Valve Systems');
  ok('samples: an unknown website still gets a name of its own', sampleOrg('reliablesprinkler.com').name === 'Reliablesprinkler' && sampleOrg('').name === 'Gulf Flow Systems');

  const [plain] = draftNote(ARTMARK_PROFILE, sampleOrg(''), [], '');
  const [withFindings] = draftNote(ARTMARK_PROFILE, sampleOrg(''), [], '14 shipments in 12 months');
  ok('note: no imports line and no tool names unless findings were typed', !/Imports/.test(plain) && !/ImportGenius/i.test(plain) && plain.startsWith('RESEARCH (ProspectIQ)'));
  ok('note: typed findings go in', /- Imports: 14 shipments in 12 months/.test(withFindings) && withFindings.startsWith('RESEARCH (ProspectIQ + import records)'));

  const eng = { ...samplePeople({}, 1, 1).rows[0], title: 'Engineering Manager', has_email: false };
  ok('fit line: "an engineering manager", "a purchasing manager"', /holds an engineering manager role/i.test(fitRule(eng, { ...blankIntent(), titles: ['engineering manager'] }, 'people')) && /holds a purchasing manager role/i.test(fitRule({ ...eng, title: 'Purchasing Manager' }, { ...blankIntent(), titles: ['purchasing manager'] }, 'people')));
}

/* ---- free trial: its own credits and limits, what happens at the end, and the saved steps ---- */
{
  const now = Date.now();
  const day = 86400000;
  const on: Client = { ...client, credits: { monthly: 1000, used: 0, period: '2026-10', extra: 0 }, auto_push: { daily: 50, day: '', used: 0 }, trial: { started: now - 2 * day, ends: now + 5 * day, credits: 50, used: 12, max_finders: 1, then: 'lock' } };
  const off: Client = { ...on, trial: undefined };
  const v = trialView(on, now)!;
  ok('trial: an active trial reads as days and credits left', v.state === 'active' && !v.locked && v.days_left === 5 && v.days_total === 7 && v.left === 38 && trialView(off, now) === null);
  ok('trial: its credits replace the monthly pool', creditsLeft(on) === 38 && creditsView(on).total === 50 && creditsView(on).used === 12 && creditsView(on).trial === true && creditsLeft(off) === 1000 && creditsView(off).trial === false);
  ok('trial: finders follow the trial limit', maxFinders(on) === 1 && maxFinders(off) === 2);
  ok('trial: too few credits is said in trial words', /Only 38 trial credits left/.test(creditCheck(on, 40)) && creditCheck(on, 38) === '');
  const spentOut: Client = { ...on, trial: { ...on.trial!, used: 50 } };
  ok('trial: credits used up before the last day', creditsLeft(spentOut) === 0 && /used all 50 credits of your free trial/.test(creditCheck(spentOut, 1)));
  const over: Client = { ...on, trial: { ...on.trial!, ends: now - 1000 } };
  ok('trial: ended and set to lock closes the account', trialLocked(over) && trialView(over, now)!.state === 'ended' && trialView(over, now)!.locked && trialView(over, now)!.days_left === 0 && creditsLeft(over) === 0 && /Your free trial ended on /.test(creditCheck(over, 1)));
  const carry: Client = { ...over, trial: { ...over.trial!, then: 'paid' } };
  ok('trial: ended and set to carry on is not locked', !trialLocked(carry) && !trialLocked(on) && !trialLocked(off));
  const rolled: Client = structuredClone(carry);
  ok('trial: carrying on moves to the monthly allowance by itself', trialRollover(rolled, false, now) && !rolled.trial && rolled.trial_done?.used === 12 && creditsLeft(rolled) === 1000 && !trialRollover(structuredClone(on), false, now) && !trialRollover(structuredClone(over), false, now));
  ok('trial: an hour left still reads as one day', trialView({ ...on, trial: { ...on.trial!, ends: now + 3600000 } }, now)!.days_left === 1);
  const cs = cleanTrialSettings({ days: 0, credits: -5, max_finders: 'x', then: 'nope', new_clients: 'yes' });
  ok('trial: settings are kept within bounds', cs.days === 1 && cs.credits === 0 && cs.max_finders === 1 && cs.then === 'lock' && cs.new_clients === false && cleanTrialSettings({ days: 14, credits: 100, then: 'paid', new_clients: true }).days === 14 && cleanTrialSettings({ days: 14, then: 'paid' }).then === 'paid' && cleanTrialSettings({}).credits === 50);
  ok('trial: a broken stored trial is dropped', cleanTrial({ credits: 10 }) === undefined && cleanTrial(null) === undefined && cleanTrial({ ends: now + day, credits: 10 })!.credits === 10);

  // the saved steps on a throwaway account: start, spend, change, end early, move to a plan
  deleteClient('trialtest');
  let t = createClient({ slug: 'trialtest', name: 'Trial test', trial: true });
  const d = agencySettings().trial;
  ok('trial: a new client can start on one with the defaults', !!t.trial && t.trial.credits === d.credits && Math.round((t.trial.ends - t.trial.started) / day) === d.days && t.trial.then === d.then);
  t = startTrial(t, { days: 10, credits: 30, max_finders: 0, then: 'lock' });
  ok('trial: started with its own numbers', t.trial!.credits === 30 && t.trial!.max_finders === 0 && trialView(t)!.days_left === 10 && maxFinders(t) === 0);
  spendCredits(t, 4, 'test push');
  t = getClient('trialtest')!;
  ok('trial: spending comes off the trial, not the month', t.trial!.used === 4 && t.credits.used === 0 && creditsLeft(t) === 26);
  t = updateTrial(t, { credits: 40, max_finders: 2, then: 'paid', ends: t.trial!.ends + 3 * day });
  ok('trial: changed while it runs', t.trial!.credits === 40 && t.trial!.max_finders === 2 && t.trial!.then === 'paid' && trialView(t)!.days_left === 13 && creditsLeft(t) === 36);
  t = updateTrial(t, { then: 'lock' });
  t = endTrialNow(t);
  ok('trial: ended early, the account is locked', trialLocked(t) && creditsLeft(t) === 0 && trialLocked(getClient('trialtest')!));
  t = convertTrial(t, 'admin', 300);
  ok('trial: moved to a plan', !t.trial && t.credits.monthly === 300 && creditsLeft(t) === 300 && t.trial_done?.used === 4 && !getClient('trialtest')!.trial);
  const hist = creditLedger('trialtest', 30).map((e) => e.reason).join(' | ');
  ok('trial: the credit history records each step', /free trial started/.test(hist) && /\(free trial\)/.test(hist) && /free trial changed/.test(hist) && /ended early/.test(hist) && /free trial closed/.test(hist));
  deleteClient('trialtest2');
  const none = createClient({ slug: 'trialtest2', name: 'No trial', trial: false });
  ok('trial: a client created without one has none', !none.trial);
  deleteClient('trialtest');
  deleteClient('trialtest2');
}

/* ---- link previews: what a chat app reads when a ProspectIQ link is pasted ---- */
{
  const tags = shareTags({}, 'https://example.com/prospectiq');
  ok('share: absolute image and page addresses', /<meta property="og:image" content="https:\/\/example\.com\/prospectiq\/og-image\.png\?v=\d+">/.test(tags) && tags.includes('<meta property="og:url" content="https://example.com/prospectiq/">') && tags.includes('<meta name="twitter:card" content="summary_large_image">') && tags.includes(`<meta property="og:title" content="${SHARE_NAME}">`));
  const doc = shareTags({ title: 'Client guide · ProspectIQ', description: 'Every "tab" <step> & more', path: '/docs/client-guide' }, 'https://example.com/prospectiq');
  ok('share: a docs page has its own title, line and address, safely written', doc.includes('og:title" content="Client guide · ProspectIQ"') && doc.includes('content="Every &quot;tab&quot; &lt;step&gt; &amp; more"') && doc.includes('og:url" content="https://example.com/prospectiq/docs/client-guide"'));
  ok('share: the shell gets the tags at its marker, or before the head closes', withShareTags('<head><!--piq:share--></head>', 'https://x.test').includes('og:image" content="https://x.test/og-image.png?v=') && !withShareTags('<head><!--piq:share--></head>', 'https://x.test').includes('piq:share') && /og:title[\s\S]*<\/head>/.test(withShareTags('<head><title>a</title></head>', 'https://x.test')));
  ok('share: the docs pages carry the tags', renderDoc('client-guide')!.html.includes('og:image') && renderDoc('client-guide')!.html.includes('/docs/client-guide"') && renderDoc('client-guide')!.html.includes('<meta name="description" content="ProspectIQ client guide: '));
}

console.log(process.exitCode ? `FAILURES in ${n} checks` : `all ${n} checks pass`);
