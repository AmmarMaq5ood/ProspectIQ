import path from 'node:path';
import { appendLine, clientDir } from './store.js';
import { agencySettings, getClient, saveClient } from './clients.js';
import { logActivity } from './activity.js';
import type { Client, CreditEntry, Trial } from './types.js';

/**
 * Free trials. An account on a trial has its own pool of credits for a set
 * number of days; the monthly allowance waits until the trial is over. The
 * agency sets the length, the credits, how many finders may run and what
 * happens at the end: the account is locked until the agency moves it to a
 * plan, or it carries on with its monthly allowance on its own. Defaults for
 * new trials are on Admin → Settings; every trial can be changed while it
 * runs on Admin → the client → Free trial.
 */

export type TrialThen = 'lock' | 'paid';
export interface TrialSettings { days: number; credits: number; max_finders: number; then: TrialThen; new_clients: boolean }

export const TRIAL_DEFAULTS: TrialSettings = { days: 7, credits: 50, max_finders: 1, then: 'lock', new_clients: false };
export const TRIAL_MAX_DAYS = 365;
const DAY = 86400000;

const int = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== '' && v !== undefined ? Math.max(min, Math.min(max, n)) : fallback;
};

/** The agency's defaults for new trials, whatever was stored. */
export function cleanTrialSettings(v: unknown, base: TrialSettings = TRIAL_DEFAULTS): TrialSettings {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof TrialSettings, unknown>>;
  return {
    days: int(s.days, base.days, 1, TRIAL_MAX_DAYS),
    credits: int(s.credits, base.credits, 0, 1000000),
    max_finders: int(s.max_finders, base.max_finders, 0, 50),
    then: s.then === 'paid' || s.then === 'lock' ? s.then : base.then,
    new_clients: typeof s.new_clients === 'boolean' ? s.new_clients : base.new_clients,
  };
}

/** A stored trial made safe to read (older or hand-edited records). */
export function cleanTrial(t: unknown): Trial | undefined {
  if (!t || typeof t !== 'object') return undefined;
  const x = t as Partial<Record<keyof Trial, unknown>>;
  const ends = Number(x.ends);
  if (!Number.isFinite(ends) || ends <= 0) return undefined;
  const started = Number.isFinite(Number(x.started)) && Number(x.started) > 0 ? Number(x.started) : ends - TRIAL_DEFAULTS.days * DAY;
  return { started, ends, credits: int(x.credits, TRIAL_DEFAULTS.credits, 0, 1000000), used: int(x.used, 0, 0, 100000000), max_finders: int(x.max_finders, TRIAL_DEFAULTS.max_finders, 0, 50), then: x.then === 'paid' ? 'paid' : 'lock' };
}

export const trialActive = (c: Client, now = Date.now()): boolean => !!c.trial && now < c.trial.ends;
export const trialEnded = (c: Client, now = Date.now()): boolean => !!c.trial && now >= c.trial.ends;
/** The trial is over and the account waits for the agency: the client sees the trial-ended page, nothing runs. */
export const trialLocked = (c: Client, now = Date.now()): boolean => trialEnded(c, now) && c.trial!.then === 'lock';

export function dateLabel(ms: number, timeZone: string): string {
  try { return new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(ms)); }
  catch { return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(ms)); }
}

/** YYYY-MM-DD of a moment in a timezone (for the end-date field). */
export function dateKey(ms: number, timeZone: string): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
  catch { return new Date(ms).toISOString().slice(0, 10); }
}

export interface TrialView {
  state: 'active' | 'ended';
  /** Ended and waiting for the agency: the client is shown the trial-ended page. */
  locked: boolean;
  started: number;
  ends: number;
  ends_label: string;
  ends_on: string;
  days_total: number;
  days_left: number;
  credits: number;
  used: number;
  left: number;
  max_finders: number;
  then: TrialThen;
}

/** What the app and the admin panel show about a trial; null when the account is not on one. */
export function trialView(c: Client, now = Date.now()): TrialView | null {
  const t = c.trial;
  if (!t) return null;
  const tz = c.launchpad?.timezone || 'UTC';
  const active = now < t.ends;
  return {
    state: active ? 'active' : 'ended',
    locked: !active && t.then === 'lock',
    started: t.started,
    ends: t.ends,
    ends_label: dateLabel(t.ends, tz),
    ends_on: dateKey(t.ends, tz),
    days_total: Math.max(1, Math.round((t.ends - t.started) / DAY)),
    days_left: active ? Math.max(1, Math.ceil((t.ends - now) / DAY)) : 0,
    credits: t.credits,
    used: t.used,
    left: active ? Math.max(0, t.credits - t.used) : 0,
    max_finders: t.max_finders,
    then: t.then,
  };
}

const contact = (email: string): string => (email ? `email ${email}` : 'contact your Launchpad team');

/** What a client reads once the trial is over. */
export function trialEndedText(c: Client, supportEmail = agencySettings().support_email): string {
  const when = c.trial ? ` on ${dateLabel(c.trial.ends, c.launchpad?.timezone || 'UTC')}` : '';
  return `Your free trial ended${when}. To carry on with ProspectIQ, ${contact(supportEmail)} to choose a plan.`;
}

/** What a client reads when the trial's credits are used up before its last day. */
export function trialOutOfCreditsText(c: Client, supportEmail = agencySettings().support_email): string {
  const t = c.trial!;
  return `You have used all ${t.credits.toLocaleString('en-US')} credits of your free trial, which runs until ${dateLabel(t.ends, c.launchpad?.timezone || 'UTC')}. To carry on, ${contact(supportEmail)} to choose a plan.`;
}

/* ---- changes: every one is written to the credit history and the activity log ---- */

const ledger = (slug: string) => path.join(clientDir(slug), 'credits.jsonl');
const leftOf = (c: Client): number => (c.trial ? (Date.now() < c.trial.ends ? Math.max(0, c.trial.credits - c.trial.used) : 0) : Math.max(0, (c.credits?.monthly || 0) + (c.credits?.extra || 0) - (c.credits?.used || 0)));
const note = (c: Client, delta: number, reason: string, by: string) => appendLine(ledger(c.slug), { t: Date.now(), delta, reason, by, left: leftOf(c) } satisfies CreditEntry);
const thenText = (then: TrialThen, monthly: number) => (then === 'paid' ? `then the monthly allowance of ${monthly.toLocaleString('en-US')} credits starts on its own` : 'then the account is locked until it is moved to a plan');

export interface TrialInput { days?: unknown; credits?: unknown; max_finders?: unknown; then?: unknown; ends?: unknown }

/** Put an account on a trial (or start a new one over an old one). Blank fields take the agency's defaults. */
export function startTrial(client: Client, input: TrialInput = {}, by: 'admin' | 'system' = 'admin', now = Date.now()): Client {
  const c = getClient(client.slug) || client;
  const d = cleanTrialSettings(input, agencySettings().trial);
  c.trial = { started: now, ends: now + d.days * DAY, credits: d.credits, used: 0, max_finders: d.max_finders, then: d.then };
  saveClient(c);
  const tz = c.launchpad.timezone;
  note(c, d.credits, `free trial started: ${d.days} day${d.days === 1 ? '' : 's'}, ${d.credits.toLocaleString('en-US')} credits, until ${dateLabel(c.trial.ends, tz)}`, by);
  logActivity(c.slug, { kind: 'credits', title: `Free trial started: ${d.days} day${d.days === 1 ? '' : 's'}, ${d.credits.toLocaleString('en-US')} credits`, detail: `Ends ${dateLabel(c.trial.ends, tz)}; ${d.max_finders} finder${d.max_finders === 1 ? '' : 's'} at a time; ${thenText(d.then, c.credits.monthly)}.`, by, ok: true });
  return c;
}

/** Change a trial that is set: its last day (`ends`, epoch ms), credits, finders at a time, or what happens at the end. */
export function updateTrial(client: Client, input: TrialInput, by: 'admin' | 'system' = 'admin'): Client {
  const c = getClient(client.slug) || client;
  const t = c.trial;
  if (!t) return c;
  const tz = c.launchpad.timezone;
  const changes: string[] = [];
  let delta = 0;
  if (input.ends !== undefined && Number.isFinite(Number(input.ends)) && Number(input.ends) > t.started && Math.round(Number(input.ends)) !== t.ends) {
    t.ends = Math.min(Math.round(Number(input.ends)), t.started + TRIAL_MAX_DAYS * DAY * 2);
    changes.push(`ends ${dateLabel(t.ends, tz)}`);
  }
  if (input.credits !== undefined) {
    const n = int(input.credits, t.credits, 0, 1000000);
    if (n !== t.credits) { delta = n - t.credits; t.credits = n; changes.push(`${n.toLocaleString('en-US')} trial credits`); }
  }
  if (input.max_finders !== undefined) {
    const n = int(input.max_finders, t.max_finders, 0, 50);
    if (n !== t.max_finders) { t.max_finders = n; changes.push(`${n} finder${n === 1 ? '' : 's'} at a time`); }
  }
  if ((input.then === 'lock' || input.then === 'paid') && input.then !== t.then) {
    t.then = input.then;
    changes.push(thenText(t.then, c.credits.monthly));
  }
  if (!changes.length) return c;
  saveClient(c);
  note(c, delta, `free trial changed: ${changes.join('; ')}`, by);
  logActivity(c.slug, { kind: 'credits', title: 'Free trial changed', detail: changes.join('; ') + '.', by, ok: true });
  return c;
}

/** The trial is over and the account is on its monthly allowance from now on. `monthly` sets a new allowance on the way. */
export function convertTrial(client: Client, by: 'admin' | 'system' = 'admin', monthly?: number, now = Date.now()): Client {
  const c = getClient(client.slug) || client;
  const t = c.trial;
  if (!t) return c;
  if (typeof monthly === 'number' && Number.isFinite(monthly)) c.credits.monthly = Math.max(0, Math.round(monthly));
  // The plan starts with a full month: nothing used, no bonus carried over.
  c.credits.used = 0;
  c.credits.extra = 0;
  c.trial_done = { started: t.started, ends: Math.min(t.ends, now), credits: t.credits, used: t.used, closed: now, how: 'paid' };
  delete c.trial;
  saveClient(c);
  note(c, 0, `free trial closed: on the monthly allowance of ${c.credits.monthly.toLocaleString('en-US')} credits (${t.used.toLocaleString('en-US')} of ${t.credits.toLocaleString('en-US')} trial credits were used)`, by);
  logActivity(c.slug, { kind: 'credits', title: by === 'system' ? 'Free trial ended: the monthly allowance has started' : 'Moved from the free trial to a plan', detail: `${c.credits.monthly.toLocaleString('en-US')} credits a month; ${t.used.toLocaleString('en-US')} of ${t.credits.toLocaleString('en-US')} trial credits were used.`, by, ok: true });
  return c;
}

/** Stop the trial today. What happens next follows the trial's own setting (lock, or the monthly allowance). */
export function endTrialNow(client: Client, by: 'admin' | 'system' = 'admin', now = Date.now()): Client {
  const c = getClient(client.slug) || client;
  const t = c.trial;
  if (!t) return c;
  if (t.then === 'paid') return convertTrial(c, by, undefined, now);
  if (now >= t.ends) return c;
  t.ends = now;
  saveClient(c);
  note(c, 0, 'free trial ended early: the account is locked until it is moved to a plan', by);
  logActivity(c.slug, { kind: 'credits', title: 'Free trial ended early', detail: 'The client sees the trial-ended page and the finders do not run until the account is moved to a plan or the trial is extended.', by, ok: true });
  return c;
}

/**
 * Called whenever a client record is read: a trial that has run out and was
 * set to carry on by itself becomes the monthly plan here. Returns true when
 * that happened. A trial set to lock stays on the record until the agency acts.
 */
export function trialRollover(c: Client, save = true, now = Date.now()): boolean {
  const t = c.trial;
  if (!t || now < t.ends || t.then !== 'paid') return false;
  c.trial_done = { started: t.started, ends: t.ends, credits: t.credits, used: t.used, closed: now, how: 'paid' };
  delete c.trial;
  c.credits.used = 0;
  c.credits.extra = 0;
  if (save) {
    saveClient(c);
    note(c, 0, `free trial ended: the monthly allowance of ${c.credits.monthly.toLocaleString('en-US')} credits has started`, 'system');
    logActivity(c.slug, { kind: 'credits', title: 'Free trial ended: the monthly allowance has started', detail: `${c.credits.monthly.toLocaleString('en-US')} credits a month; ${t.used.toLocaleString('en-US')} of ${t.credits.toLocaleString('en-US')} trial credits were used.`, by: 'system', ok: true });
  }
  return true;
}
