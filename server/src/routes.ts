import { Router, type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { config } from './config.js';
import { createClient, deleteClient, effectiveKeys, getClient, getClientByKey, getClientByLocation, listClients, newKey, publicClient, rotateLinkSecret, saveClient, saveAgencySettings, agencySettings, teamDocsUrl, universalLink } from './clients.js';
import { addCredits, creditCheck, creditLedger, creditsLeft, creditsView, restoreFull, setMonthly, spendCredits } from './credits.js';
import { autoPushState, finderLimitText, maxFinders } from './autopush.js';
import { adminView, agencyKeyStates } from './clients.js';
import { costReport, usageReadSince } from './costs.js';
import type { AgencySettings } from './clients.js';
import { annotateInLaunchpad, markPushed, pickByName } from './lpindex.js';
import { logActivity, readActivity, readActivityAll } from './activity.js';
import { DEPARTMENTS, EMAIL_STATUS, EMPLOYEE_RANGES, FUNDING, PER_PAGE, SENIORITY, enrichPerson, orgByDomain, planLimits, searchCompanies, searchPeople, type ApolloCtx } from './apollo.js';
import { cleanFilters, cleanIntent, emptyFilters, filtersActive, intentFilters, looksLikeDomain, normDomain, relaxSteps, switchKind } from './rules.js';
import { askIntent, draftProfile, fitLines, siteText, type LlmCtx } from './llm.js';
import { sampleCompanies, sampleEnrich, sampleLookup, sampleNamed, samplePeople } from './samples.js';
import { MapsError, placeToOrg, samplePlaces, searchPlaces, searchPlacesGoogle } from './places.js';
import { draftNote, lpOf, lpReady, lpUrl, pushProspect, roleFromTitle, sizeBucket, testConnection } from './launchpad.js';
import { countSpent, fillEmails, pushCompanies, pushPeople, waterfallPlan } from './push.js';
import { createFinder, describe, listFinders, nextRun, runAndSave, saveFinders, annotateTargeting, zonedMidnight } from './finders.js';
import { cleanTrialSettings, convertTrial, endTrialNow, startTrial, trialEndedText, trialLocked, trialView, updateTrial } from './trial.js';
import { usageCompute, usageRead, type UsageSummary } from './usage.js';
import { parsePeopleList, readTests, testFromSearch, testPeople, waterfallStats } from './wfadmin.js';
import { clientDir, readJson, writeJson } from './store.js';
import type { Client, Finder, Org, Person, Place, Profile, RecentSearch } from './types.js';
import { cleanTargeting, describeTargeting, effectiveTargeting, featureOn, targetingActive } from './icp.js';

export const api = Router();

/* ---- auth: a client cookie (access key) and an admin cookie (ADMIN_KEY) ---- */

interface Ctx { client: Client; sample: boolean; live: boolean; apollo: ApolloCtx; llm: LlmCtx; useGpt: boolean }

declare module 'express-serve-static-core' {
  interface Request { piq?: Ctx; admin?: boolean }
}

/** Inside Launchpad's iframe the cookie must be SameSite=None + Secure; on plain http (local dev) that pair is refused, so fall back to Lax. */
function cookieOpts(req: Request) {
  const https = req.secure || config.publicUrl.startsWith('https://');
  return { httpOnly: true, sameSite: (https ? 'none' : 'lax') as 'none' | 'lax', secure: https, path: '/', maxAge: 365 * 86400000 };
}

api.post('/auth/key', (req, res) => {
  const key = String(req.body?.key || '');
  const client = getClientByKey(key);
  if (!client) return res.status(401).json({ error: 'That access key is not valid.' });
  res.cookie('piq_client', key, cookieOpts(req));
  res.json({ ok: true, client: publicClient(client), key });
});

api.post('/auth/location', (req, res) => {
  const loc = String(req.body?.loc || '').trim();
  const k = String(req.body?.k || '');
  if (!k || k !== agencySettings().link_secret) return res.status(401).json({ error: 'This link is not valid. Ask your Launchpad team for a new one.' });
  if (!loc || loc.includes('{{')) return res.status(400).json({ error: 'Launchpad did not pass the account id. Open ProspectIQ from the Launchpad menu.' });
  const client = getClientByLocation(loc);
  if (!client) return res.status(404).json({ error: 'not_setup', message: 'This Launchpad account is not set up for ProspectIQ yet.' });
  res.cookie('piq_client', client.access_key, cookieOpts(req));
  res.json({ ok: true, client: publicClient(client), key: client.access_key });
});

api.post('/auth/admin', (req, res) => {
  const key = String(req.body?.key || '');
  if (!config.adminKey || key !== config.adminKey) return res.status(401).json({ error: 'Wrong admin key.' });
  res.cookie('piq_admin', key, cookieOpts(req));
  res.json({ ok: true });
});

api.post('/auth/logout', (_req, res) => {
  res.clearCookie('piq_client', { path: '/' });
  res.clearCookie('piq_admin', { path: '/' });
  res.json({ ok: true });
});

function isAdmin(req: Request): boolean {
  const k = String(req.cookies?.piq_admin || '');
  return !!config.adminKey && k === config.adminKey;
}

/** The client cookie, or the same key in a header for browsers that drop cookies inside Launchpad's iframe. */
function clientFrom(req: Request): Client | null {
  const asSlug = String(req.query.as || req.body?.as || '');
  if (asSlug && isAdmin(req)) return getClient(asSlug);
  return getClientByKey(String(req.cookies?.piq_client || req.get('x-piq-key') || ''));
}

function ctxFor(req: Request, client: Client, ctx: string): Ctx {
  const keys = effectiveKeys(client);
  const sample = req.query.sample === '1' || req.body?.sample === true || !keys.apollo;
  const live = !sample;
  return { client, sample, live, apollo: { slug: client.slug, key: keys.apollo, ctx }, llm: { slug: client.slug, ctx, key: keys.openai, model: keys.openaiModel }, useGpt: live && !!keys.openai };
}

/** Routes that belong to a switchable feature (admin → Features), by their usage context. */
const FEATURE_OF_CTX: Record<string, { flag: 'targeting' | 'local'; name: string }> = {
  targeting: { flag: 'targeting', name: 'Targeting' },
  'research:places': { flag: 'local', name: 'Local businesses' },
};

function requireClient(ctxName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const client = clientFrom(req);
    if (!client) return res.status(401).json({ error: 'Sign in with your access key.' });
    // A free trial that has ended and waits for the agency: the account is closed to the client (the agency can still look).
    if (trialLocked(client) && !isAdmin(req)) return res.status(402).json({ error: trialEndedText(client), trial_ended: true });
    const gate = FEATURE_OF_CTX[ctxName];
    if (gate && !featureOn(client, gate.flag) && !isAdmin(req)) return res.status(403).json({ error: `${gate.name} is not switched on for this account.` });
    req.piq = ctxFor(req, client, ctxName);
    next();
  };
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Admin only.' });
  req.admin = true;
  next();
}

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

/* ---- who am I ---- */

api.get('/me', (req, res) => {
  const client = clientFrom(req);
  res.json({ client: client ? publicClient(client) : null, admin: isAdmin(req), sample: client ? ctxFor(req, client, 'me').sample : false });
});

api.get('/options', (_req, res) => {
  res.json({ seniority: SENIORITY, departments: DEPARTMENTS, employee_ranges: EMPLOYEE_RANGES, email_status: EMAIL_STATUS, funding: FUNDING, per_page: PER_PAGE });
});

/* ---- recent searches ---- */

const recentFile = (slug: string) => path.join(clientDir(slug), 'recent.json');
function recentAdd(slug: string, r: RecentSearch): void {
  const all = readJson<RecentSearch[]>(recentFile(slug), []).filter((x) => x.q.toLowerCase() !== r.q.toLowerCase());
  all.unshift(r);
  writeJson(recentFile(slug), all.slice(0, 30));
}

api.get('/recent', requireClient('recent'), (req, res) => {
  res.json({ recent: readJson<RecentSearch[]>(recentFile(req.piq!.client.slug), []).slice(0, 12) });
});

/* ---- Scout (the tab was called Ask; the route and the usage context keep the old name): plain words in, leads out ---- */

api.post('/ask', requireClient('research:ask'), wrap(async (req, res) => {
  const { client, sample, live, apollo, llm, useGpt } = req.piq!;
  const q = String(req.body?.q || '').trim().slice(0, 300);
  if (!q) return res.status(400).json({ error: 'Type what leads you are looking for.' });
  const page = Math.max(1, Number(req.body?.page) || 1);
  const pp = PER_PAGE.includes(Number(req.body?.pp)) ? Number(req.body.pp) : 10;
  const read = await askIntent(llm, client.profile, q, useGpt);
  // "show": the same request shown as the people at those companies, or as the companies those people work at.
  // (Not "as": that name is taken, in every request, by an admin acting as a client.)
  const as = req.body?.show === 'people' || req.body?.show === 'companies' ? (req.body.show as 'people' | 'companies') : read.kind;
  let intent = as === read.kind ? read : { ...switchKind(read, as, client.profile), source: read.source, error: read.error };
  let filters = intentFilters(intent);
  const kind = intent.kind;
  const run = (f: typeof filters) => (kind === 'people' ? (live ? searchPeople(apollo, f, page, pp) : Promise.resolve(samplePeople(f, page, pp))) : (live ? searchCompanies(apollo, f, page, pp) : Promise.resolve(sampleCompanies(f, page, pp))));
  let result = await run(filters);
  // Nothing matched every condition: loosen one thing at a time (searches are free) and say what was loosened.
  let widened: string[] = [];
  if (result.total === 0) {
    const tried: string[] = [];
    for (const step of relaxSteps(intent)) {
      const f2 = intentFilters(step.intent);
      const r2 = await run(f2);
      tried.push(step.note);
      if (r2.total > 0) { intent = { ...step.intent, source: read.source, error: read.error }; filters = f2; result = r2; widened = tried; break; }
    }
  }
  // The written fit lines take longer than everything else together; a page that asks for them afterwards ("lazy") gets its results first.
  const lazy = req.body?.lazy === true;
  // Independent look-ups on the same rows, run together: who is already in Launchpad, the targeting verdicts, the fit lines.
  const [, icp, fits] = await Promise.all([
    kind === 'people' ? annotateInLaunchpad(client, result.rows as Person[], live) : null,
    annotateTargeting(client, result.rows, kind, apollo, live),
    fitLines(llm, client.profile, result.rows, intent, kind, useGpt && !lazy),
  ]);
  if (live && page === 1) {
    recentAdd(client.slug, { q, kind, total: result.total, t: Date.now() });
    logActivity(client.slug, { kind: 'search', title: q, detail: `${result.total.toLocaleString('en-US')} ${kind} found`, by: 'client', ok: true, n: result.total });
  }
  const warnings: string[] = [];
  if (intent.error) warnings.push(`GPT could not read the request (${intent.error}); the built-in parser was used.`);
  if (sample) warnings.push(!effectiveKeys(client).apollo ? 'No research key for this client yet: these are sample results.' : 'Sample mode: canned results, nothing is written.');
  res.json({ q, intent, filters, kind, read_kind: read.kind, result, fits, fits_pending: lazy && useGpt && result.rows.length > 0, widened, icp, warnings, sample });
}));

/* ---- the written fit lines for a result already on screen ---- */

api.post('/fits', requireClient('research:ask'), wrap(async (req, res) => {
  const { client, llm, useGpt } = req.piq!;
  const kind = req.body?.kind === 'companies' ? 'companies' : 'people';
  const intent = cleanIntent(req.body?.intent || {});
  const S = (v: unknown, n = 300) => String(v ?? '').slice(0, n);
  // The rows come back from the browser: keep only the facts a fit line is written from, as plain text.
  const rows = (Array.isArray(req.body?.rows) ? (req.body.rows as Record<string, unknown>[]) : []).filter((r) => r && r.id).slice(0, 100).map((r) => (kind === 'people'
    ? { id: S(r.id, 60), title: S(r.title), company: S(r.company), has_email: !!r.has_email }
    : { id: S(r.id, 60), name: S(r.name), industry: S(r.industry), employees: Number(r.employees) || 0, city: S(r.city, 80), state: S(r.state, 80), country: S(r.country, 80), revenue: S(r.revenue, 40), founded: Number(r.founded) || 0, description: S(r.description, 400) })) as unknown as (Person | Org)[];
  res.json({ fits: await fitLines(llm, client.profile, rows, intent, kind, useGpt) });
}));

/* ---- targeting: the client's ideal customer profile ---- */

api.get('/targeting', requireClient('targeting'), (req, res) => res.json({ targeting: req.piq!.client.targeting }));

api.put('/targeting', requireClient('targeting'), (req, res) => {
  const c = getClient(req.piq!.client.slug) || req.piq!.client;
  c.targeting = { ...cleanTargeting(req.body), updated: Date.now() };
  saveClient(c);
  logActivity(c.slug, { kind: 'system', title: 'Targeting updated', detail: targetingActive(c.targeting) ? describeTargeting(c.targeting) : 'No conditions set: matching is off.', by: 'client', ok: true });
  res.json({ client: publicClient(c) });
});

/* ---- the filter tabs ---- */

api.post('/search', requireClient('research:people'), wrap(async (req, res) => {
  const { live, apollo, sample } = req.piq!;
  const kind = req.body?.kind === 'companies' ? 'companies' : 'people';
  req.piq!.apollo.ctx = `research:${req.body?.mode === 'industries' ? 'industries' : kind}`;
  const filters = cleanFilters(req.body?.filters || {});
  const page = Math.max(1, Number(req.body?.page) || 1);
  const pp = PER_PAGE.includes(Number(req.body?.pp)) ? Number(req.body.pp) : 25;
  if (!filtersActive(filters) && !sample) return res.json({ kind, filters, result: null, sample });
  const result = kind === 'people' ? (live ? await searchPeople(apollo, filters, page, pp) : samplePeople(filters, page, pp)) : (live ? await searchCompanies(apollo, filters, page, pp) : sampleCompanies(filters, page, pp));
  const [, icp] = await Promise.all([
    kind === 'people' ? annotateInLaunchpad(req.piq!.client, result.rows as Person[], live) : null,
    annotateTargeting(req.piq!.client, result.rows, kind, apollo, live),
  ]);
  if (live && page === 1) logActivity(req.piq!.client.slug, { kind: 'search', title: filtersSummary(filters, kind), detail: `${result.total.toLocaleString('en-US')} ${kind} found (${req.body?.mode === 'industries' ? 'Industries' : kind === 'people' ? 'People' : 'Companies'} tab)`, by: 'client', ok: true, n: result.total });
  res.json({ kind, filters, result, icp, sample });
}));

/* ---- one company, by its website or by its name ---- */

api.post('/lookup', requireClient('research:lookup'), wrap(async (req, res) => {
  const { client, live, apollo, sample } = req.piq!;
  const typed = String(req.body?.domain ?? req.body?.q ?? '').trim().slice(0, 120);
  if (!typed) return res.status(400).json({ error: 'Enter the company name or its website, such as flowserve.com.' });
  let domain = looksLikeDomain(typed) ? normDomain(typed) : '';
  let others: Org[] = [];
  if (!domain) {
    // A name: find the companies it could be. One clear answer goes straight through; several are offered to choose from.
    const found = live ? (await searchCompanies(apollo, { ...emptyFilters(), oname: typed }, 1, 8)).rows : sampleNamed(typed);
    const pick = pickByName(found, typed);
    if ('candidates' in pick) {
      if (!pick.candidates.length) return res.status(404).json({ error: `No company named "${typed}" was found. Try its website address instead, such as flowserve.com.` });
      return res.json({ candidates: pick.candidates, q: typed, sample });
    }
    domain = pick.domain;
    others = pick.others;
  }
  const titles = cleanFilters({ titles: req.body?.titles }).titles;
  const sen = cleanFilters({ sen: req.body?.sen }).sen;
  const pp = Math.max(1, Math.min(50, Number(req.body?.pp) || 10));
  const imports = String(req.body?.imports || '').slice(0, 1500);
  let org: Org, people: Person[];
  if (live) {
    org = await orgByDomain(apollo, domain);
    people = (await searchPeople(apollo, { ...cleanFilters({}), domains: [domain], titles: titles.length ? titles : client.profile.default_titles, similar: true, sen }, 1, pp)).rows;
    if (!org.name && !people.length) return res.status(404).json({ error: `Nothing found for ${domain}.` });
  } else {
    ({ org, people } = sampleLookup(domain));
  }
  for (const p of people) p.role = roleFromTitle(p.title, client.profile.roles);
  await annotateInLaunchpad(client, people, live);
  if (live) logActivity(client.slug, { kind: 'lookup', title: domain, detail: `${org.name || domain}: ${people.length} people found`, by: 'client', ok: true, n: people.length });
  const [note, message] = draftNote(client.profile, org, people, imports);
  res.json({ org, people, note, message, imports, sample, others });
}));

/* ---- local businesses from Google Maps ---- */

api.post('/places', requireClient('research:places'), wrap(async (req, res) => {
  const { client } = req.piq!;
  const what = String(req.body?.what || '').trim().slice(0, 120);
  const where = String(req.body?.where || '').trim().slice(0, 120);
  const page = Math.max(1, Math.min(10, Number(req.body?.page) || 1));
  if (!what) return res.status(400).json({ error: 'Say what kind of business to look for, such as hotels or dental clinics.' });
  const keys = effectiveKeys(client);
  // Google's own Places API when its key is set, else SerpAPI, else sample places.
  const provider: 'google' | 'serpapi' | 'sample' = req.piq!.sample ? 'sample' : keys.gmaps ? 'google' : keys.serpapi ? 'serpapi' : 'sample';
  const sample = provider === 'sample';
  const token = String(req.body?.token || '').slice(0, 4000);
  let result: Awaited<ReturnType<typeof samplePlaces>> & { next_token?: string };
  if (sample) result = samplePlaces(what, where, page);
  else {
    try {
      const ctx = { slug: client.slug, key: provider === 'google' ? keys.gmaps : keys.serpapi, ctx: 'research:places', cost: agencySettings().maps_cost };
      result = provider === 'google' ? await searchPlacesGoogle(ctx, what, where, token, page) : await searchPlaces(ctx, what, where, page);
    } catch (e) {
      if (e instanceof MapsError) return res.status(502).json({ error: e.message });
      throw e;
    }
  }
  if (!sample && page === 1) logActivity(client.slug, { kind: 'search', title: where ? `${what} in ${where}` : what, detail: `${result.rows.length}${result.more ? '+' : ''} local businesses found (Local businesses tab)`, by: 'client', ok: true, n: result.rows.length });
  const warnings: string[] = [];
  if (sample) warnings.push(!keys.gmaps && !keys.serpapi ? 'No Google Maps key for this account yet: these are sample results.' : 'Sample mode: canned results, nothing is written.');
  res.json({ what, where, result, sample, provider, warnings });
}));

api.post('/push/places', requireClient('research:places'), wrap(async (req, res) => {
  const { client, live, sample } = req.piq!;
  if (sample) return res.status(400).json({ error: 'Sample mode does not push to Launchpad.' });
  const picks = new Set((req.body?.picks || []).map(String));
  const places = ((req.body?.places || []) as Place[]).filter((p) => p && picks.has(String(p.id)) && p.name);
  if (!places.length) return res.status(400).json({ error: 'Tick at least one business.' });
  const r = await pushCompanies(client, places.map(placeToOrg), live);
  if (live) logActivity(client.slug, { kind: 'push', title: `Pushed ${r.results.length} local business${r.results.length === 1 ? '' : 'es'} to Launchpad`, detail: r.results.map((x) => x.name).join(', ') + (r.errors.length ? ` · ${r.errors.length} error${r.errors.length === 1 ? '' : 's'}` : ''), credits: 0, by: 'client', ok: r.errors.length === 0, n: r.results.length, items: r.results.map((x) => ({ name: x.name, company: x.domain, id: x.id })) });
  res.json({ ...r, links: r.results.map((x) => lpUrl(client, 'business', x.id)) });
}));

/* ---- pushes ---- */

api.post('/push/people', requireClient('research:ask'), wrap(async (req, res) => {
  const { client, live, apollo, sample, llm } = req.piq!;
  if (sample) return res.status(400).json({ error: 'Sample mode does not push to Launchpad.' });
  const picks = new Set((req.body?.picks || []).map(String));
  const people = ((req.body?.people || []) as Person[]).filter((p) => picks.has(String(p.id)));
  if (!people.length) return res.status(400).json({ error: 'Tick at least one person.' });
  const roles = (req.body?.roles || {}) as Record<string, string>;
  const need = people.filter((p) => p.has_email || p.email).length;
  const blocked = creditCheck(client, need);
  if (blocked) return res.status(402).json({ error: blocked, credits_left: creditsLeft(client) });
  const r = await pushPeople(client, people, roles, { live, apollo, llm, waterfall: waterfallPlan(client, 'manual', 'research:push') });
  const credits_left = r.spent ? spendCredits(client, r.spent, 'push from the research tabs') : creditsLeft(client);
  if (live) {
    const contacts = r.results.flatMap((x) => x.contacts.map((c) => ({ name: c.name, company: x.company.name, id: c.id, email: c.email })));
    logActivity(client.slug, { kind: 'push', title: `Pushed ${contacts.length} lead${contacts.length === 1 ? '' : 's'} to Launchpad`, detail: [...new Set(r.results.map((x) => x.company.name))].join(', ') + (r.errors.length ? ` · ${r.errors.length} error${r.errors.length === 1 ? '' : 's'}` : ''), credits: r.spent, by: 'client', ok: r.errors.length === 0, n: contacts.length, items: contacts });
  }
  res.json({ ...r, credits_spent: r.spent, credits_left, links: r.results.map((x) => ({ company: lpUrl(client, 'business', x.company.id), opportunity: lpUrl(client, 'opportunity', x.opportunity.id), contacts: x.contacts.map((c) => lpUrl(client, 'contact', c.id)) })), bd: lpUrl(client, 'pipeline') });
}));

api.post('/push/companies', requireClient('research:companies'), wrap(async (req, res) => {
  const { client, live, sample } = req.piq!;
  if (sample) return res.status(400).json({ error: 'Sample mode does not push to Launchpad.' });
  const picks = new Set((req.body?.picks || []).map(String));
  const companies = ((req.body?.companies || []) as Org[]).filter((c) => picks.has(String(c.id)));
  if (!companies.length) return res.status(400).json({ error: 'Tick at least one company.' });
  const r = await pushCompanies(client, companies, live);
  if (live) logActivity(client.slug, { kind: 'push', title: `Pushed ${r.results.length} compan${r.results.length === 1 ? 'y' : 'ies'} to Launchpad`, detail: r.results.map((x) => x.name).join(', '), credits: 0, by: 'client', ok: r.errors.length === 0, n: r.results.length, items: r.results.map((x) => ({ name: x.name, company: x.domain, id: x.id })) });
  res.json({ ...r, links: r.results.map((x) => lpUrl(client, 'business', x.id)) });
}));

api.post('/push/lookup', requireClient('research:lookup'), wrap(async (req, res) => {
  const { client, live, apollo, sample } = req.piq!;
  if (sample) return res.status(400).json({ error: 'Sample mode does not push to Launchpad.' });
  const org = req.body?.org as Org;
  if (!org?.name) return res.status(400).json({ error: 'Nothing to push: look a company up first.' });
  const picks = new Set((req.body?.picks || []).map(String));
  const roles = (req.body?.roles || {}) as Record<string, string>;
  const ticked = ((req.body?.people || []) as Person[]).filter((p) => picks.has(String(p.id)));
  const blocked = creditCheck(client, ticked.filter((p) => p.has_email || p.email).length);
  if (blocked) return res.status(402).json({ error: blocked, credits_left: creditsLeft(client) });
  const contacts: Person[] = [];
  const renames: Record<string, string> = {};
  const errors: string[] = [];
  for (let p of (req.body?.people || []) as Person[]) {
    if (!picks.has(String(p.id))) continue;
    p.role = client.profile.roles.includes(roles[p.id] || '') ? roles[p.id] : roleFromTitle(p.title, client.profile.roles);
    const before = `${p.first} ${p.last}`.trim();
    if (p.last_obf || !p.linkedin) {
      try { p = live ? await enrichPerson(apollo, p, org.domain) : sampleEnrich(p); renames[before] = `${p.first} ${p.last}`.trim(); }
      catch (e) { errors.push(`Could not look up ${before}: ${(e as Error).message}`); }
    }
    if (p.last_obf) p.last = '';
    contacts.push(p);
  }
  if (!contacts.length) return res.status(400).json({ error: 'Tick at least one contact.' });
  if (live) await fillEmails(client, waterfallPlan(client, 'manual', 'research:lookup'), contacts);
  const lp = lpOf(client);
  if (!lpReady(lp)) return res.status(400).json({ error: 'Launchpad is not connected for this client.' });
  const rename = (s: string) => Object.entries(renames).reduce((acc, [a, b]) => acc.split(a).join(b), s);
  const imports = String(req.body?.imports || '');
  const result = await pushProspect(lp, { company: { name: org.name, website: org.website, city: org.city, state: org.state, country: org.country, phone: org.phone, description: (org.description + (imports.trim() ? `\n\nImports (ImportGenius): ${imports.trim()}` : '')).trim(), industry: org.industry, size: sizeBucket(org.employees) }, contacts, note: rename(String(req.body?.note || '')), message: rename(String(req.body?.message || '')) });
  markPushed(client.slug, result.contacts.map((c, i) => ({ researchId: contacts[i]?.id || '', lpId: c.id, name: c.name })));
  const spent = countSpent(result);
  const credits_left = spent ? spendCredits(client, spent, `push from company lookup (${org.domain || org.name})`) : creditsLeft(client);
  logActivity(client.slug, { kind: 'push', title: `Pushed ${result.contacts.length} contact${result.contacts.length === 1 ? '' : 's'} at ${org.name} to Launchpad`, detail: `From company lookup (${org.domain || org.name})${errors.length ? ` · ${errors.length} lookup error${errors.length === 1 ? '' : 's'}` : ''}`, credits: spent, by: 'client', ok: errors.length === 0, n: result.contacts.length, items: result.contacts.map((c) => ({ name: c.name, company: org.name, id: c.id, email: c.email })) });
  res.json({ results: [result], errors, credits_spent: spent, credits_left, links: [{ company: lpUrl(client, 'business', result.company.id), opportunity: lpUrl(client, 'opportunity', result.opportunity.id), contacts: result.contacts.map((c) => lpUrl(client, 'contact', c.id)) }], bd: lpUrl(client, 'pipeline') });
}));

/* ---- finders ---- */

function finderView(f: Finder, tz: string) {
  return { ...f, seen: undefined, seen_count: f.seen?.length || 0, when: describe(f, tz), next: nextRun(f, tz) };
}

api.get('/finders', requireClient('finders'), (req, res) => {
  const { client } = req.piq!;
  const all = listFinders(client.slug);
  res.json({ finders: all.map((f) => finderView(f, client.launchpad.timezone)), auto_push: autoPushState(client), active_finders: all.filter((f) => f.enabled).length });
});

api.post('/finders', requireClient('finders'), wrap(async (req, res) => {
  const { client } = req.piq!;
  const blocked = finderLimitText(maxFinders(client), listFinders(client.slug).filter((f) => f.enabled).length);
  if (blocked) return res.status(400).json({ error: blocked });
  const f = createFinder(client, { ...(req.body || {}), icp_only: typeof req.body?.icp_only === 'boolean' ? req.body.icp_only : !!effectiveTargeting(client).finders_icp_only });
  res.json({ finder: finderView(f, client.launchpad.timezone) });
}));

api.post('/finders/:id/run', requireClient('finders'), wrap(async (req, res) => {
  const { client, live, sample } = req.piq!;
  const r = await runAndSave(client, String(req.params.id), live && !sample, 'client');
  res.json({ ...r, seen: undefined, links: r.pushed.map((p) => lpUrl(client, 'contact', p.id)) });
}));

api.post('/finders/:id/toggle', requireClient('finders'), (req, res) => {
  const { client } = req.piq!;
  const current = listFinders(client.slug);
  const target = current.find((f) => f.id === req.params.id);
  if (target && !target.enabled) {
    const blocked = finderLimitText(maxFinders(client), current.filter((f) => f.enabled).length);
    if (blocked) return res.status(400).json({ error: blocked });
  }
  const all = current.map((f) => (f.id === req.params.id ? { ...f, enabled: !f.enabled } : f));
  saveFinders(client.slug, all);
  res.json({ ok: true });
});

api.post('/finders/:id/icp', requireClient('finders'), (req, res) => {
  const { client } = req.piq!;
  const all = listFinders(client.slug).map((f) => (f.id === req.params.id ? { ...f, icp_only: !f.icp_only } : f));
  saveFinders(client.slug, all);
  res.json({ ok: true, icp_only: !!all.find((f) => f.id === req.params.id)?.icp_only });
});

api.delete('/finders/:id', requireClient('finders'), (req, res) => {
  const { client } = req.piq!;
  saveFinders(client.slug, listFinders(client.slug).filter((f) => f.id !== req.params.id));
  res.json({ ok: true });
});

/* ---- the activity log ---- */

api.get('/activity', requireClient('activity'), (req, res) => {
  const { client } = req.piq!;
  if (!isAdmin(req) && client.flags.show_activity === false) return res.status(403).json({ error: 'The activity log is not switched on for this account.' });
  res.json(readActivity(client.slug, { page: Number(req.query.page), per: Number(req.query.per), kind: String(req.query.kind || ''), ref: String(req.query.ref || '') }));
});

/** A short line for a filter search in the log. */
function filtersSummary(f: ReturnType<typeof cleanFilters>, kind: string): string {
  const bits = [f.titles.join('/'), f.sen.join('/'), f.okw.join('/'), f.oname, f.domains.join('/'), [...f.ploc, ...f.oloc].join('/'), f.size.length ? `${f.size.length} size band${f.size.length === 1 ? '' : 's'}` : '', f.rev_min || f.rev_max ? `revenue ${f.rev_min || '0'}–${f.rev_max || '∞'}` : '', f.tech.join('/'), f.kw, f.oids.length ? `${f.oids.length} picked companies` : ''].filter(Boolean);
  return bits.length ? bits.join(' · ').slice(0, 200) : `All ${kind}`;
}

/* ---- usage ---- */

/** The same window one period earlier, for the "vs the period before" chips. */
function previousTotals(slug: string, days: number, tz: string) {
  const now = Date.now();
  const rows = usageReadSince(slug, now - 2 * days * 86400000).filter((r) => r.t < now - days * 86400000);
  return usageCompute(rows, days, tz).totals;
}

api.get('/usage', requireClient('usage'), wrap(async (req, res) => {
  const { client, live, apollo, sample } = req.piq!;
  const admin = isAdmin(req);
  if (!admin && !client.flags.show_usage) return res.status(403).json({ error: 'Usage is not switched on for this account.' });
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const summary = usageCompute(usageRead(client.slug, days), days, client.launchpad.timezone);
  const prev = previousTotals(client.slug, days, client.launchpad.timezone);
  let plan: unknown[] = [];
  if (admin && live && !sample) { try { plan = await planLimits(apollo); } catch { plan = []; } }
  res.json({ summary: admin ? summary : stripCost(summary), prev: admin ? prev : { ...prev, cost: 0 }, plan, show_cost: admin, credits: creditsView(client), ledger: creditLedger(client.slug, 30) });
}));

/** What a client may see: counts and tokens, never money. */
function stripCost(s: UsageSummary): UsageSummary {
  const out = JSON.parse(JSON.stringify(s)) as UsageSummary;
  out.totals.cost = 0; out.totals.cost_known = false;
  for (const d of out.by_day) d.cost = 0;
  for (const v of Object.values(out.by_ctx)) v.cost = 0;
  for (const v of Object.values(out.by_model)) { v.cost = 0; v.known = false; }
  for (const r of out.recent) if ('cost' in r) r.cost = null;
  return out;
}

/* ---- admin ---- */

const admin = Router();
admin.use(requireAdmin);

admin.get('/clients', (_req, res) => {
  res.json({ clients: listClients().map((c) => ({ slug: c.slug, name: c.name, enabled: c.enabled, created: c.created, connected: lpReady(lpOf(c)), has_openai: !!effectiveKeys(c).openai, has_apollo: !!effectiveKeys(c).apollo, has_maps: !!(effectiveKeys(c).gmaps || effectiveKeys(c).serpapi), finders: listFinders(c.slug).length, trial: trialView(c) })) });
});

admin.post('/clients', (req, res) => {
  try {
    // `trial`: true or false as ticked on the form; left out, the "new clients start on a free trial" setting decides.
    const c = createClient({ slug: String(req.body?.slug || req.body?.name || ''), name: String(req.body?.name || ''), trial: typeof req.body?.trial === 'boolean' ? req.body.trial : undefined });
    res.json({ client: c });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

admin.get('/clients/:slug', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  res.json({ client: adminView(c), links: menuLinks(c), finders: listFinders(c.slug).map((f) => finderView(f, c.launchpad.timezone)), trial: trialView(c) });
});

admin.put('/clients/:slug', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const b = req.body || {};
  if (typeof b.name === 'string') c.name = b.name.trim().slice(0, 80) || c.name;
  if (typeof b.enabled === 'boolean') c.enabled = b.enabled;
  // Secrets: a blank keeps what is stored, null clears it, anything else replaces it.
  if (b.launchpad && typeof b.launchpad === 'object') {
    for (const k of ['location_id', 'app_url', 'pipeline', 'quote_stage', 'owner', 'timezone'] as const) if (typeof b.launchpad[k] === 'string') c.launchpad[k] = b.launchpad[k].trim();
    if (b.launchpad.token === null) c.launchpad.token = '';
    else if (typeof b.launchpad.token === 'string' && b.launchpad.token.trim()) c.launchpad.token = b.launchpad.token.trim();
  }
  if (b.keys && typeof b.keys === 'object') {
    if (typeof b.keys.openai_model === 'string') c.keys.openai_model = b.keys.openai_model.trim();
    for (const k of ['openai', 'apollo', 'treg', 'serpapi', 'gmaps'] as const) {
      if (b.keys[k] === null) c.keys[k] = '';
      else if (typeof b.keys[k] === 'string' && b.keys[k].trim()) c.keys[k] = b.keys[k].trim();
    }
  }
  if (b.flags && typeof b.flags === 'object') {
    if (typeof b.flags.show_usage === 'boolean') c.flags.show_usage = b.flags.show_usage;
    if (typeof b.flags.show_activity === 'boolean') c.flags.show_activity = b.flags.show_activity;
    if (typeof b.flags.email_waterfall === 'boolean' && b.flags.email_waterfall !== c.flags.email_waterfall) {
      c.flags.email_waterfall = b.flags.email_waterfall;
      logActivity(c.slug, { kind: 'system', title: `Email waterfall switched ${b.flags.email_waterfall ? 'on' : 'off'}`, detail: b.flags.email_waterfall ? 'Pushes and finders look up a work email for leads the research database has none for.' : '', by: 'admin', ok: true, n: 0 });
    }
    // Feature access: the Targeting tab (and all matching) and the Local businesses tab.
    const features = [
      ['targeting', 'Targeting', 'The Targeting tab is back: leads are matched, highlighted, tagged and summarised against the saved targeting again.', 'The Targeting tab is hidden. Nothing is matched or tagged, finders push everything they find, and the saved targeting is kept for later.'],
      ['local', 'Local businesses', 'The Local businesses tab is back.', 'The Local businesses tab is hidden and Maps searches are refused for this account.'],
    ] as const;
    for (const [flag, name, onText, offText] of features) {
      if (typeof b.flags[flag] === 'boolean' && b.flags[flag] !== (c.flags[flag] !== false)) {
        c.flags[flag] = b.flags[flag];
        logActivity(c.slug, { kind: 'system', title: `${name} switched ${b.flags[flag] ? 'on' : 'off'}`, detail: b.flags[flag] ? onText : offText, by: 'admin', ok: true, n: 0 });
      }
    }
  }
  if (b.auto_push && typeof b.auto_push === 'object') {
    const st = autoPushState(c);
    if (Number.isFinite(Number(b.auto_push.daily))) {
      c.auto_push = { ...c.auto_push, daily: Math.max(0, Math.round(Number(b.auto_push.daily))), day: st.day, used: st.used };
      logActivity(c.slug, { kind: 'credits', title: `Automatic push limit set to ${c.auto_push.daily} a day`, detail: 'Applies to the finders only; manual pushes are limited by credits.', credits: 0, by: 'admin', ok: true, n: 0 });
    }
    if (Number.isFinite(Number(b.auto_push.max_finders))) {
      c.auto_push = { ...c.auto_push, max_finders: Math.max(0, Math.round(Number(b.auto_push.max_finders))) };
      logActivity(c.slug, { kind: 'credits', title: `Finders running at once set to ${c.auto_push.max_finders}`, detail: 'Finders beyond the limit have to be paused or removed before another can run.', credits: 0, by: 'admin', ok: true, n: 0 });
    }
  }
  if (b.profile && typeof b.profile === 'object') c.profile = cleanProfile({ ...c.profile, ...b.profile });
  if (b.targeting && typeof b.targeting === 'object') {
    c.targeting = { ...cleanTargeting(b.targeting), updated: Date.now() };
    logActivity(c.slug, { kind: 'system', title: 'Targeting updated', detail: targetingActive(c.targeting) ? describeTargeting(c.targeting) : 'No conditions set: matching is off.', by: 'admin', ok: true });
  }
  saveClient(c);
  res.json({ client: adminView(c), links: menuLinks(c) });
});

admin.get('/clients/:slug/activity', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  res.json(readActivity(c.slug, { page: Number(req.query.page), per: Number(req.query.per), kind: String(req.query.kind || ''), ref: String(req.query.ref || '') }));
});

admin.get('/clients/:slug/credits', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  res.json({ credits: creditsView(c), ledger: creditLedger(c.slug, 100), auto_push: autoPushState(c) });
});

admin.post('/clients/:slug/credits', (req, res) => {
  let c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const add = Number(req.body?.add);
  const monthly = Number(req.body?.monthly);
  if (req.body?.restore === true) c = restoreFull(c);
  else if (Number.isFinite(add) && add !== 0) c = addCredits(c, add, String(req.body?.reason || (add > 0 ? 'bonus credits' : 'adjustment')).slice(0, 120));
  else if (Number.isFinite(monthly)) c = setMonthly(c, monthly);
  else return res.status(400).json({ error: 'Send restore (back to the full allowance), add (bonus credits for this month) or monthly (the allowance).' });
  res.json({ credits: creditsView(c), ledger: creditLedger(c.slug, 100), auto_push: autoPushState(c) });
});

/* ---- the free trial: its length, credits, finders, and what happens when it ends ---- */

const trialPayload = (c: Client) => ({ trial: trialView(c), done: c.trial_done || null, defaults: agencySettings().trial, credits: creditsView(c), monthly: c.credits.monthly, timezone: c.launchpad.timezone });

admin.get('/clients/:slug/trial', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  res.json(trialPayload(c));
});

admin.post('/clients/:slug/trial', (req, res) => {
  let c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const b = req.body || {};
  const action = String(b.action || '');
  if (action === 'start') {
    const days = Number(b.days);
    if (b.days !== undefined && b.days !== '' && !(Number.isFinite(days) && days >= 1)) return res.status(400).json({ error: 'The trial needs to last at least one day.' });
    c = startTrial(c, { days: b.days, credits: b.credits, max_finders: b.max_finders, then: b.then });
  } else if (action === 'update') {
    if (!c.trial) return res.status(400).json({ error: 'This account is not on a free trial. Start one first.' });
    const patch: { ends?: number; credits?: unknown; max_finders?: unknown; then?: unknown } = { credits: b.credits, max_finders: b.max_finders, then: b.then };
    // The last day comes as a calendar date: the trial runs to the end of that day in the client's timezone.
    if (typeof b.ends_on === 'string' && b.ends_on) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b.ends_on);
      if (!m) return res.status(400).json({ error: 'The last day must be a date, such as 2027-01-15.' });
      // One second before the next midnight, so the date shown for the end is this day and not the next.
      const ends = zonedMidnight(Number(m[1]), Number(m[2]), Number(m[3]), c.launchpad.timezone || 'UTC') + 86400000 - 1000;
      if (!(ends > c.trial.started)) return res.status(400).json({ error: 'The last day cannot be before the day the trial started.' });
      patch.ends = ends;
    } else if (b.extend_days !== undefined && b.extend_days !== '') {
      const add = Math.round(Number(b.extend_days));
      if (!Number.isFinite(add) || add === 0) return res.status(400).json({ error: 'Say how many days to add.' });
      // Extending a trial that is already over counts from today, so "3 more days" means three days from now.
      patch.ends = Math.max(c.trial.ends, Date.now()) + add * 86400000;
      if (!(patch.ends > c.trial.started)) return res.status(400).json({ error: 'That would end the trial before it started.' });
    }
    c = updateTrial(c, patch);
  } else if (action === 'end') {
    if (!c.trial) return res.status(400).json({ error: 'This account is not on a free trial.' });
    c = endTrialNow(c);
  } else if (action === 'convert') {
    if (!c.trial) return res.status(400).json({ error: 'This account is not on a free trial.' });
    const monthly = b.monthly === undefined || b.monthly === '' ? undefined : Number(b.monthly);
    if (monthly !== undefined && !(Number.isFinite(monthly) && monthly >= 0)) return res.status(400).json({ error: 'The monthly allowance must be a number, 0 or more.' });
    c = convertTrial(c, 'admin', monthly);
  } else return res.status(400).json({ error: 'Send an action: start, update, end or convert.' });
  res.json(trialPayload(getClient(c.slug) || c));
});

admin.get('/overview', (_req, res) => {
  const clients = listClients();
  const now = Date.now();
  const dayStart = now - 86400000;
  const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
  const rows = clients.map((c) => {
    const acts = readActivity(c.slug, { per: 100 }).rows;
    return { slug: c.slug, name: c.name, enabled: c.enabled, connected: lpReady(lpOf(c)), credits: creditsView(c), trial: trialView(c), finders: listFinders(c.slug).length, last: acts[0] || null, acts };
  });
  const all = rows.flatMap((r) => r.acts);
  const totals = {
    clients: rows.length,
    connected: rows.filter((r) => r.connected).length,
    finders: rows.reduce((n, r) => n + r.finders, 0),
    credits_total: rows.reduce((n, r) => n + r.credits.total, 0),
    credits_used: rows.reduce((n, r) => n + r.credits.used, 0),
    credits_left: rows.reduce((n, r) => n + r.credits.left, 0),
    clients_out: rows.filter((r) => r.credits.left <= 0).length,
    on_trial: rows.filter((r) => r.trial?.state === 'active').length,
    trials_ended: rows.filter((r) => r.trial?.state === 'ended').length,
    pushed_month: all.filter((a) => (a.kind === 'push' || a.kind === 'finder') && a.t >= monthStart).reduce((n, a) => n + (a.n || 0), 0),
    searches_month: all.filter((a) => a.kind === 'search' && a.t >= monthStart).length,
    finder_runs_today: all.filter((a) => a.kind === 'finder' && a.t >= dayStart).length,
  };
  res.json({ totals, clients: rows.map(({ acts: _a, ...r }) => r) });
});

/* ---- the overview feed: every client's activity, newest first, in pages ---- */
admin.get('/activity', (req, res) => {
  const slug = String(req.query.client || '');
  const clients = listClients().filter((c) => !slug || c.slug === slug).map((c) => ({ slug: c.slug, name: c.name }));
  res.json(readActivityAll(clients, { page: Number(req.query.page), per: Number(req.query.per), kind: String(req.query.kind || '') }));
});

admin.get('/link', (_req, res) => {
  const s = agencySettings();
  res.json({ url: universalLink(), docs_url: teamDocsUrl(), secret_set: !!s.link_secret, support_email: s.support_email, credit_cost: s.credit_cost, maps_cost: s.maps_cost, keys: agencyKeyStates(), trial: s.trial });
});

admin.put('/settings', (req, res) => {
  const patch: Partial<AgencySettings> = {};
  if (req.body?.support_email !== undefined) {
    const email = String(req.body.support_email ?? '').trim().slice(0, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'That does not look like an email address.' });
    patch.support_email = email;
  }
  if (req.body?.credit_cost !== undefined) {
    const cost = Number(req.body.credit_cost);
    if (!Number.isFinite(cost) || cost < 0 || cost > 100) return res.status(400).json({ error: 'The credit cost must be a number of dollars, 0 or more.' });
    patch.credit_cost = Math.round(cost * 10000) / 10000;
  }
  if (req.body?.maps_cost !== undefined) {
    const cost = Number(req.body.maps_cost);
    if (!Number.isFinite(cost) || cost < 0 || cost > 100) return res.status(400).json({ error: 'The Maps search cost must be a number of dollars, 0 or more.' });
    patch.maps_cost = Math.round(cost * 10000) / 10000;
  }
  if (req.body?.keys && typeof req.body.keys === 'object') {
    const keys = { ...agencySettings().keys };
    for (const k of ['openai', 'apollo', 'treg', 'serpapi', 'gmaps'] as const) {
      const v = req.body.keys[k];
      if (v === null) keys[k] = '';
      else if (typeof v === 'string' && v.trim()) keys[k] = v.trim();
    }
    patch.keys = keys;
  }
  if (req.body?.trial && typeof req.body.trial === 'object') {
    const t = req.body.trial as Record<string, unknown>;
    if (t.days !== undefined && !(Number(t.days) >= 1)) return res.status(400).json({ error: 'A trial needs to last at least one day.' });
    if (t.credits !== undefined && !(Number(t.credits) >= 0)) return res.status(400).json({ error: 'Trial credits must be a number, 0 or more.' });
    patch.trial = cleanTrialSettings(t, agencySettings().trial);
  }
  const s = saveAgencySettings(patch);
  res.json({ support_email: s.support_email, credit_cost: s.credit_cost, maps_cost: s.maps_cost, keys: agencyKeyStates(), trial: s.trial });
});

/* ---- the cost report: every client's spend, by month, account, feature, model and day ---- */
admin.get('/costs', (req, res) => {
  const months = Math.max(1, Math.min(24, Number(req.query.months) || 12));
  const since = Date.now() - (months + 1) * 31 * 86400000;
  const clients = listClients().map((c) => ({ slug: c.slug, name: c.name, timezone: c.launchpad.timezone || 'UTC', rows: usageReadSince(c.slug, since) }));
  res.json(costReport(clients, { months, selected: String(req.query.month || ''), creditCost: agencySettings().credit_cost, mapsCost: agencySettings().maps_cost }));
});

/* ---- the email waterfall: how it has done, and a tester that pushes nothing ---- */

admin.get('/waterfall', (req, res) => {
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
  const key = !!agencySettings().keys.treg || !!config.tregKey;
  const clients = listClients().map((c) => ({ slug: c.slug, name: c.name, waterfall: !!c.flags.email_waterfall, has_apollo: !!effectiveKeys(c).apollo }));
  res.json({ ...waterfallStats(days), tests: readTests(100), key_set: key, clients });
});

admin.post('/waterfall/test', wrap(async (req, res) => {
  const c = getClient(String(req.body?.client || ''));
  if (!c) return res.status(404).json({ error: 'Pick a client to log the lookups under.' });
  const people = parsePeopleList(String(req.body?.text || '')).slice(0, 20);
  if (!people.length) return res.status(400).json({ error: 'No people found: one per line, a name and a company domain, or a LinkedIn URL.' });
  res.json({ rows: await testPeople(c, people) });
}));

admin.post('/waterfall/search', wrap(async (req, res) => {
  const c = getClient(String(req.body?.client || ''));
  if (!c) return res.status(404).json({ error: 'Pick a client to search as.' });
  const q = String(req.body?.q || '').trim().slice(0, 300);
  if (!q) return res.status(400).json({ error: 'Type a request, as a client would on Scout.' });
  res.json(await testFromSearch(c, q, Number(req.body?.n) || 10));
}));

admin.post('/link/rotate', (_req, res) => {
  rotateLinkSecret();
  res.json({ url: universalLink() });
});

admin.post('/clients/:slug/rotate-key', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  c.access_key = newKey();
  saveClient(c);
  res.json({ client: adminView(c), links: menuLinks(c) });
});

admin.delete('/clients/:slug', (req, res) => {
  deleteClient(String(req.params.slug));
  res.json({ ok: true });
});

admin.post('/clients/:slug/test', wrap(async (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const lp = lpOf(c);
  const given = Object.fromEntries(Object.entries((req.body?.launchpad || {}) as Record<string, unknown>).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
  const result = await testConnection({ ...lp, ...given });
  res.json(result);
}));

admin.post('/clients/:slug/draft', wrap(async (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const keys = effectiveKeys(c);
  if (!keys.openai) return res.status(400).json({ error: 'Add an OpenAI key (client or agency) before drafting from a website.' });
  const url = String(req.body?.url || '').trim();
  if (!url) return res.status(400).json({ error: 'Enter the website address.' });
  const text = await siteText(url);
  const profile = await draftProfile({ slug: c.slug, ctx: 'admin:draft', key: keys.openai, model: keys.openaiModel }, text, url);
  res.json({ profile });
}));

admin.get('/clients/:slug/usage', (req, res) => {
  const c = getClient(String(req.params.slug));
  if (!c) return res.status(404).json({ error: 'No such client.' });
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  res.json({ summary: usageCompute(usageRead(c.slug, days), days, c.launchpad.timezone), prev: previousTotals(c.slug, days, c.launchpad.timezone) });
});

api.use('/admin', admin);

function menuLinks(c: Client): { label: string; url: string }[] {
  const base = `${config.publicUrl}/?key=${encodeURIComponent(c.access_key)}`;
  return [{ label: 'ProspectIQ (this client only)', url: base }, { label: 'ProspectIQ (one link for every sub-account)', url: universalLink() }];
}

function cleanProfile(p: Partial<Profile>): Profile {
  const list = (v: unknown, cap: number) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean).slice(0, cap) : []);
  const templates: Record<string, string[]> = {};
  if (p.templates && typeof p.templates === 'object') for (const [g, items] of Object.entries(p.templates)) { const l = list(items, 6); if (g.trim() && l.length) templates[g.trim().slice(0, 60)] = l; }
  const angles = Array.isArray(p.angles) ? p.angles.filter((a) => a && typeof a === 'object').map((a) => ({ match: String(a.match || '.').slice(0, 200), what: String(a.what || '').slice(0, 200), why: String(a.why || '').slice(0, 300) })).slice(0, 8) : [];
  const roles = list(p.roles, 8);
  return { company: String(p.company || '').trim().slice(0, 80), sells: String(p.sells || '').trim().slice(0, 600), sells_to: String(p.sells_to || '').trim().slice(0, 600), industries: list(p.industries, 30), roles: roles.length ? roles : ['Purchasing', 'Operations', 'Executive', 'Other'], angles, templates, default_titles: list(p.default_titles, 20) };
}
