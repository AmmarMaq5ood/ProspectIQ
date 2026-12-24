/**
 * The ProspectIQ logo: the mark (a person in a magnifier, with the orbit
 * stroke and the spark) and the lettering. The files are cut from the
 * designer's picture (brand/logo/prospectiq-logo-source.png) and live in
 * client/public/logo: mark, word and full, each also as "-dark" for dark
 * backgrounds (white shapes, the lilac stroke kept).
 *
 * Both colourings are in the page and the stylesheet shows the right one: the
 * light files everywhere, the dark files inside the admin's dark theme. The
 * dark ones are marked lazy, so a browser fetches them only when they are
 * shown: the client app never downloads them.
 *
 * The files are three times the size they are shown at (mark 36px, lettering
 * 24px, whole logo 76px high); the full-size cuts stay in brand/logo.
 */
const at = (file: string) => `${import.meta.env.BASE_URL}logo/${file}`;

/**
 * Without `sub`: the mark and "ProspectIQ", for headers and the side bar.
 * With `sub`: the whole logo with "by Launchpad" under the name, for large
 * uses (sign-in, the trial-ended page). The size follows the font size of
 * the element (`lg` = 40px).
 */
export function Logo({ sub = false, className = '' }: { sub?: boolean; className?: string }) {
  if (sub) {
    return (
      <span className={`piq-logo with-sub ${className}`.trim()}>
        <img className="piq-full on-light" src={at('full.png')} alt="ProspectIQ by Launchpad" width={770} height={228} />
        <img className="piq-full on-dark" src={at('full-dark.png')} alt="ProspectIQ by Launchpad" width={770} height={228} loading="lazy" />
      </span>
    );
  }
  return (
    <span className={`piq-logo ${className}`.trim()}>
      <img className="piq-mark on-light" src={at('mark.png')} alt="" width={104} height={108} />
      <img className="piq-mark on-dark" src={at('mark-dark.png')} alt="" width={104} height={108} loading="lazy" />
      <img className="piq-word on-light" src={at('word.png')} alt="ProspectIQ" width={380} height={72} />
      <img className="piq-word on-dark" src={at('word-dark.png')} alt="ProspectIQ" width={380} height={72} loading="lazy" />
    </span>
  );
}
