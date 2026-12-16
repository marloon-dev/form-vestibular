// Gera as capturas de tela do README e da página de lançamento (public/lancamento/img/) com o app em modo demonstração.
// Precisa do servidor de desenvolvimento rodando (npm run dev) e do Google Chrome instalado.
// Uso: node tools/screenshots.mjs [url-base] [--site]   (padrão http://localhost:5747)
//   --site  gera só as capturas da página de lançamento (site-*.webp)
//   --idiomas  gera só o seletor de idioma (desktop-12-idiomas.webp e mobile-12-idiomas.webp)
// Pacientes e dados são fictícios.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInitialState, fileNameFor } from '../src/core.js';

const args = process.argv.slice(2);
const onlySite = args.includes('--site');
const onlyLang = args.includes('--idiomas');
const base = args.find((a) => !a.startsWith('--')) || 'http://localhost:5748';
const OUT = path.resolve('public/lancamento/img');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- dados fictícios ----------
const PRO = 'Dra. Helena Duarte';
function patient(name, birthDate, age, sex, date, fill) {
  const s = createInitialState();
  Object.assign(s.identity, { name, birthDate, age: String(age), sex, date, professional: PRO });
  fill?.(s);
  s.meta.updatedAt = `${date}T14:30:00.000Z`;
  s.meta.fileName = fileNameFor(s);
  return s;
}
const full = patient('Mariana Albuquerque', '1961-04-12', 65, 'female', '2026-12-15', (s) => {
  Object.assign(s.identity, { profession: 'Professora aposentada', contactCountry: 'PT', contact: '912 345 678' });
  Object.assign(s.data, {
    complaint: ['vertigo', 'imbalance', 'nausea'],
    onset: 'sudden', frequency: 'daily', crisisDuration: ['seconds'],
    triggers: ['positionChange', 'turningInBed', 'lookingUp'],
    relief: 'Ficar parada com os olhos fechados',
    symptomNotes: 'Começou há 3 semanas ao deitar. Crises de menos de 1 minuto, várias vezes ao dia.',
    history: ['hypertension', 'migraine'],
    medications: 'Losartana 50 mg; betaistina 24 mg há 2 semanas.',
    intensity: '7', associated: ['nausea'], oscillopsia: 'no', fallSensation: 'yes',
    staticResult: 'altered', staticSide: 'right', staticTests: ['romberg', 'rombergSensitized'],
    staticNotes: 'Romberg sensibilizado com oscilação, sem queda.',
    gait: ['instability'], dynamicTests: ['tandemGait', 'headTurnGait'],
    dynamicNotes: 'Desvia para a direita na marcha com rotação de cabeça.',
    positionalTests: ['dixRight', 'dixLeft'], dixResult: 'Positivo à direita, com vertigem e nistagmo',
    rollTest: ['roll'], rollResult: 'Negativo',
    nystagmus: 'present', nystagmusType: ['torsional', 'vertical'], nystagmusDuration: '20 segundos, com latência de 3 s',
    vor: 'normal', vorTests: ['headImpulse', 'gazeFixation'],
    hypothesis: ['bppvPosterior'],
    neckPain: 'yes', rom: 'reduced', romSide: 'right', affectedMovements: ['rotationRight', 'extension'],
    cervicalTests: ['cfrt'], cervicalNotes: 'CFRT negativo.',
    functional: ['dailyDifficulty', 'fearOfFalling', 'avoidsMovement'],
    dhi: '52', berg: '47', tug: '12.4',
    functionalNotes: 'Evita deitar do lado direito e olhar para prateleiras altas.',
    diagnosis: 'VPPB de canal posterior à direita, com impacto funcional moderado (DHI 52).',
    treatment: ['repositioning', 'habituation', 'balanceTraining', 'homeGuidance'],
    goalShort: 'Eliminar as crises posicionais em 2 sessões (manobra de Epley).',
    goalMid: 'Marcha com rotação de cabeça sem desvio; DHI abaixo de 30.',
    goalLong: 'Voltar a caminhar sozinha no parque sem medo de cair.',
    generalNotes: 'Reavaliar em 7 dias.',
  });
});
const others = [
  patient('Rafael Monteiro', '1985-09-03', 41, 'male', '2026-12-12', (s) => { Object.assign(s.data, { complaint: ['dizziness'], onset: 'progressive' }); }),
  patient('Beatriz Nakamura', '1999-02-21', 27, 'female', '2026-12-09'),
  patient('Joaquim Ferraz', '1968-07-30', 58, 'male', '2026-12-02', (s) => { Object.assign(s.data, { complaint: ['vertigo'], history: ['diabetes'], staticResult: 'normal', nystagmus: 'absent', neckPain: 'no', dhi: '18', diagnosis: 'Hipofunção vestibular unilateral compensada.' }); }),
  patient('Lívia Castanheira', '2004-11-05', 22, 'female', '2026-11-26', (s) => { Object.assign(s.data, { complaint: ['imbalance'], history: ['anxiety'] }); }),
];
const db = {};
for (const s of [full, ...others]) db[`demo-${s.meta.id}`] = { ...s, meta: { ...s.meta, driveFileId: undefined } };
const FULL_ID = `demo-${full.meta.id}`;
const profile = { professional: PRO };

// ---------- Chrome via DevTools Protocol ----------
const profileDir = await mkdtemp(path.join(os.tmpdir(), 'formvestibular-shots-'));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--lang=pt-BR', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, 'about:blank'], { stdio: 'ignore' });
let send;
async function connect() {
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
  if (!target) throw new Error('Chrome não respondeu');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let n = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
  send = (method, params = {}) => new Promise((r) => { const id = ++n; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
}
const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
async function waitFor(expression, ms = 15000) {
  for (let t = 0; t < ms; t += 200) { if (await js(expression)) return; await sleep(200); }
  throw new Error(`Tempo esgotado esperando: ${expression}`);
}
async function shot(name) {
  if (onlyLang && !name.endsWith('-idiomas')) return;
  await sleep(500);
  const { result } = await send('Page.captureScreenshot', { format: 'webp', quality: 86 });
  await writeFile(path.join(OUT, `${name}.webp`), Buffer.from(result.data, 'base64'));
  console.log('  ✓', name);
}
const click = (sel) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
async function stage(i) {
  await click(`[data-stage="${i}"]`);
  await sleep(700);
  await js('window.scrollTo(0, 0); document.querySelector("#main")?.scrollTo?.(0, 0)');
}

const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
};

try {
  await mkdir(OUT, { recursive: true });
  await connect();
  for (const [kind, vp] of onlySite ? [] : Object.entries(VIEWPORTS)) {
    console.log(kind);
    await send('Emulation.setDeviceMetricsOverride', vp);
    await send('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile });
    await send('Page.navigate', { url: `${base}/?demo` });
    await sleep(1500);
    await js(`localStorage.clear();
      localStorage.setItem('form-vestibular-demo-drive', ${JSON.stringify(JSON.stringify(db))});
      localStorage.setItem('form-vestibular-demo-drive:perfil', ${JSON.stringify(JSON.stringify(profile))});
      localStorage.setItem('form-vestibular-profile-v1:demo@formvestibular.app', ${JSON.stringify(JSON.stringify(profile))}); true`);
    await send('Page.reload');
    await waitFor('!!document.querySelector(\'[data-action="sign-in"]\')');
    await shot(`${kind}-01-login`);

    await click('[data-action="sign-in"]');
    await waitFor(`!!document.querySelector('[data-action="open-form"][data-file="${FULL_ID}"]')`);
    await sleep(600);
    await shot(`${kind}-02-pacientes`);

    await click(`[data-action="open-form"][data-file="${FULL_ID}"]`);
    await waitFor('!!document.querySelector(".stage-title")');
    const names = onlyLang ? [] : ['03-paciente', '04-queixa', '05-antecedentes', '06-equilibrio', '07-vestibular', '08-cervical', '09-funcional', '10-plano', '11-revisao'];
    for (let i = 0; i < names.length; i++) {
      await stage(i);
      await shot(`${kind}-${names[i]}`);
    }
    // Conta → Idioma: a lista de idiomas.
    await click('[data-action="account"]');
    await sleep(700);
    await click('[data-sheet-action="language"]');
    await sleep(900);
    await shot(`${kind}-12-idiomas`);
    await js('document.querySelector("dialog[open]")?.close(); true');
    await sleep(400);

    // A ficha como sai no PDF: páginas 1 e 2 lado a lado (mesmo layout A4 do PDF e da impressão).
    if (!vp.mobile && !onlyLang) {
      const ok = await js(`(async () => {
        const { buildPrintBody, PRINT_CSS } = await import('/src/print.js');
        const draft = JSON.parse(localStorage.getItem('form-vestibular-draft-v1:demo@formvestibular.app'));
        const tmp = document.createElement('div'); tmp.innerHTML = buildPrintBody(draft);
        const doc = tmp.querySelector('.p-doc'); const kids = [...doc.children];
        const cut = kids.findIndex((el) => /^\\s*7\\./.test(el.querySelector?.('h2')?.textContent || el.textContent || ''));
        const page = (els) => '<div class="pdf-page"><article class="p-doc">' + els.map((e) => e.outerHTML).join('') + '</article></div>';
        document.body.innerHTML = '<style>' + PRINT_CSS.replace(/@page\\{[^}]*\\}/, '') + 'body{margin:0;background:#efe3e7}.pdf-shot{display:flex;gap:44px;padding:48px;width:max-content}.pdf-page{width:794px;height:1123px;overflow:hidden;box-sizing:border-box;padding:53px 49px;background:#fff;border-radius:4px;box-shadow:0 18px 50px rgba(59,26,42,.18),0 2px 6px rgba(59,26,42,.08)}</style><div class="pdf-shot">' + page(kids.slice(0, cut > 0 ? cut : kids.length)) + page(cut > 0 ? kids.slice(cut) : []) + '</div>';
        return true;
      })()`);
      if (ok) {
        const b = await js('(() => { const r = document.querySelector(".pdf-shot").getBoundingClientRect(); return { w: r.width, h: r.height }; })()');
        const { result } = await send('Page.captureScreenshot', { format: 'webp', quality: 88, captureBeyondViewport: true, clip: { x: 0, y: 0, width: b.w, height: b.h, scale: 1 } });
        await writeFile(path.join(OUT, 'ficha-pdf.webp'), Buffer.from(result.data, 'base64'));
        console.log('  ✓ ficha-pdf');
      }
    }
  }

  // Composição de capa: navegador + celular lado a lado (tools/showcase.html).
  if (!onlySite && !onlyLang) {
  console.log('capa');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 2, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Page.navigate', { url: `${base}/tools/showcase.html` });
  await waitFor('window.__ready === true');
  await shot('capa');
  }

  // Página de lançamento (public/lancamento/), sem animações de entrada.
  if (!onlyLang) {
  console.log('página de lançamento');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const site = async (vp, ua) => {
    await send('Emulation.setDeviceMetricsOverride', vp);
    await send('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile });
    if (ua) await send('Emulation.setUserAgentOverride', ua);
    await send('Page.navigate', { url: `${base}/lancamento/index.html` });
    await waitFor('document.readyState === "complete"');
    await sleep(2500); // versão e tamanhos vêm da API do GitHub
  };
  await site({ width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await shot('site-desktop');
  const r = await js('(() => { const b = document.querySelector("#baixar").getBoundingClientRect(); return { y: b.top + scrollY, h: b.height }; })()');
  const { result } = await send('Page.captureScreenshot', { format: 'webp', quality: 86, captureBeyondViewport: true, clip: { x: 0, y: r.y, width: 1440, height: r.h, scale: 1 } });
  await writeFile(path.join(OUT, 'site-downloads.webp'), Buffer.from(result.data, 'base64'));
  console.log('  ✓ site-downloads');
  await site({ width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', platform: 'Linux armv8l' });
  await shot('site-mobile');
  }
} finally {
  chrome.kill();
  await sleep(300);
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});
}
