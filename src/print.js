// Ficha completa para impressão (A4), para arquivar no fichário físico.
// O mesmo HTML serve ao navegador/computador (impresso dentro da página) e ao Android/iOS (plugin de impressão).
import { APP_NAME, STAGES, fieldLabel, answerText } from './core.js';
import { isNative, isTauri } from './platform.js';
import { t, formatDate, getLanguage, languageInfo } from './i18n/index.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brDate = (iso) => formatDate(iso);

export const PRINT_CSS = `
@page{size:A4;margin:14mm 13mm 16mm}
.p-doc{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d2b36;font-size:9.5pt;line-height:1.35}
.p-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #3b1a2a;padding-bottom:6px;margin-bottom:10px}
.p-brand{font-size:15pt;font-weight:800;color:#3b1a2a;letter-spacing:-.3px}.p-brand small{display:block;font-size:8pt;font-weight:600;color:#9e2f4f;letter-spacing:.6px;text-transform:uppercase}
.p-meta{text-align:right;font-size:8pt;color:#51626f}
.p-id{display:grid;grid-template-columns:3fr 1fr 1.3fr;gap:4px 12px;border:1px solid #c9d3da;border-radius:6px;padding:7px 9px;margin-bottom:8px}
.p-id div{font-size:8pt;color:#51626f}.p-id b{display:block;font-size:10pt;color:#1d2b36;font-weight:650}
.p-sec{break-inside:avoid;margin-top:9px}
.p-sec h2{font-size:10pt;color:#fff;background:#3b1a2a;padding:3px 8px;margin:0 0 5px;border-radius:3px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.p-sec h2{display:flex;justify-content:space-between;align-items:baseline}.p-who{font-size:8pt;font-weight:500;opacity:.85}
.p-sec h3{font-size:9pt;margin:6px 0 3px;color:#9e2f4f}
.p-sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:26px;break-inside:avoid}
.p-sign div{border-top:1px solid #1d2b36;padding-top:3px;font-size:8pt;text-align:center;color:#51626f}
.p-qa{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 16px}.p-qa div{display:flex;gap:6px;padding:2px 0;border-bottom:1px dotted #d9cfd3;break-inside:avoid}.p-qa span{color:#6b5a61;flex:0 0 42%}.p-qa b{font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere}.p-qa .p-wide{grid-column:1/-1}.p-empty{color:#8a7a80;font-size:8.5pt}
.p-foot{margin-top:12px;font-size:7pt;color:#7a8892;text-align:center}
`;



/** Linhas "pergunta: resposta" de um bloco. Textos longos ocupam a largura toda. */
function qaRows(state, fields) {
  let html = '';
  let pending = [];
  const flush = () => { if (pending.length) { html += `<div class="p-qa">${pending.join('')}</div>`; pending = []; } };
  for (const f of fields) {
    if (f.sub) { flush(); html += `<h3>${esc(t(`subs.${f.sub}`))}</h3>`; continue; }
    for (const q of f.row || [f]) {
      if (q.path?.startsWith('identity.')) continue; // identificação já está no cabeçalho
      const value = answerText(state, q);
      const wide = q.type === 'area' || q.type === 'multi' && value.length > 60;
      pending.push(`<div${wide ? ' class="p-wide"' : ''}><span>${esc(fieldLabel(q))}</span><b>${esc(value || '—')}</b></div>`);
    }
  }
  flush();
  return html;
}

export function buildPrintBody(state) {
  const id = state.identity;
  const L = (k, p) => esc(t(`print.${k}`, p));
  const age = id.age === '' || id.age == null ? '—' : t('common.years', { count: Number(id.age), n: id.age });
  const sex = id.sex ? t(`opt.${id.sex}`) : '—';
  const who = `<span class="p-who">${esc(id.name || '')}${id.date ? ` · ${esc(brDate(id.date))}` : ''}</span>`;
  const info = languageInfo();
  const blocks = STAGES.flatMap((stage) => stage.blocks).filter((b) => b.section !== 'personal');

  return `<article class="p-doc" lang="${getLanguage()}" dir="${info.dir || 'ltr'}">
  <header class="p-head"><div class="p-brand">${APP_NAME}<small>${L('subtitle')}</small></div><div class="p-meta">${L('formOf', { date: brDate(id.date) })}</div></header>
  <section class="p-sec"><h2>${esc(t('sections.personal'))}</h2>
    <div class="p-id">
      <div>${L('patient')}<b>${esc(id.name || '—')}</b></div><div>${L('age')}<b>${esc(age)}</b></div><div>${L('evalDate')}<b>${esc(brDate(id.date))}</b></div>
      <div>${esc(t('fields.birthDate'))}<b>${esc(id.birthDate ? brDate(id.birthDate) : '—')}</b></div><div>${esc(t('fields.sex'))}<b>${esc(sex)}</b></div><div>${esc(t('fields.profession'))}<b>${esc(id.profession || '—')}</b></div>
      <div style="grid-column:1/-1">${esc(t('fields.contact'))}<b>${esc(id.contact || '—')}</b></div>
      <div style="grid-column:1/-1">${L('professional')}<b>${esc(id.professional || '—')}</b></div>
    </div>
  </section>
  ${blocks.map((b) => `<section class="p-sec"><h2>${esc(t(`sections.${b.section}`))}${who}</h2>${qaRows(state, b.fields)}</section>`).join('\n  ')}

  <div class="p-sign"><div>${L('signPro')}</div><div>${L('signPatient')}</div></div>
  <div class="p-foot">${L('footer', { app: APP_NAME })}</div>
</article>`;
}

export function buildPrintDocument(state) {
  return `<!doctype html><html lang="${getLanguage()}" dir="${languageInfo().dir || 'ltr'}"><head><meta charset="utf-8"><title>${esc(t('print.docTitle', { name: state.identity.name || t('print.patientFallback') }))}</title><style>body{margin:0}${PRINT_CSS}</style></head><body>${buildPrintBody(state)}</body></html>`;
}

/** Abre a impressão do sistema (dá para escolher a impressora ou "Salvar como PDF"). */
export async function printForm(state) {
  if (isNative()) {
    const { Printer } = await import('@capgo/capacitor-printer');
    await Printer.printHtml({ name: t('print.docTitle', { name: state.identity.name || t('print.patientFallback') }), html: buildPrintDocument(state) });
    return;
  }
  let root = document.querySelector('#print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.append(root);
  }
  // #print-root fica oculto na tela e é a única coisa visível na impressão (ver styles.css).
  root.innerHTML = buildPrintBody(state);
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('print_page');
  } else {
    window.print();
  }
}
