import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errText, fmtWhen } from '../api';
import { useApp } from '../App';
import type { AutoPush, FinderView, PeoplePushed } from '../types';
import { useBusy } from './Busy';
import { Icon } from './Icon';
import { EmptyState, Notice } from './ui';

interface RunResult { ok: boolean; text: string; pushed: { name: string; company: string; id: string; fit: string }[]; credits: number; links: string[] }

/** The saved finders: what runs on its own, with Run now / Pause / Remove. */
export function FindersList({ refreshKey = 0, onChange }: { refreshKey?: number; onChange?: (n: number) => void }) {
  const { me } = useApp();
  const busy = useBusy();
  const tz = me.client?.timezone || 'UTC';
  const [finders, setFinders] = useState<FinderView[] | null>(null);
  const [ap, setAp] = useState<AutoPush | null>(null);
  const [active, setActive] = useState(0);
  const [err, setErr] = useState('');
  const [run, setRun] = useState<RunResult | null>(null);

  const load = () => api<{ finders: FinderView[]; auto_push?: AutoPush; active_finders?: number }>('/finders').then((r) => { setFinders(r.finders); setAp(r.auto_push || null); setActive(r.active_finders ?? r.finders.filter((f) => f.enabled).length); onChange?.(r.finders.length); }).catch((e) => setErr(errText(e)));
  useEffect(() => { load(); }, [refreshKey]);

  /** The question open under a finder: "run it now?" or "remove it?". Asked in the page, naming the finder, because a browser dialog can be suppressed inside the Launchpad frame and never said which finder it meant. */
  const [ask, setAsk] = useState<{ id: string; what: 'run' | 'remove' } | null>(null);
  const [errAt, setErrAt] = useState('');
  const act = async (what: string, id: string, fn: () => Promise<unknown>) => {
    setErr(''); setErrAt('');
    try { await fn(); await load(); } catch (e) { setErr(`${what} did not go through: ${errText(e)}`); setErrAt(id); }
  };

  if (finders === null) return <p className="empty">Loading…</p>;
  return (
    <>
      {err && !(finders || []).some((f) => f.id === errAt) && <Notice kind="err"><p>{err}</p></Notice>}
      {run && (
        <Notice kind={run.ok ? 'ok' : 'err'}>
          <p><strong>{run.text}</strong></p>
          {run.pushed.length > 0 && (
            <ul className="items">
              {run.pushed.map((p, i) => (
                <li key={i}>
                  <div className="t">{run.links[i] ? <a className="lp" href={run.links[i]} target="_blank" rel="noopener">{p.name} <Icon name="external" /></a> : p.name}</div>
                  <div className="m">{p.company}{p.fit ? ` · ${p.fit}` : ''}</div>
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}
      {ap && finders.length > 0 && <AutoPushMeter ap={ap} active={active} support={me.client?.support_email || ''} />}
      {finders.length === 0 ? (
        <EmptyState icon="calendar" title="No finders yet" text={<>Run a search on the Scout tab, then open <b>Make this a daily finder</b> under the results.</>}>
          <Link className="btn secondary sm" to="/"><Icon name="spark" />Go to Scout</Link>
        </EmptyState>
      ) : (
        <div className="finders">
          {finders.map((f) => (
            <div className="finder" key={f.id}>
              <div>
                <div className="nm">{f.name} <span className={`state${f.enabled ? ' on' : ''}`}>{f.enabled ? 'Active' : 'Paused'}</span></div>
                <div className="meta">
                  <span><Icon name={f.intent.kind === 'people' ? 'people' : 'building'} />{f.intent.kind === 'people' ? 'People' : 'Companies'}</span>
                  <span><Icon name="clock" />{f.when}</span>
                  <span><Icon name="refresh" />{f.last_run ? `Last run ${fmtWhen(f.last_run, tz)}` : 'Never run'}</span>
                  <span><Icon name="calendar" />Next {fmtWhen(f.next, tz, true)}</span>
                  {f.icp_only && me.client?.features.targeting !== false && <span><Icon name="filter" />ICP matches only</span>}
                </div>
                {f.last_result && <div className="res"><Icon name="spark" />{f.last_result}</div>}
                <div className="links">
                  {f.q && <Link to={`/?q=${encodeURIComponent(f.q)}`}>Open this search</Link>}
                  {me.client?.show_activity !== false && <Link to={`/activity?kind=finder&ref=${encodeURIComponent(f.id)}`}>See its runs</Link>}
                </div>
              </div>
              <div className="rowtools" style={{ margin: 0 }}>
                <button className="btn sm" type="button" disabled={busy.active} aria-expanded={ask?.id === f.id && ask.what === 'run'} onClick={() => setAsk({ id: f.id, what: 'run' })}><Icon name="refresh" />Run now</button>
                {me.client?.features.targeting !== false && <button className="btn secondary sm" type="button" title="Push only leads that meet every condition on the Targeting tab" onClick={() => act('ICP only', f.id, () => api(`/finders/${f.id}/icp`, { body: {} }))}><Icon name="filter" />{f.icp_only ? 'ICP only: on' : 'ICP only: off'}</button>}
                <button className="btn secondary sm" type="button" onClick={() => act(f.enabled ? 'Pause' : 'Resume', f.id, () => api(`/finders/${f.id}/toggle`, { body: {} }))}>{f.enabled ? 'Pause' : 'Resume'}</button>
                <button className="btn ghost sm danger" type="button" aria-expanded={ask?.id === f.id && ask.what === 'remove'} onClick={() => setAsk({ id: f.id, what: 'remove' })}><Icon name="trash" />Remove</button>
              </div>
              {ask?.id === f.id && ask.what === 'run' && (
                <div className="confirm" role="group" aria-label={`Run ${f.name} now`}>
                  <span className="q">Run <b>{f.name}</b> now? {f.intent.kind === 'people'
                    ? <>It adds up to {f.per_run} new {f.per_run === 1 ? 'lead' : 'leads'} to Launchpad and uses up to {f.per_run} lookup {f.per_run === 1 ? 'credit' : 'credits'}.</>
                    : <>It adds up to {f.per_run} new {f.per_run === 1 ? 'company' : 'companies'} to Launchpad. No lookup credits are used.</>}</span>
                  <button className="btn sm" type="button" autoFocus disabled={busy.active} onClick={() => { setAsk(null); act('Run', f.id, () => busy.run('Running the finder… searching, looking leads up and writing them into Launchpad', async () => { const r = await api<RunResult & { seen?: unknown }>(`/finders/${f.id}/run`, { body: {} }); setRun(r); })); }}><Icon name="refresh" />Yes, run it</button>
                  <button className="btn secondary sm" type="button" onClick={() => setAsk(null)}>Cancel</button>
                </div>
              )}
              {ask?.id === f.id && ask.what === 'remove' && (
                <div className="confirm danger" role="group" aria-label={`Remove ${f.name}`}>
                  <span className="q">Remove <b>{f.name}</b>? It stops running for good. Leads it already added stay in Launchpad.</span>
                  <button className="btn sm danger" type="button" autoFocus onClick={() => { setAsk(null); act('Remove', f.id, () => api(`/finders/${f.id}`, { method: 'DELETE' })); }}><Icon name="trash" />Remove finder</button>
                  <button className="btn secondary sm" type="button" onClick={() => setAsk(null)}>Keep it</button>
                </div>
              )}
              {err && errAt === f.id && <p className="row-err" role="alert">{err}</p>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Today's automatic pushes against the daily cap, shared by every finder. */
function AutoPushMeter({ ap, active, support }: { ap: AutoPush; active: number; support: string }) {
  const pct = ap.daily > 0 ? Math.min(100, Math.round((ap.used / ap.daily) * 100)) : 100;
  const out = ap.left <= 0;
  const full = active >= ap.max_finders;
  return (
    <div className={`autopush${out ? ' out' : ''}`} role="status">
      <div className="autopush-l">
        <Icon name="push" />
        <span><b>{ap.used}</b> of <b>{ap.daily}</b> automatic pushes used today</span>
        <span className="hint">{out ? 'limit reached' : `${ap.left} left`} · resets at midnight, {ap.timezone.replace(/_/g, ' ').split('/').pop()}</span>
      </div>
      <div className="autopush-bar"><span style={{ width: `${pct}%` }} /></div>
      {out && <p className="autopush-note">Today's limit is reached, so the finders pause until tomorrow.{support ? ` To raise the limit, email ${support}.` : ''}</p>}
      <div className="autopush-l"><Icon name="calendar" /><span><b>{active}</b> of <b>{ap.max_finders}</b> finders running at a time</span><span className="hint">{full ? 'at the limit · pause or remove one to add another' : `${ap.max_finders - active} more can run`}</span></div>
    </div>
  );
}

export type { PeoplePushed };
