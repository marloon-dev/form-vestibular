// Gera o símbolo do Form Vestibular e os ícones do app.
// Desenho do autor (labirinto do ouvido interno: três canais semicirculares, vestíbulo,
// cóclea em espiral, nervo e setas de movimento), vetorizado nas cores do sistema.
// Saídas: src/ui/brand-glyph.js e public/assets/icon*.svg.
// Rode: node tools/brand.mjs && sh tools/icons.sh
import { writeFile } from 'node:fs/promises';

const r = (n) => +n.toFixed(1);

// Cóclea: espiral que nasce junto ao vestíbulo, passa por cima e se enrola para dentro.
function spiral(cx, cy, r0, r1, turns, start) {
  const pts = [];
  const steps = 140;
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

// Geometria (viewBox 512): canais à esquerda e em cima, cóclea à direita, nervo para baixo.
const LATERAL = ellipse(192, 236, 104, 40, -10);    // canal lateral (horizontal), atrás
const POSTERIOR = ellipse(138, 196, 74, 92, 28);    // canal posterior (à esquerda)
const ANTERIOR = ellipse(214, 146, 64, 98, -18);    // canal anterior (em cima)
const COCHLEA = spiral(354, 326, 16, 98, 1.85, Math.PI * 1.12);
const DUCT = 'M262 262 C280 252 300 248 318 250';   // vestíbulo → início da cóclea
const VESTIBULE = 'M226 220 C252 196 296 206 304 240 C312 274 290 302 258 306 C226 310 204 290 202 264 C200 246 208 232 226 220Z';
const NERVE = 'M244 300 C236 336 214 366 182 388 C168 398 160 408 170 412 C192 420 232 392 254 360 C268 340 276 318 276 300Z';

// Setas de movimento (rotação da cabeça).
const ARROWS = [
  { d: 'M306 58 C338 80 352 118 346 164', head: [346, 164, 98] },
  { d: 'M384 196 C414 184 442 184 470 194', head: [470, 194, 18] },
  { d: 'M56 404 C96 424 140 428 182 418', head: [182, 418, -14] },
];
const arrowHead = ([x, y, deg], s = 16) => {
  const a = (deg * Math.PI) / 180;
  const p = (da, len) => [x + len * Math.cos(a + da), y + len * Math.sin(a + da)];
  const [x1, y1] = p(Math.PI - 0.55, s); const [x2, y2] = p(Math.PI + 0.55, s);
  return `M${r(x1)} ${r(y1)} L${x} ${y} L${r(x2)} ${r(y2)}`;
};

const TUBE = 30; // espessura do tubo
// Tubo com volume: contorno, sombra, corpo e brilho.
function tube(d, c, W = TUBE) {
  return `<path d="${d}" fill="none" stroke="${c.line}" stroke-width="${W + 12}"/>`
    + `<path d="${d}" fill="none" stroke="${c.shade}" stroke-width="${W}"/>`
    + `<path d="${d}" fill="none" stroke="${c.body}" stroke-width="${W - 10}" transform="translate(-2 -3)"/>`
    + `<path d="${d}" fill="none" stroke="${c.shine}" stroke-width="5" stroke-opacity=".9" transform="translate(-6 -8)"/>`;
}

function glyph(c, { arrows = true } = {}) {
  const arrowSvg = arrows
    ? `<g fill="none" stroke="${c.arrow}" stroke-width="11">${ARROWS.map((a) => `<path d="${a.d}"/><path d="${arrowHead(a.head)}"/>`).join('')}</g>`
    : '';
  // Sem as setas, centraliza e amplia o labirinto (símbolo pequeno da barra do app).
  const fit = arrows ? '' : ' transform="translate(256 256) scale(1.02) translate(-262 -228)"';
  return `<g stroke-linejoin="round" stroke-linecap="round"${fit}>`
    + arrowSvg
    + `<path d="${NERVE}" fill="${c.nerve}" stroke="${c.line}" stroke-width="6"/>`
    + tube(LATERAL, c) + tube(POSTERIOR, c) + tube(ANTERIOR, c)
    + tube(DUCT, c) + tube(COCHLEA, c, 24)
    + `<path d="${VESTIBULE}" fill="${c.body}" stroke="${c.line}" stroke-width="6"/>`
    + `<path d="M232 232 C250 218 276 220 286 236" fill="none" stroke="${c.shine}" stroke-width="7" stroke-opacity=".9"/>`
    + `</g>`;
}

// Paletas: vinho do app.
const LIGHT = { line: '#5e1a31', shade: '#872643', body: '#b8456a', shine: '#f7c6d4', nerve: '#f5dbe2', arrow: '#e07a9c' };
const ON_WINE = { line: '#3b1a2a', shade: '#e8b4c2', body: '#fbeff2', shine: '#ffffff', nerve: '#f5b8cb', arrow: '#f0a8bf' };

await writeFile(new URL('../src/ui/brand-glyph.js', import.meta.url), `// Gerado por tools/brand.mjs — não editar à mão.
/** Símbolo do Form Vestibular (viewBox 0 0 512 512) para fundo vinho. */
export const BRAND_GLYPH = '${glyph(ON_WINE, { arrows: false })}';
`);

const icon = (scale, rounded) => {
  const size = 1024 * scale;
  const off = (1024 - size) / 2;
  const rx = rounded ? 'rx="228"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f6e2e8"/></linearGradient>
    <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#5e1a31" flood-opacity=".22"/></filter>
  </defs>
  <rect width="1024" height="1024" ${rx} fill="url(#bg)"/>
  <g filter="url(#soft)"><svg x="${off}" y="${off}" width="${size}" height="${size}" viewBox="0 0 512 512">${glyph(LIGHT)}</svg></g>
</svg>
`;
};
await writeFile(new URL('../public/assets/icon.svg', import.meta.url), icon(0.86, true));
await writeFile(new URL('../public/assets/icon-square.svg', import.meta.url), icon(0.86, false));
await writeFile(new URL('../public/assets/icon-maskable.svg', import.meta.url), icon(0.68, false));
console.log('ok');
