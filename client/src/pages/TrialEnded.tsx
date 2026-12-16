import { nf } from '../api';
import { Logo } from '../components/Logo';
import type { PublicClient } from '../types';

/** What a client sees once their free trial is over and the account waits to be moved to a plan. */
export default function TrialEnded({ c }: { c: PublicClient }) {
  const t = c.trial!;
  return (
    <div className="notsetup page trial-ended">
      <Logo sub className="lg" />
      <h2>Your free trial has ended</h2>
      <p className="sub">The free trial for {c.name} ran until {t.ends_label}. {t.used > 0 ? `You used ${nf(t.used)} of its ${nf(t.credits)} credits, and the leads you added are still in Launchpad. ` : ''}Your finders and targeting are kept for when you carry on.</p>
      {c.support_email ? (
        <>
          <p><a className="btn" href={`mailto:${c.support_email}?subject=${encodeURIComponent(`ProspectIQ plan for ${c.name}`)}`}>Choose a plan</a></p>
          <p className="hint">Or email {c.support_email} and say which account this is.</p>
        </>
      ) : <p className="hint">To carry on, ask your Launchpad team to move this account to a plan.</p>}
    </div>
  );
}
