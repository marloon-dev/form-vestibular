// Gera o símbolo do Form Vestibular (labirinto: três canais semicirculares, vestíbulo e cóclea)
// e os ícones do app. Saídas: src/ui/brand-glyph.js e public/assets/icon*.svg.
// Rode: node tools/brand.mjs && sh tools/icons.sh
import { writeFile } from 'node:fs/promises';

const r = (n) => +n.toFixed(1);

// Cóclea: espiral de Arquimedes (2,4 voltas) ao redor de (150, 352).
function spiral(cx, cy, r0, r1, turns, start = Math.PI * 0.15) {
  const pts = [];
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const a = start + k * turns * 2 * Math.PI;
    const rad = r1 - (r1 - r0) * k;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return `M${pts.map(([x, y]) => `${r(x)} ${r(y)}`).join(' L')}`;
}

const ellipse = (cx, cy, rx, ry, rot = 0) => {
  const a = (rot * Math.PI) / 180;
  const p = (t) => [cx + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a), cy + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a)];
  const [x0, y0] = p(0); const [x1, y1] = p(Math.PI);
  return `M${r(x0)} ${r(y0)} A${rx} ${ry} ${rot} 1 1 ${r(x1)} ${r(y1)} A${rx} ${ry} ${rot} 1 1 ${r(x0)} ${r(y0)}Z`;
};

// Canais: anterior (vertical, em cima), posterior (vertical, à direita), lateral (horizontal).
const ANTERIOR = ellipse(262, 178, 92, 104, -8);
const POSTERIOR = ellipse(352, 262, 74, 108, 24);
const LATERAL = ellipse(318, 292, 112, 50, -6);
const COCHLEA = spiral(150, 356, 10, 86, 2.35);
const VESTIBULE = 'M196 264 C222 238 270 246 286 276 C300 304 284 338 252 346 C222 354 196 336 188 312 C182 294 184 276 196 264Z';

const W = 30; // largura do tubo
function glyph({ line, tube, inner }) {
  const tubeDraw = (d) => `<path d="${d}" fill="none" stroke="${line}" stroke-width="${W + 14}"/><path d="${d}" fill="none" stroke="${tube}" stroke-width="${W}"/>`;
  return `<g stroke-linejoin="round" stroke-linecap="round" transform="translate(-16 6)">`
    + tubeDraw(LATERAL) + tubeDraw(POSTERIOR) + tubeDraw(ANTERIOR) + tubeDraw(COCHLEA)
    + `<path d="${VESTIBULE}" fill="${tube}" stroke="${line}" stroke-width="7"/>`
    + `</g>`;
}

const WINE = '#9e2f4f', WINE_DARK = '#5e1a31';
const LIGHT = { line: WINE, tube: '#f6c9d6', inner: '#ffffff' };
const ON_WINE = { line: WINE_DARK, tube: '#ffe3ea', inner: '#ffffff' };

await writeFile(new URL('../src/ui/brand-glyph.js', import.meta.url), `// Gerado por tools/brand.mjs — não editar à mão.
/** Símbolo do Form Vestibular (viewBox 0 0 512 512) para fundo vinho. */
export const BRAND_GLYPH = '${glyph(ON_WINE)}';
`);

const icon = (scale, rounded) => {
  const size = 1024 * scale;
  const off = (1024 - size) / 2;
  const rx = rounded ? 'rx="228"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f6e2e8"/></linearGradient>
    <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#5e1a31" flood-opacity=".18"/></filter>
  </defs>
  <rect width="1024" height="1024" ${rx} fill="url(#bg)"/>
  <g filter="url(#soft)"><svg x="${off}" y="${off - size * 0.02}" width="${size}" height="${size}" viewBox="0 0 512 512">${glyph(LIGHT)}</svg></g>
</svg>
`;
};
await writeFile(new URL('../public/assets/icon.svg', import.meta.url), icon(0.84, true));
await writeFile(new URL('../public/assets/icon-square.svg', import.meta.url), icon(0.84, false));
await writeFile(new URL('../public/assets/icon-maskable.svg', import.meta.url), icon(0.66, false));
console.log('ok');
