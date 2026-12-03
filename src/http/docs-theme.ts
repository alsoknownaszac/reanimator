/**
 * Site header and footer for the Swagger UI page at /docs (served as theme files).
 * Static markup only; no user or workbook data.
 */
const REPO = 'https://github.com/alsoknownaszac/reanimator';
const BOLT =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.5L13.5 2Z" fill="#0E7A47"/></svg>';
const NAV = [
  ['Home', '/'],
  ['App', '/app'],
  ['Guide', '/guide'],
  ['Docs', '/docs'],
  ['GitHub', REPO],
]
  .map(([l, h]) => `<a href="${h}"${l === 'Docs' ? ' aria-current="page"' : ''}>${l}</a>`)
  .join('');

const HEADER = `<div class="sc-wrap sc-row"><a class="sc-logo" href="/">${BOLT}<span>Reanimator</span></a><nav aria-label="Main">${NAV}</nav></div>`;
const FOOTER = `<div class="sc-wrap sc-row"><nav aria-label="Footer"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="${REPO}">GitHub</a><a href="${REPO}/blob/master/LICENSE">GPL-3.0</a></nav><p>Built with Kiro for Kiroween 2026</p></div>`;

export const siteChromeJs = `(function () {
  var header = document.createElement('header');
  header.className = 'site-header';
  header.innerHTML = ${JSON.stringify(HEADER)};
  var footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.innerHTML = ${JSON.stringify(FOOTER)};
  document.body.insertBefore(header, document.body.firstChild);
  document.body.appendChild(footer);
})();
`;

export const siteChromeCss = `
@font-face { font-family: 'Inter'; font-weight: 500; src: url('/fonts/inter-latin-500-normal.woff2') format('woff2'); }
@font-face { font-family: 'Space Grotesk'; font-weight: 600; src: url('/fonts/space-grotesk-latin-600-normal.woff2') format('woff2'); }
body { margin: 0; background: #fbfaf7; }
.swagger-ui .topbar { display: none; }
.swagger-ui .wrapper { max-width: 1200px; }
.site-header, .site-footer { font: 500 14px/1.5 'Inter', system-ui, sans-serif; color: #4a5650; }
.site-header { border-bottom: 1px solid #e6e3dc; background: #fbfaf7; }
.site-footer { border-top: 1px solid #e6e3dc; margin-top: 64px; padding: 24px 0 48px; }
.sc-wrap { max-width: 1200px; margin: 0 auto; padding: 0 24px; }
.sc-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; min-height: 64px; }
.site-header nav, .site-footer nav { display: flex; flex-wrap: wrap; gap: 8px 24px; }
.site-header a, .site-footer a { color: #4a5650; text-decoration: none; }
.site-header a:hover, .site-footer a:hover, .site-header a[aria-current='page'] { color: #16201b; }
.sc-logo { display: inline-flex; align-items: center; gap: 10px; font: 600 18px/1 'Space Grotesk', system-ui, sans-serif; color: #16201b !important; }
.sc-logo svg { width: 22px; height: 22px; }
.site-footer p { margin: 0; }
`;
