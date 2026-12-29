import { esc, html, type Raw } from '../html.ts';

export interface PageOptions {
  title: string;
  description?: string;
  /** `https://spill.kviss.games` (eller localhost). */
  origin: string;
  path: string;
  body: Raw;
  /** Siden har interaktive deler (spørsmålet, nedtellingen, delingen). */
  enhance?: boolean;
  noindex?: boolean;
}

const DESCRIPTION = 'Sju spørsmål, like for alle, hver dag. Spill Dagens kviss i nettleseren – og se hvordan du ligger an.';

/** Hele HTML-dokumentet. Selve siden er ferdig rendret; skriptet gjør den levende. */
export function page(o: PageOptions): string {
  const desc = o.description ?? DESCRIPTION;
  return `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Kviss">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(o.origin + o.path)}">
<meta property="og:locale" content="nb_NO">
<meta name="theme-color" content="#06080F">
${o.noindex ? '<meta name="robots" content="noindex">\n' : ''}<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/img/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&family=Unbounded:wght@600;700;800;900&display=swap">
<link rel="stylesheet" href="/css/style.css">
</head>
<body>
${o.body.value}
${o.enhance ? '<script type="module" src="/js/client/main.js"></script>\n' : ''}</body>
</html>
`;
}

export const APP_STORE_URL = 'https://apps.apple.com/no/app/kviss/id6775188919';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=no.agitera.kviss';

export function storeButtons(): Raw {
  return html`<div class="stores">
    <a class="store" href="${APP_STORE_URL}"><span class="store-icon"></span><span><small>Last ned fra</small>App Store</span></a>
    <a class="store" href="${PLAY_STORE_URL}"><span class="store-icon">▶</span><span><small>Last ned fra</small>Google Play</span></a>
  </div>`;
}

/** Logoen øverst: «KVISS» med gul prikk. */
export function brand(): Raw {
  return html`<a class="brand" href="/"><span class="dot"></span>KVISS</a>`;
}
