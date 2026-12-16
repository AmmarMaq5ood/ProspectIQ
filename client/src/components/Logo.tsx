import { useId } from 'react';

/**
 * The ProspectIQ logo. The mark is a person inside a magnifier lens: one disc
 * with the lens, the person and the handle cut out of it by a mask, so it
 * sits on any background. It takes its colour from `color` (the theme's
 * violet by default; white on a violet tile). The source files are in
 * brand/logo at the repo root.
 */
export function Mark({ className = '', title }: { className?: string; title?: string }) {
  const id = `pq${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className={`piq-mark ${className}`.trim()} viewBox="0 0 100 100" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="#fff" />
          <circle cx="46" cy="46" r="31" fill="#000" />
          <circle cx="45.5" cy="37.3" r="9.4" fill="#fff" />
          <path d="M25.79 63.22 A22 22 0 0 1 65.21 63.22 A26.5 26.5 0 0 1 25.79 63.22 Z" fill="#fff" />
          <path d="M75 41.6 L110 39.4 L110 52.6 L75 50.4 Z" transform="rotate(45 46 46)" fill="#000" />
        </mask>
      </defs>
      <circle cx="50" cy="50" r="47" fill="currentColor" mask={`url(#${id})`} />
    </svg>
  );
}

/**
 * The mark with the wordmark beside it. `sub` adds "BY LAUNCHPAD" under the
 * name: only for large uses (sign-in, the trial-ended page), where it stays
 * readable. The size follows the font size of the element (`lg` = 40px).
 */
export function Logo({ sub = false, className = '' }: { sub?: boolean; className?: string }) {
  return (
    <span className={`piq-logo${sub ? ' with-sub' : ''} ${className}`.trim()}>
      <Mark />
      <span className="piq-word">
        <span className="piq-name">ProspectIQ</span>
        {sub && <span className="piq-by">by Launchpad</span>}
      </span>
    </span>
  );
}
