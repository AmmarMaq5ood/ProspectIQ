import { useEffect, useState } from 'react';
import { api, errText, fmtWhen, nf } from '../api';
import { Icon } from '../components/Icon';
import { Notice } from '../components/ui';
import { Num } from '../components/Motion';
import type { Client, TrialPayload, TrialSettings, TrialView } from '../types';

type Then = 'lock' | 'paid';

/** The two things that can happen when a trial runs out, in words. */
export function thenLabel(then: Then, monthly: number): string {
  return then === 'paid' ? `Carry on by itself with the monthly allowance (${nf(monthly)} credits)` : 'Lock the account until it is moved to a plan';
}

/** A short state for lists and headers: "Trial · 5 days left", "Trial ended". */
export function TrialPill({ t }: { t?: TrialView | null }) {
  if (!t) return null;
  if (t.state === 'ended') return <span className="pill bad">trial ended</span>;
  return <span className={`pill ${t.days_left <= 2 ? 'hot' : 'blue'}`}>trial · {t.days_left} day{t.days_left === 1 ? '' : 's'} left</span>;
}

function ThenSelect({ id, value, monthly, onChange }: { id: string; value: Then; monthly: number; onChange: (v: Then) => void }) {
  return (
    <select id={id} className="in" value={value} onChange={(e) => onChange(e.target.value === 'paid' ? 'paid' : 'lock')}>
      <option value="lock">{thenLabel('lock', monthly)}</option>
      <option value="paid">{thenLabel('paid', monthly)}</option>
    </select>
  );
}

/**
 * Admin → client → Free trial. Not on a trial: start one (days, credits,
 * finders, what happens at the end; the fields start from the defaults in
 * Settings). On a trial: see where it stands, change any of it, end it today
 * or move the account to a plan.
 */
export default function TrialTab({ c, slug, onChanged }: { c: Client; slug: string; onChanged: () => void }) {
  const [d, setD] = useState<TrialPayload | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [start, setStart] = useState<TrialSettings>({ days: 7, credits: 50, max_finders: 1, then: 'lock', new_clients: false });
  const [edit, setEdit] = useState({ ends_on: '', credits: 0, max_finders: 0, then: 'lock' as Then });
  const [monthly, setMonthly] = useState(c.credits.monthly);
  const tz = c.launchpad.timezone;

  const take = (r: TrialPayload) => {
    setD(r);
    setMonthly(r.monthly);
    if (r.trial) setEdit({ ends_on: r.trial.ends_on, credits: r.trial.credits, max_finders: r.trial.max_finders, then: r.trial.then });
    else setStart({ ...r.defaults });
  };
  useEffect(() => { api<TrialPayload>(`/admin/clients/${encodeURIComponent(slug)}/trial`).then(take).catch((e) => setErr(errText(e))); }, [slug]);

  const post = async (body: Record<string, unknown>, done: string) => {
    setErr(''); setOk('');
    try {
      take(await api<TrialPayload>(`/admin/clients/${encodeURIComponent(slug)}/trial`, { body }));
      setOk(done);
      onChanged();
    } catch (e) { setErr(errText(e)); }
  };

  if (!d) return err ? <Notice kind="err"><p>{err}</p></Notice> : <p className="empty">Loading…</p>;
  const t = d.trial;
  const num = (v: string, min = 0) => Math.max(min, Math.round(Number(v) || 0));

  return (
    <>
      {ok && <Notice kind="ok"><p>{ok}</p></Notice>}
      {err && <Notice kind="err"><p>{err}</p></Notice>}

      {!t && (
        <section className="card" style={{ marginBottom: 12 }}>
          <h2>Free trial</h2>
          <p className="sub">{c.name} is not on a free trial: the monthly allowance of {nf(d.monthly)} credits is in use. A trial gives the account its own credits for a set number of days. While it runs, the monthly allowance waits; when it ends, the account is either locked until you move it to a plan or carries on by itself, as you choose here.</p>
          {d.done && <p className="hint" style={{ margin: '0 0 14px' }}>Last trial: {fmtWhen(d.done.started, tz)} to {fmtWhen(d.done.ends, tz)}, {nf(d.done.used)} of {nf(d.done.credits)} trial credits used.</p>}
          <div className="form-grid">
            <div><label className="f" htmlFor="ts-days">Length in days</label><input type="number" id="ts-days" min={1} max={365} step={1} value={start.days} onChange={(e) => setStart({ ...start, days: num(e.target.value, 1) })} /></div>
            <div><label className="f" htmlFor="ts-credits">Trial credits (for the whole trial)</label><input type="number" id="ts-credits" min={0} step={10} value={start.credits} onChange={(e) => setStart({ ...start, credits: num(e.target.value) })} /></div>
            <div><label className="f" htmlFor="ts-finders">Daily finders running at a time</label><input type="number" id="ts-finders" min={0} step={1} value={start.max_finders} onChange={(e) => setStart({ ...start, max_finders: num(e.target.value) })} /></div>
            <div><label className="f" htmlFor="ts-then">When the trial ends</label><ThenSelect id="ts-then" value={start.then} monthly={d.monthly} onChange={(v) => setStart({ ...start, then: v })} /></div>
          </div>
          <div className="savebar">
            <span className="hint">The fields start from the defaults on Settings. One credit is one lead added to Launchpad with a work email; searching is free during a trial too.</span>
            <button className="btn" type="button" onClick={() => post({ action: 'start', days: start.days, credits: start.credits, max_finders: start.max_finders, then: start.then }, `Free trial started: ${start.days} day${start.days === 1 ? '' : 's'}, ${nf(start.credits)} credits.`)}><Icon name="clock" />Start free trial</button>
          </div>
        </section>
      )}

      {t && (
        <>
          <section className="card" style={{ marginBottom: 12 }}>
            <h2>Free trial <TrialPill t={t} /></h2>
            <p className="sub">{t.state === 'active'
              ? `${c.name} is on a free trial until ${t.ends_label}. Pushes and finders spend the trial's credits; the monthly allowance of ${nf(d.monthly)} waits until the trial is over.`
              : `The free trial ended on ${t.ends_label}. The client sees the trial-ended page with the support email, and the finders do not run. Move the account to a plan, or give the trial more days, below.`}</p>
            <div className="credits-card">
              <dl className="kv">
                <dt>Started</dt><dd>{fmtWhen(t.started, tz)}</dd>
                <dt>{t.state === 'active' ? 'Ends' : 'Ended'}</dt><dd><b>{t.ends_label}</b>{t.state === 'active' && <span className="status">{t.days_left} day{t.days_left === 1 ? '' : 's'} left of {t.days_total}</span>}</dd>
                <dt>Trial credits</dt><dd><b><Num value={t.credits} /></b></dd>
                <dt>Used</dt><dd><Num value={t.used} /></dd>
                <dt>Left</dt><dd><Num value={t.left} /></dd>
                <dt>Finders at a time</dt><dd>{t.max_finders}</dd>
                <dt>When it ends</dt><dd>{thenLabel(t.then, d.monthly)}</dd>
              </dl>
            </div>
          </section>

          <section className="card" style={{ marginBottom: 12 }}>
            <h2>Change this trial</h2>
            <p className="sub">Each change takes effect at once and is written to the credit history and the activity log.</p>
            <div className="form-grid">
              <div>
                <label className="f" htmlFor="te-ends">Last day (the trial runs to the end of this day, {tz})</label>
                <input type="date" id="te-ends" value={edit.ends_on} onChange={(e) => setEdit({ ...edit, ends_on: e.target.value })} />
                <div className="sugg" style={{ marginTop: 8 }}>
                  {[3, 7, 14].map((n) => <button type="button" key={n} onClick={() => post({ action: 'update', extend_days: n }, `${n} days added to the trial.`)}>+ {n} days</button>)}
                </div>
              </div>
              <div><label className="f" htmlFor="te-credits">Trial credits (for the whole trial; {nf(t.used)} used so far)</label><input type="number" id="te-credits" min={0} step={10} value={edit.credits} onChange={(e) => setEdit({ ...edit, credits: num(e.target.value) })} /></div>
              <div><label className="f" htmlFor="te-finders">Daily finders running at a time</label><input type="number" id="te-finders" min={0} step={1} value={edit.max_finders} onChange={(e) => setEdit({ ...edit, max_finders: num(e.target.value) })} /></div>
              <div><label className="f" htmlFor="te-then">When the trial ends</label><ThenSelect id="te-then" value={edit.then} monthly={d.monthly} onChange={(v) => setEdit({ ...edit, then: v })} /></div>
            </div>
            <div className="savebar">
              <span className="hint">{t.state === 'ended' ? 'A later last day opens the account again straight away.' : 'A trial set to carry on by itself becomes the monthly plan the moment it ends.'}</span>
              <button className="btn" type="button" onClick={() => post({ action: 'update', ends_on: edit.ends_on !== t.ends_on ? edit.ends_on : undefined, credits: edit.credits, max_finders: edit.max_finders, then: edit.then }, 'Trial updated.')}><Icon name="check" />Save changes</button>
            </div>
          </section>

          <section className="card">
            <h2>Finish the trial</h2>
            <p className="sub">Moving to a plan closes the trial now and starts the monthly allowance, with the counter at zero. Ending the trial stops it today and then does what "When the trial ends" says.</p>
            <div className="form-grid">
              <div>
                <label className="f" htmlFor="tc-monthly">Monthly allowance on the plan (credits)</label>
                <div className="search-row">
                  <input type="number" id="tc-monthly" min={0} step={50} value={monthly} onChange={(e) => setMonthly(num(e.target.value))} />
                  <button className="btn" type="button" onClick={() => { if (confirm(`Move ${c.name} to a plan with ${nf(monthly)} credits a month? The free trial closes now.`)) post({ action: 'convert', monthly }, `${c.name} is on a plan: ${nf(monthly)} credits a month.`); }}><Icon name="check" />Move to a plan</button>
                </div>
              </div>
              {t.state === 'active' && (
                <div>
                  <span className="f">Stop the trial early</span>
                  <button className="btn secondary" type="button" onClick={() => { if (confirm(t.then === 'paid' ? `End the trial today? ${c.name} carries on with the monthly allowance of ${nf(d.monthly)} credits.` : `End the trial today? ${c.name} will see the trial-ended page and the finders stop until you move the account to a plan.`)) post({ action: 'end' }, 'The trial has been ended.'); }}><Icon name="x" />End the trial today</button>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
