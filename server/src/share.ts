import { config } from './config.js';

/**
 * What a chat app shows when a ProspectIQ link is pasted into it (Slack,
 * WhatsApp, LinkedIn, iMessage, Teams): a title, one line, and the share
 * image. Those readers want absolute addresses, so the tags are written at
 * request time from PUBLIC_URL, for the app shell and for every docs page.
 * The pages stay out of search engines (noindex); a preview does not need them indexed.
 */

export const SHARE_NAME = 'ProspectIQ by Launchpad';
export const SHARE_DESCRIPTION = 'Describe the buyers and companies you want in plain words. ProspectIQ finds them and adds them to Launchpad.';
/**
 * client/public/og-image.png, 1200 x 630 (source: brand/share-image.html). Chat apps crop it to about its middle
 * square, so everything that matters sits in the centre. `v` is part of the address: raise it when the picture
 * changes, or the apps keep showing the copy they already fetched.
 */
export const SHARE_IMAGE = { file: 'og-image.png', v: 3, width: 1200, height: 630, alt: 'ProspectIQ by Launchpad: find the buyers and companies you want, in plain words' };

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The description and link-preview tags for one page. `path` is the page's address under the app, such as /docs/client-guide. */
export function shareTags(o: { title?: string; description?: string; path?: string } = {}, publicUrl = config.publicUrl): string {
  const title = esc(o.title || SHARE_NAME);
  const description = esc(o.description || SHARE_DESCRIPTION);
  const url = esc(`${publicUrl}${o.path || '/'}`);
  const image = esc(`${publicUrl}/${SHARE_IMAGE.file}?v=${SHARE_IMAGE.v}`);
  return [
    `<meta name="description" content="${description}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${esc(SHARE_NAME)}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:image:type" content="image/png">',
    `<meta property="og:image:width" content="${SHARE_IMAGE.width}">`,
    `<meta property="og:image:height" content="${SHARE_IMAGE.height}">`,
    `<meta property="og:image:alt" content="${esc(SHARE_IMAGE.alt)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${image}">`,
  ].join('\n');
}

/** The built app shell with the tags in place of its marker (or before </head> when the marker is gone). */
export function withShareTags(html: string, publicUrl = config.publicUrl): string {
  const tags = shareTags({}, publicUrl);
  if (html.includes('<!--piq:share-->')) return html.replace('<!--piq:share-->', tags);
  return html.replace(/<\/head>/i, `${tags}\n</head>`);
}
