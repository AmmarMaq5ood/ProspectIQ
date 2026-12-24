import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/**
 * The "hang tight" overlay: every search, lookup and push runs through
 * `useBusy().run(message, work)` so the page is blocked until it settles.
 * The message reads "Title… detail"; the title shows big, the detail under it.
 */

const STEPS: Record<string, string[]> = {
  search: ['Reading your request…', 'Searching the research database…', 'Checking what is on file for each lead…', 'Writing the fit notes…', 'Almost there…'],
  push: ['Looking each person up…', 'Creating the company records…', 'Adding the contacts and notes…', 'Opening the outreach deals…'],
  finder: ['Searching…', 'Skipping leads already in Launchpad…', 'Looking the new ones up…', 'Writing them into Launchpad…'],
  draft: ['Reading the website…', 'Working out what they sell and to whom…', 'Drafting the angles and the templates…'],
  other: ['One moment…'],
};

interface BusyApi { run<T>(message: string, work: () => Promise<T>): Promise<T>; active: boolean }

const Ctx = createContext<BusyApi>({ run: (_m, w) => w(), active: false });

export const useBusy = () => useContext(Ctx);

export function BusyProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const run = useCallback(async <T,>(message: string, work: () => Promise<T>): Promise<T> => {
    setMsg(message);
    // Only a search can be given up on: it reads and writes nothing. A push or a save has to be waited for,
    // because stopping the wait would not stop the write and the page would no longer know what happened.
    const gaveUp = new Promise<never>((_, reject) => { stop.current = kindOf(message) === 'search' ? () => reject(new Error('The search was stopped before it finished. Nothing was changed. Try it again.')) : null; });
    try {
      return await Promise.race([work(), gaveUp]);
    } finally {
      stop.current = null;
      setMsg(null);
    }
  }, []);
  return (
    <Ctx.Provider value={{ run, active: msg !== null }}>
      {children}
      {msg !== null && <Overlay msg={msg} onStop={() => stop.current?.()} canStop={kindOf(msg) === 'search'} />}
    </Ctx.Provider>
  );
}

const kindOf = (msg: string) => (/push/i.test(msg) ? 'push' : /finder/i.test(msg) ? 'finder' : /draft/i.test(msg) ? 'draft' : /search|look|load/i.test(msg) ? 'search' : 'other');

/** Seconds before the card admits the wait is long, and before a search offers to stop. */
const LONG = 15;

function Overlay({ msg, onStop, canStop }: { msg: string; onStop: () => void; canStop: boolean }) {
  const steps = STEPS[kindOf(msg)];
  const [i, setI] = useState(0);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.body.setAttribute('aria-busy', 'true');
    const t = setInterval(() => setI((x) => x + 1), 2400);
    const l = setTimeout(() => setLong(true), LONG * 1000);
    // The page behind must not be reachable while the card is up: without this, Tab walked straight
    // past the card into the links and buttons underneath, and Enter worked on them.
    const el = box.current;
    const behind = el?.parentElement ? [...el.parentElement.children].filter((x) => x !== el && !x.hasAttribute('inert')) : [];
    const before = document.activeElement as HTMLElement | null;
    behind.forEach((x) => x.setAttribute('inert', ''));
    el?.querySelector<HTMLElement>('.busy-card')?.focus();
    return () => {
      clearInterval(t); clearTimeout(l);
      document.body.removeAttribute('aria-busy');
      behind.forEach((x) => x.removeAttribute('inert'));
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  const [title, detail] = msg.split('…');
  return (
    <div className="busy-overlay" role="status" aria-live="polite" ref={box}>
      <div className="busy-card" tabIndex={-1}>
        <div className="busy-orb"><Icon name="spark" /></div>
        <h3>{(title || 'Working') + '…'}</h3>
        <p>{(detail || '').trim()}</p>
        <div className="busy-step">{steps[Math.min(i, steps.length - 1)]}</div>
        {long && <p className="busy-long">Still working. This is taking longer than usual{canStop ? '.' : '; please keep this page open until it finishes.'}</p>}
        {long && canStop && <button className="btn secondary sm" type="button" onClick={onStop}>Stop waiting</button>}
      </div>
    </div>
  );
}
