import {
  APP_NAME, STORAGE_KEY, STAGES, stages, stageFields, pathOf, otherPath, fieldLabel, optionLabel, fieldSuffix, answerText,
  createInitialState, normalizeState, getAtPath, setAtPath, getProgress, stageDone, nonEmpty, ageAt, localToday,
} from './core.js';
import { t, formatDate, formatDateTime, getLanguage, languageInfo, availableLanguages, setLanguage, onLanguageChange } from './i18n/index.js';
import * as auth from './auth/index.js';
import * as drive from './drive.js';
import { printForm } from './print.js';
import { icon, brandMark, googleLogo } from './ui/icons.js';
import { confirmDialog, sheet } from './ui/dialog.js';
import { countryList, flagOf, dialOf, DEFAULT_COUNTRY } from './countries.js';

const app = document.querySelector('#app');
let view = 'boot'; // boot | login | profile | list | form
let user = null;
let state = createInitialState();
let currentStage = 0;
let forms = null; // lista de fichas do Drive (null = ainda não carregada)
let listError = '';
let listQuery = '';
let busy = '';
let profile = null; // { professional } — nome que preenche "Profissional responsável"
let profileFirstTime = false;
let profilePending = false; // perfil ainda não foi para o Drive (ex.: sem internet)
let syncStatus = 'idle'; // idle | dirty | saving | saved | offline | error
let saving = null; // salvamento em andamento (evita criar o mesmo arquivo duas vezes)
let saveAgain = false;
let toastTimer;
let saveTimer;
let driveTimer;

const draftKey = () => `${STORAGE_KEY}:${user?.email || 'anon'}`;
const profileKey = () => `form-vestibular-profile-v1:${user?.email || 'anon'}`;
/** Ficha nova já com o nome do profissional. */
function freshState() {
  const s = createInitialState();
  if (profile?.professional) s.identity.professional = profile.professional;
  return s;
}

function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey()));
    if (saved?.version === 1) return normalizeState(saved);
  } catch (error) {
    console.warn('Não foi possível ler o rascunho local.', error);
  }
  return null;
}
function writeDraft() {
  state.meta.updatedAt = new Date().toISOString();
  localStorage.setItem(draftKey(), JSON.stringify(state));
}
function setSync(status) {
  syncStatus = status;
  document.querySelectorAll('.sync').forEach((el) => {
    el.dataset.sync = status;
    el.innerHTML = `${icon(SYNC_ICON[status] || 'cloud')}<span class="sync-text">${safe(syncText())}</span>`;
  });
}
function syncText() {
  return {
    idle: t(state.meta.driveFileId ? 'sync.idle' : 'sync.idleNew'),
    dirty: t('sync.dirty'),
    saving: t('sync.saving'),
    saved: t('sync.saved'),
    offline: t('sync.offline'),
    error: t('sync.error'),
  }[syncStatus];
}
/** Salva o rascunho no aparelho na hora e no Google Drive alguns segundos depois. */
function persist(show = false) {
  try {
    writeDraft();
  } catch {
    if (show) showToast(t('toast.deviceSaveFail'));
  }
  updateProgress();
  clearTimeout(driveTimer);
  if (show) { syncToDrive(true); return; }
  setSync('dirty');
  driveTimer = setTimeout(() => syncToDrive(false), 2500);
}
async function syncToDrive(show) {
  clearTimeout(driveTimer);
  if (saving) { saveAgain = true; return saving; }
  if (!String(state.identity.name).trim()) {
    setSync('dirty');
    if (show) showToast(t('toast.nameRequired'));
    return;
  }
  if (!navigator.onLine) {
    setSync('offline');
    if (show) showToast(t('toast.offlineSave'));
    return;
  }
  const snapshot = state;
  const body = JSON.parse(JSON.stringify(snapshot));
  setSync('saving');
  saving = (async () => {
    try {
      const fileId = await drive.saveForm(body);
      snapshot.meta.driveFileId = fileId;
      if (snapshot === state) { writeDraft(); setSync(saveAgain ? 'dirty' : 'saved'); }
      forms = null; // a lista será recarregada
      if (show) showToast(t('toast.savedDrive'));
    } catch (error) {
      console.error(error);
      if (snapshot === state) setSync(navigator.onLine ? 'error' : 'offline');
      if (show) showToast(friendlyError(error));
    }
  })();
  await saving;
  saving = null;
  if (saveAgain) { saveAgain = false; await syncToDrive(false); }
}
function friendlyError(error) {
  const msg = String(error?.message || error);
  if (msg === 'config-missing') return t('errors.configMissing');
  if (msg === 'drive-denied') return t('errors.driveDenied');
  if (msg === 'cancelled' || /cancel/i.test(msg)) return t('errors.cancelled');
  if (msg === 'not-signed-in') return t('errors.expired');
  if (msg === 'gis-load') return t('errors.gisLoad');
  if (error?.status === 403) return t('errors.forbidden');
  return msg.length > 140 || /Drive/.test(msg) ? t('errors.generic') : msg;
}
function safe(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
}

// ---------- componentes de formulário ----------
const idFor = (path) => `f-${path.replace(/\./g, '-')}`;
function chips(path, options, mode = 'multi', label = t('form.options'), cls = '') {
  const value = getAtPath(state, path);
  const selected = mode === 'multi' ? (Array.isArray(value) ? value : []) : [value].filter((v) => v !== '' && v != null);
  return `<div class="chips ${cls}" role="group" aria-label="${safe(label)}">${options.map(option => {
    const val = typeof option === 'string' ? option : option.value;
    const text = typeof option === 'string' ? option : option.label;
    const on = selected.map(String).includes(String(val));
    return `<button type="button" class="chip${on ? ' is-on' : ''}" data-choice-path="${safe(path)}" data-choice-mode="${mode}" data-value="${safe(val)}" aria-pressed="${on}">${mode === 'multi' ? `<span class="chip-box" aria-hidden="true">${icon('check')}</span>` : `<span class="chip-radio" aria-hidden="true"></span>`}${safe(text)}</button>`;
  }).join('')}</div>`;
}
function section(title, hint = '', extra = '') {
  return `<div class="section-head"><h3 class="section-title">${safe(title)}</h3>${hint ? `<span class="section-hint">${safe(hint)}</span>` : ''}${extra}</div>`;
}
function stageHeader(title, subtitle) {
  return `<header class="stage-header"><span class="stage-kicker">${safe(t('stages.stepOf', { n: currentStage + 1, total: stages.length }))}</span><h2 class="stage-title" id="stage-title" tabindex="-1">${safe(title)}</h2><p class="stage-sub">${safe(subtitle)}</p></header>`;
}
function callout(html, kind = 'info') {
  return `<div class="callout callout--${kind}">${icon(kind === 'warn' ? 'alert' : kind === 'drive' ? 'drive' : 'info')}<div>${html}</div></div>`;
}

/** Um campo do esquema (core.js) na tela. */
function renderField(f) {
  if (f.row) return `<div class="qrow">${f.row.map(renderField).join('')}</div>`;
  if (f.sub) return `<h4 class="sub-title">${safe(t(`subs.${f.sub}`))}</h4>`;
  const path = pathOf(f);
  const id = idFor(path);
  const label = fieldLabel(f);
  const value = getAtPath(state, path) ?? '';
  const labelEl = f.bare ? '' : `<label class="label" for="${id}">${safe(label)}${f.required ? '<span class="req" aria-hidden="true">*</span>' : ''}</label>`;
  const groupLabel = f.bare ? '' : `<span class="label" id="${id}-l">${safe(label)}</span>`;
  const helpId = f.help ? `${id}-help` : '';
  const help = f.help ? `<p class="help" id="${helpId}">${safe(t(f.help))}</p>` : '';
  const placeholder = f.placeholder ? t(f.placeholder) : '';
  const common = `id="${id}" data-model="${safe(path)}" autocomplete="${f.autocomplete || 'off'}"${helpId ? ` aria-describedby="${helpId}"` : ''}${f.required ? ' aria-required="true"' : ''}${f.bare ? ` aria-label="${safe(label)}"` : ''}`;
  switch (f.type) {
    case 'text':
      return `<div class="qfield">${labelEl}<input class="input" type="text" ${common} value="${safe(value)}" placeholder="${safe(placeholder)}"${f.inputmode ? ` inputmode="${f.inputmode}"` : ''}>${help}</div>`;
    case 'date':
      return `<div class="qfield">${labelEl}<input class="input" type="date" ${common} value="${safe(value)}"></div>`;
    case 'phone': {
      // Código do país (bandeira + DDI) num seletor nativo, mostrado compacto, e o número ao lado.
      const iso = getAtPath(state, f.countryPath) || DEFAULT_COUNTRY;
      const options = countryList(getLanguage()).map((c) => `<option value="${c.iso}"${c.iso === iso ? ' selected' : ''}>${c.flag} ${safe(c.name)} (+${c.dial})</option>`).join('');
      return `<div class="qfield">${labelEl}<div class="phone-group">
        <div class="phone-cc"><span class="phone-cc-badge" aria-hidden="true">${flagOf(iso)} +${dialOf(iso)}</span>${icon('chevronDown', 'phone-cc-chevron')}
          <select class="phone-cc-select" id="${idFor(f.countryPath)}" data-model="${safe(f.countryPath)}" aria-label="${safe(t('fields.contactCountry'))}">${options}</select></div>
        <input class="input" type="tel" inputmode="tel" ${common} value="${safe(value)}" placeholder="912 345 678">
      </div></div>`;
    }
    case 'area':
      return `<div class="qfield">${labelEl}<textarea class="input textarea" rows="3" ${common} placeholder="${safe(placeholder)}">${safe(value)}</textarea></div>`;
    case 'number': {
      const suffix = fieldSuffix(f);
      const control = `<input class="input" type="number" min="0"${f.max ? ` max="${f.max}"` : ''} step="${f.step || 1}" inputmode="${f.inputmode || 'decimal'}" ${common} value="${safe(value)}">`;
      return `<div class="qfield">${labelEl}${suffix ? `<div class="input-group">${control}<span class="input-suffix">${safe(suffix)}</span></div>` : control}</div>`;
    }
    case 'scale': {
      const options = Array.from({ length: f.max + 1 }, (_, n) => ({ value: String(n), label: String(n) }));
      return `<div class="qfield">${groupLabel}${chips(path, options, 'single', label, 'chips--scale')}<div class="scale-ends" aria-hidden="true"><span>${safe(t('form.scaleMin'))}</span><span>${safe(t('form.scaleMax'))}</span></div></div>`;
    }
    case 'single':
    case 'multi': {
      const options = f.opts.map((code) => ({ value: code, label: optionLabel(code) }));
      const otherValue = f.other ? getAtPath(state, otherPath(f)) || '' : '';
      const showOther = f.other && (Array.isArray(value) && value.includes('other') || String(otherValue).trim());
      const otherId = idFor(otherPath(f));
      const other = showOther ? `<input class="input other-input" type="text" id="${otherId}" data-model="${safe(otherPath(f))}" value="${safe(otherValue)}" placeholder="${safe(t('form.otherPlaceholder'))}" aria-label="${safe(`${label}: ${t('form.otherPlaceholder')}`)}" autocomplete="off">` : '';
      return `<div class="qfield">${groupLabel}${chips(path, options, f.type, label)}${other}</div>`;
    }
    default:
      return '';
  }
}
function renderStage(stage) {
  const info = (k) => t(`stageInfo.${stage.id}.${k}`);
  return `${stageHeader(info('title'), info('sub'))}
    ${stage.blocks.map((b) => `${section(t(`sections.${b.section}`))}<div class="block">${b.fields.map(renderField).join('')}</div>`).join('')}
    ${stage.id === 'patient' ? callout(t('patient.driveCallout'), 'drive') : ''}`;
}

function summary(title, stageIndex, rows) {
  const done = stageDone(state, stages[stageIndex].id);
  const body = rows.length
    ? `<dl class="summary-list">${rows.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join('')}</dl>`
    : `<p class="summary-empty">${safe(t('review.emptyStage'))}</p>`;
  return `<article class="summary"><header class="summary-head"><h3>${safe(title)}</h3><span class="badge ${done ? 'badge--ok' : 'badge--muted'}">${safe(t(done ? 'common.complete' : 'common.incomplete'))}</span><button type="button" class="btn btn-ghost btn-sm" data-stage="${stageIndex}" aria-label="${safe(t('review.editAria', { title }))}">${icon('edit')}<span>${safe(t('common.edit'))}</span></button></header>${body}</article>`;
}
function stageReview() {
  const p = getProgress(state);
  const T = (k, params) => t(`review.${k}`, params);
  const pending = stages.slice(0, -1).map((s, i) => [s, i]).filter(([s]) => !stageDone(state, s.id));
  return `${stageHeader(T('title'), T('sub'))}
    <div class="review-top">
      <div class="ring" style="--p:${p.percent}" role="img" aria-label="${safe(T('percentAria', { percent: p.percent }))}"><span>${p.percent}%</span></div>
      <div><p class="review-title">${safe(pending.length ? T('pending', { count: pending.length }) : T('allDone'))}</p><p class="help">${safe(T('answered', { answered: p.answered, total: p.total }))}</p>
      ${pending.length ? `<div class="chips chips--compact">${pending.map(([s, i]) => `<button type="button" class="chip chip--link" data-stage="${i}">${safe(s.label)} ${icon('next')}</button>`).join('')}</div>` : ''}</div>
    </div>
    <div class="summaries">
      ${STAGES.map((stage, i) => summary(t(`stageInfo.${stage.id}.title`), i, stageFields(stage).map((f) => [fieldLabel(f), answerText(state, f)]).filter(([, v]) => v))).join('')}
    </div>
    <div class="review-actions">
      <button class="btn btn-primary btn-lg" data-action="print">${icon('print')}<span>${safe(T('print'))}</span></button>
      <button class="btn btn-secondary btn-lg" data-action="save">${icon('cloud')}<span>${safe(T('saveDrive'))}</span></button>
      <button class="btn btn-ghost" data-action="export-pdf">${icon('download')}<span>${safe(T('exportPdf'))}</span></button>
      <button class="btn btn-ghost btn-danger-text" data-action="delete">${icon('trash')}<span>${safe(T('delete'))}</span></button>
    </div>
    <p class="fineprint">${safe(T('fineprint'))}</p>`;
}
const stageView = (index) => (index < STAGES.length ? renderStage(STAGES[index]) : stageReview());

// ---------- estrutura do app ----------
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || 'F') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase();
}
const brDate = (iso) => formatDate(iso);
function avatar(person, cls = '') {
  return person?.picture
    ? `<img class="avatar ${cls}" src="${safe(person.picture)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar ${cls}" aria-hidden="true">${safe(initials(person?.name))}</span>`;
}
const SYNC_ICON = { idle: 'cloud', dirty: 'cloud', saving: 'refresh', saved: 'cloudCheck', offline: 'cloudOff', error: 'alert' };
function syncPill() {
  return `<span class="sync" data-sync="${syncStatus}" role="status">${icon(SYNC_ICON[syncStatus] || 'cloud')}<span class="sync-text">${safe(syncText())}</span></span>`;
}
function navItems() {
  return [
    { action: 'focus-assessment', icon: 'clipboard', label: t('nav.currentForm'), active: view === 'form' },
    { action: 'show-list', icon: 'users', label: t('nav.patients'), active: view === 'list' },
    { action: 'new-form', icon: 'plus', label: t('nav.newForm'), active: false },
  ];
}
function sidebar() {
  return `<aside class="sidebar" aria-label="${safe(t('nav.menu'))}">
    <div class="sidebar-brand">${brandMark()}<div class="brand-text"><span class="brand-name">${APP_NAME}</span><span class="brand-sub">${safe(t('brand.sub'))}</span></div></div>
    <nav class="sidenav" aria-label="${safe(t('nav.main'))}">${navItems().map(n => `<button type="button" class="sidenav-item${n.active ? ' is-active' : ''}" data-action="${n.action}" ${n.active ? 'aria-current="page"' : ''} title="${safe(n.label)}">${icon(n.icon)}<span class="sidenav-label">${safe(n.label)}</span></button>`).join('')}</nav>
    <div class="sidebar-spacer"></div>
    <div class="drive-card">${icon('drive')}<div><strong>Google Drive</strong><span>${safe(t('nav.driveCardText'))}</span></div></div>
    <button type="button" class="account" data-action="account" title="${safe(t('nav.account'))}">${avatar(user)}<span class="account-text"><span class="account-name">${safe(user?.name || t('nav.googleAccount'))}</span><span class="account-email">${safe(user?.email || '')}</span></span>${icon('chevronDown', 'account-chevron')}</button>
  </aside>`;
}
function appbar(title) {
  return `<header class="appbar">${brandMark('brand-mark--sm')}<span class="appbar-title">${safe(title)}</span>${view === 'form' ? syncPill() : ''}<button type="button" class="appbar-account" data-action="account" aria-label="${safe(t('nav.accountAria'))}">${avatar(user, 'avatar--sm')}</button></header>`;
}
function tabbar() {
  return `<nav class="tabbar" aria-label="${safe(t('nav.main'))}">${navItems().map(n => `<button type="button" class="tab${n.active ? ' is-active' : ''}" data-action="${n.action}" ${n.active ? 'aria-current="page"' : ''}>${icon(n.icon)}<span>${safe(n.label)}</span></button>`).join('')}<button type="button" class="tab" data-action="account">${icon('user')}<span>${safe(t('nav.account'))}</span></button></nav>`;
}

function renderLogin() {
  const last = auth.lastUser();
  const L = (k, p) => t(`login.${k}`, p);
  app.innerHTML = `<div class="login">
    <section class="login-hero" aria-hidden="true">
      <div class="login-hero-brand">${brandMark('brand-mark--lg')}<span>${APP_NAME}</span></div>
      <p class="login-hero-title">${safe(L('heroTitle'))}</p>
      <ul class="login-steps"><li><span>1</span>${safe(L('step1'))}</li><li><span>2</span>${safe(L('step2'))}</li><li><span>3</span>${safe(L('step3'))}</li></ul>
    </section>
    <main class="login-main" id="main">
      <div class="login-card">
        <div class="login-top">${languageButton('login-lang')}</div>
        <div class="login-brand">${brandMark()}<div class="brand-text"><span class="brand-name">${APP_NAME}</span><span class="brand-sub">${safe(t('brand.sub'))}</span></div></div>
        <h1>${last ? (last.name ? safe(L('welcomeBackName', { name: last.name.split(' ')[0] })) : safe(L('welcomeBack'))) : safe(L('title'))}</h1>
        <p class="lede">${safe(L('lede'))}</p>
        <button class="btn btn-google btn-lg btn-block" data-action="sign-in" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? '<span class="spinner" aria-hidden="true"></span>' : googleLogo()}<span>${busy ? safe(busy) : last ? safe(L('continueAs', { who: last.email || last.name })) : safe(L('signIn'))}</span></button>
        ${last ? `<button class="btn btn-ghost btn-block" data-action="switch-account">${safe(L('switchAccount'))}</button>` : ''}
        <ul class="assurances">
          <li>${icon('lock')}<span>${L('assureData')}</span></li>
          <li>${icon('drive')}<span>${safe(L('assureScope'))}</span></li>
        </ul>
        <p class="login-legal"><a href="./privacidade.html" target="_blank" rel="noopener">${safe(L('privacy'))}</a></p>
      </div>
    </main>
  </div><div id="toast-root" class="toast-root" role="status" aria-live="polite"></div>`;
}

function renderProfile() {
  const first = profileFirstTime;
  const suggestion = profile?.professional || user?.name || '';
  const P = (k) => t(`profile.${k}`);
  app.innerHTML = `<div class="login login--single">
    <main class="login-main" id="main">
      <form class="login-card" id="profile-form" novalidate>
        <div class="login-brand">${brandMark()}<div class="brand-text"><span class="brand-name">${APP_NAME}</span><span class="brand-sub">${safe(t('brand.sub'))}</span></div></div>
        <h1>${safe(P(first ? 'titleFirst' : 'title'))}</h1>
        <p class="lede">${P('lede')}</p>
        <div class="field"><label class="label" for="profile-name">${safe(P('fullName'))}<span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="profile-name" name="professional" type="text" autocomplete="name" autocapitalize="words" value="${safe(suggestion)}" placeholder="${safe(P('placeholder'))}" aria-required="true" aria-describedby="profile-help">
          <p class="help" id="profile-help">${safe(P('help'))}</p>
          <p class="field-error" id="profile-error" role="alert" hidden>${safe(P('error'))}</p></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? '<span class="spinner" aria-hidden="true"></span>' : ''}<span>${busy ? safe(busy) : safe(P(first ? 'saveContinue' : 'save'))}</span></button>
        ${first ? '' : `<button class="btn btn-ghost btn-block" type="button" data-action="profile-cancel">${safe(t('common.cancel'))}</button>`}
        <p class="help profile-note">${icon('drive')}<span>${P('note')}</span></p>
      </form>
    </main>
  </div><div id="toast-root" class="toast-root" role="status" aria-live="polite"></div>`;
  const input = document.querySelector('#profile-name');
  input?.focus({ preventScroll: true });
  input?.setSelectionRange(input.value.length, input.value.length);
}
async function saveProfileFromForm(form) {
  const input = form.querySelector('#profile-name');
  const name = input.value.replace(/\s+/g, ' ').trim();
  const error = form.querySelector('#profile-error');
  if (name.length < 3) { error.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  const previous = profile?.professional || '';
  profile = { professional: name };
  localStorage.setItem(profileKey(), JSON.stringify(profile));
  // A ficha aberta ainda sem profissional (ou com o nome antigo) passa a usar o novo nome.
  if (!state.identity.professional || state.identity.professional === previous) { state.identity.professional = name; writeDraft(); }
  busy = t('common.saving'); renderProfile();
  try { await drive.saveProfile(profile); }
  catch (e) { console.warn('Perfil salvo só neste aparelho por enquanto', e); profilePending = true; }
  busy = '';
  const first = profileFirstTime;
  profileFirstTime = false;
  showList();
  showToast(first ? t('toast.profileFirst', { name: name.split(' ')[0] }) : t('toast.profileUpdated'));
}

function listSkeleton() {
  return Array.from({ length: 4 }, () => `<div class="row row--skeleton" aria-hidden="true"><span class="sk sk-avatar"></span><span class="sk sk-line"></span><span class="sk sk-line sk-short"></span></div>`).join('');
}
function renderList() {
  const term = listQuery.trim().toLowerCase();
  const items = (forms || []).filter(f => !term || f.name.toLowerCase().includes(term));
  const draft = loadDraft();
  const unsynced = draft && !draft.meta.driveFileId && String(draft.identity.name).trim();
  const L = (k, p) => t(`list.${k}`, p);
  let body;
  if (forms === null && !listError) body = listSkeleton();
  else if (listError) body = `<div class="empty">${icon('cloudOff', 'empty-icon')}<p class="empty-title">${safe(L('loadError'))}</p><p class="help">${safe(listError)}</p><button class="btn btn-secondary" data-action="refresh-list">${icon('refresh')}<span>${safe(L('retry'))}</span></button></div>`;
  else if (!items.length) body = term
    ? `<div class="empty">${icon('search', 'empty-icon')}<p class="empty-title">${safe(L('noResults'))}</p><p class="help">${safe(L('noResultsHelp', { query: listQuery }))}</p></div>`
    : `<div class="empty">${icon('clipboard', 'empty-icon')}<p class="empty-title">${safe(L('empty'))}</p><p class="help">${safe(L('emptyHelp'))}</p><button class="btn btn-primary" data-action="new-form">${icon('plus')}<span>${safe(t('nav.newForm'))}</span></button></div>`;
  else body = `<div class="rows-head" aria-hidden="true"><span>${safe(L('colPatient'))}</span><span>${safe(L('colEvaluation'))}</span><span>${safe(L('colModified'))}</span><span></span></div>${items.map(f => {
    const modified = formatDateTime(f.modifiedTime);
    return `<article class="row"><button type="button" class="row-main" data-action="open-form" data-file="${safe(f.fileId)}">${avatar({ name: f.name })}<span class="row-text"><span class="row-name">${safe(f.name)}</span><span class="row-meta">${safe(L('rowMeta', { date: brDate(f.date), modified }))}</span></span></button><span class="row-col">${safe(brDate(f.date))}</span><span class="row-col">${safe(modified)}</span><span class="row-actions"><button type="button" class="btn btn-icon btn-ghost" data-action="print-form" data-file="${safe(f.fileId)}" aria-label="${safe(L('printAria', { name: f.name }))}" title="${safe(L('print'))}">${icon('print')}</button><button type="button" class="btn btn-icon btn-ghost row-open" data-action="open-form" data-file="${safe(f.fileId)}" aria-label="${safe(L('openAria', { name: f.name }))}" title="${safe(L('open'))}">${icon('next')}</button></span></article>`;
  }).join('')}`;
  const count = forms ? L('count', { count: forms.length }) : t('common.loading');
  return `<div class="page">
    <header class="page-header">
      <div><p class="eyebrow">${icon('drive')}${safe(L('folder'))}</p><h1 class="page-title">${safe(L('title'))}</h1><p class="lede">${safe(count)}</p></div>
      <div class="page-actions"><button class="btn btn-primary" data-action="new-form">${icon('plus')}<span>${safe(t('nav.newForm'))}</span></button></div>
    </header>
    ${unsynced ? callout(`${L('unsynced', { name: safe(draft.identity.name) })} <button class="link" data-action="focus-assessment">${safe(L('openAndSave'))}</button>`, 'warn') : ''}
    <div class="toolbar">
      <label class="search">${icon('search')}<span class="sr-only">${safe(L('searchLabel'))}</span><input class="input" id="list-search" type="search" placeholder="${safe(L('searchPlaceholder'))}" value="${safe(listQuery)}" autocomplete="off" enterkeyhint="search"></label>
      <button class="btn btn-secondary btn-icon-text" data-action="refresh-list" title="${safe(L('refreshTitle'))}">${icon('refresh')}<span>${safe(L('refresh'))}</span></button>
    </div>
    <section class="rows" aria-label="${safe(L('rowsAria'))}" aria-busy="${forms === null && !listError}">${body}</section>
  </div>`;
}

function stepNav(progress) {
  const stepOf = t('stages.stepOf', { n: currentStage + 1, total: stages.length });
  return `<nav class="steps" aria-label="${safe(t('form.stepsAria'))}">
    <div class="steps-progress"><span class="steps-progress-label">${safe(t('form.progress'))}</span><strong id="progress-percent">${progress.percent}%</strong><span class="bar"><span class="bar-fill" id="progress-fill" style="width:${progress.percent}%"></span></span></div>
    <ol class="steps-list">${stages.map((stage, index) => {
      const active = currentStage === index;
      const done = stageDone(state, stage.id);
      return `<li><button type="button" class="step${active ? ' is-active' : ''}${done ? ' is-done' : ''}" data-stage="${index}" ${active ? 'aria-current="step"' : ''}><span class="step-num">${done ? icon('check') : index + 1}</span><span class="step-label">${safe(stage.label)}</span></button></li>`;
    }).join('')}</ol>
    <button type="button" class="steps-compact" data-action="steps-sheet" aria-label="${safe(t('form.stepsCompactAria', { n: currentStage + 1, total: stages.length, name: stages[currentStage].label }))}">
      <span class="steps-compact-text"><span class="steps-compact-kicker">${safe(stepOf)}</span><strong>${safe(stages[currentStage].label)}</strong></span>
      <span class="segments" style="--n:${stages.length}" aria-hidden="true">${stages.map((s, i) => `<span class="seg${i === currentStage ? ' is-active' : ''}${stageDone(state, s.id) ? ' is-done' : ''}"></span>`).join('')}</span>
      ${icon('chevronDown')}
    </button>
  </nav>`;
}
function stageActions() {
  const last = currentStage === stages.length - 1;
  return `<div class="stage-actions">
    <button type="button" class="btn btn-secondary" data-action="previous" ${currentStage === 0 ? 'disabled' : ''}>${icon('back')}<span>${safe(t('form.previous'))}</span></button>
    <span class="stage-actions-hint">${currentStage + 1} / ${stages.length}</span>
    ${last
      ? `<button type="button" class="btn btn-primary" data-action="print">${icon('print')}<span>${safe(t('form.printForm'))}</span></button>`
      : `<button type="button" class="btn btn-primary" data-action="next"><span>${safe(t(currentStage === stages.length - 2 ? 'form.toReview' : 'form.next'))}</span>${icon('next')}</button>`}
  </div>`;
}
function renderForm() {
  const progress = getProgress(state);
  const meta = [nonEmpty(state.identity.age) ? safe(t('common.years', { count: Number(state.identity.age) })) : '', state.identity.date ? safe(t('form.evaluationOn', { date: brDate(state.identity.date) })) : ''].filter(Boolean);
  return `<div class="page page--form">
    <header class="form-header">
      <div class="form-heading"><p class="eyebrow">${safe(t('form.eyebrow'))}</p><h1 class="page-title" id="form-title" data-bind="name">${safe(state.identity.name || t('form.newAssessment'))}</h1>
        <div class="form-meta">${meta.map(m => `<span class="meta">${m}</span>`).join('')}${syncPill()}</div></div>
      <div class="page-actions"><button class="btn btn-secondary" data-action="save">${icon('cloud')}<span>${safe(t('form.save'))}</span></button><button class="btn btn-primary" data-action="print">${icon('print')}<span>${safe(t('form.print'))}</span></button></div>
    </header>
    <div class="form-layout">
      ${stepNav(progress)}
      <div class="stage-col"><section class="stage" aria-labelledby="stage-title">${stageView(currentStage)}</section>${stageActions()}</div>
    </div>
  </div>`;
}

// Mantém o foco no mesmo controle depois de redesenhar (teclado e leitores de tela).
function focusKey(el) {
  if (!el || el === document.body) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.dataset.choicePath) return `[data-choice-path="${CSS.escape(el.dataset.choicePath)}"][data-value="${CSS.escape(el.dataset.value)}"]`;
  if (el.dataset.stage) return `[data-stage="${el.dataset.stage}"]`;
  if (el.dataset.action) return `[data-action="${el.dataset.action}"]`;
  return null;
}
function render() {
  if (view === 'boot') { app.innerHTML = `<div class="boot">${brandMark('brand-mark--lg')}<span class="spinner" aria-label="${safe(t('common.loading'))}"></span></div>`; return; }
  if (view === 'login') { renderLogin(); return; }
  if (view === 'profile') { renderProfile(); return; }
  const key = focusKey(document.activeElement);
  // Redesenhar a tela não pode mudar a rolagem (o Safari/WebKit volta ao topo ao trocar o conteúdo).
  const scrollY = window.scrollY;
  const title = view === 'list' ? t('list.title') : (state.identity.name || t('form.newAssessment'));
  app.innerHTML = `<a class="skip-link" href="#main">${safe(t('nav.skip'))}</a><div class="shell">${sidebar()}${appbar(title)}<main class="main" id="main">${view === 'list' ? renderList() : renderForm()}</main>${tabbar()}</div><div id="toast-root" class="toast-root" role="status" aria-live="polite"></div>`;
  if (key) {
    const el = document.querySelector(key);
    if (el) { el.focus({ preventScroll: true }); if (el.id === 'list-search') el.setSelectionRange(el.value.length, el.value.length); }
  }
  if (Math.abs(window.scrollY - scrollY) > 1) window.scrollTo({ top: scrollY, behavior: 'instant' });
}
function updateProgress() {
  const progress = getProgress(state);
  const percent = document.querySelector('#progress-percent');
  const fill = document.querySelector('#progress-fill');
  if (percent) percent.textContent = `${progress.percent}%`;
  if (fill) fill.style.width = `${progress.percent}%`;
  document.querySelectorAll('.steps-list .step').forEach((button, index) => {
    const done = stageDone(state, stages[index].id);
    button.classList.toggle('is-done', done);
    const num = button.querySelector('.step-num');
    if (num) num.innerHTML = done ? icon('check') : String(index + 1);
  });
  document.querySelectorAll('.segments .seg').forEach((seg, index) => seg.classList.toggle('is-done', stageDone(state, stages[index].id)));
}
function showToast(message, kind = 'info') {
  const root = document.querySelector('#toast-root');
  if (!root) return;
  root.innerHTML = `<div class="toast toast--${kind}">${icon(kind === 'error' ? 'alert' : 'check')}<span>${safe(message)}</span></div>`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { if (root) root.innerHTML = ''; }, 3600);
}
function goTo(index) {
  currentStage = Math.max(0, Math.min(stages.length - 1, index));
  view = 'form';
  render();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'instant' : 'smooth' });
  document.querySelector('#stage-title')?.focus({ preventScroll: true });
  document.querySelector('.step.is-active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'instant' : 'smooth' });
}
function toggleChoice(path, mode, value) {
  if (mode === 'multi') {
    const existing = getAtPath(state, path);
    const values = Array.isArray(existing) ? [...existing] : [];
    const i = values.indexOf(value);
    if (i >= 0) values.splice(i, 1); else values.push(value);
    setAtPath(state, path, values);
  } else {
    setAtPath(state, path, String(getAtPath(state, path)) === value ? '' : value);
  }
  persist(); render();
  // Marcou "Outros": o campo para especificar aparece e já recebe o foco.
  if (mode === 'multi' && value === 'other' && getAtPath(state, path).includes('other')) {
    document.querySelector(`#${CSS.escape(idFor(`${path}Other`))}`)?.focus({ preventScroll: true });
  }
}
function openAccount() {
  const A = (k) => t(`account.${k}`);
  const lang = languageInfo();
  sheet({
    title: A('title'),
    content: `<div class="account-sheet">${avatar(user, 'avatar--lg')}<div><p class="account-name">${safe(user?.name || t('nav.googleAccount'))}</p><p class="help">${safe(user?.email || '')}</p></div></div>
      <div class="account-pro"><div><p class="label">${safe(A('namesOnForms'))}</p><p class="account-pro-name">${safe(profile?.professional || '—')}</p></div><button class="btn btn-secondary btn-sm" data-sheet-action="edit-profile">${icon('edit')}<span>${safe(A('change'))}</span></button></div>
      <div class="account-pro"><div><p class="label">${safe(A('language'))}</p><p class="account-pro-name" lang="${lang.code}">${safe(lang.name)}</p></div><button class="btn btn-secondary btn-sm" data-sheet-action="language" aria-label="${safe(`${A('language')}: ${lang.name}. ${A('change')}`)}">${icon('globe')}<span>${safe(A('change'))}</span></button></div>
      ${callout(A('driveCallout'), 'drive')}
      <button class="btn btn-secondary btn-block" data-sheet-action="sign-out">${icon('logout')}<span>${safe(A('signOut'))}</span></button>`,
    onAction: (action) => {
      if (action === 'sign-out') signOut();
      if (action === 'edit-profile') { profileFirstTime = false; view = 'profile'; render(); }
      if (action === 'language') openLanguageSheet();
    },
  });
}
/** Botão compacto de idioma (tela de login): mostra o código e abre a lista. */
function languageButton(cls = '') {
  const lang = languageInfo();
  return `<button type="button" class="lang-btn ${cls}" data-action="language" aria-label="${safe(`${t('account.language')}: ${lang.name}`)}">${icon('globe')}<span lang="${lang.code}">${safe(lang.name)}</span>${icon('chevronDown')}</button>`;
}
/** Lista de idiomas com busca. Cada idioma aparece no próprio nome ("Deutsch", "日本語"). */
function openLanguageSheet() {
  const A = (k) => t(`account.${k}`);
  const now = getLanguage();
  const items = availableLanguages();
  const d = sheet({
    title: A('languageTitle'),
    content: `<p class="help lang-help">${safe(A('languageHelp'))}</p>
      ${items.length > 8 ? `<label class="search lang-search">${icon('search')}<span class="sr-only">${safe(A('languageSearch'))}</span><input class="input" type="search" placeholder="${safe(A('languageSearch'))}" autocomplete="off" data-lang-filter></label>` : ''}
      <ul class="lang-list" role="listbox" aria-label="${safe(A('languageTitle'))}">${items.map((l) => `<li><button type="button" role="option" class="lang-option${l.code === now ? ' is-on' : ''}" aria-selected="${l.code === now}" data-sheet-action="pick-language" data-code="${l.code}" data-search="${safe(`${l.name} ${l.english} ${l.code}`.toLowerCase())}"><span class="lang-name" lang="${l.code}">${safe(l.name)}</span><span class="lang-en">${safe(l.english)}</span>${l.code === now ? icon('check') : ''}</button></li>`).join('')}</ul>
      <p class="help lang-empty" hidden>${safe(A('languageNone'))}</p>`,
    onAction: async (action, data) => {
      if (action !== 'pick-language' || data.code === now) return;
      const code = await setLanguage(data.code);
      showToast(t('toast.languageChanged', { name: languageInfo(code).name }));
    },
  });
  const filter = d.querySelector('[data-lang-filter]');
  filter?.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    d.querySelectorAll('.lang-option').forEach((b) => { const ok = !q || b.dataset.search.includes(q); b.parentElement.hidden = !ok; if (ok) shown++; });
    d.querySelector('.lang-empty').hidden = shown > 0;
  });
  (d.querySelector('.lang-option.is-on') || d.querySelector('.lang-option'))?.focus();
}
function openStepsSheet() {
  sheet({
    title: t('form.stepsSheet'),
    content: `<ol class="sheet-steps">${stages.map((stage, index) => {
      const done = stageDone(state, stage.id);
      return `<li><button type="button" class="step${index === currentStage ? ' is-active' : ''}${done ? ' is-done' : ''}" data-sheet-action="goto" data-index="${index}"><span class="step-num">${done ? icon('check') : index + 1}</span><span class="step-label">${safe(stage.label)}</span><span class="step-state">${safe(done ? t('common.complete') : index === currentStage ? t('common.current') : '')}</span></button></li>`;
    }).join('')}</ol>`,
    onAction: (action, data) => { if (action === 'goto') goTo(Number(data.index)); },
  });
}

// ---- fluxo de sessão e fichas
let exportingPdf = false;
async function exportPdfFile() {
  if (exportingPdf) return;
  exportingPdf = true;
  const button = document.querySelector('[data-action="export-pdf"]');
  button?.setAttribute('aria-busy', 'true'); if (button) button.disabled = true;
  showToast(t('toast.generatingPdf'));
  try {
    const { exportPdf } = await import('./pdf.js');
    const done = await exportPdf(state);
    if (done) showToast(t('toast.pdfDone'));
  } catch (error) {
    console.error(error);
    showToast(t('toast.pdfError'), 'error');
  } finally {
    exportingPdf = false;
    button?.removeAttribute('aria-busy'); if (button) button.disabled = false;
  }
}
async function loadList() {
  listError = '';
  try { forms = await drive.listForms(); }
  catch (error) { console.error(error); forms = []; listError = friendlyError(error); }
  if (view === 'list') render();
}
async function flushPending() {
  // Antes de trocar de ficha, garante que a atual foi para o Drive.
  if (syncStatus === 'dirty' || syncStatus === 'error' || syncStatus === 'offline') await syncToDrive(false);
}
function showList() {
  view = 'list'; render();
  window.scrollTo({ top: 0 });
  if (forms === null) loadList();
}
async function openForm(fileId, { andPrint = false } = {}) {
  await flushPending();
  showToast(t(andPrint ? 'toast.preparingPrint' : 'toast.openingForm'));
  try {
    const loaded = await drive.loadForm(fileId);
    if (andPrint) { await printForm(loaded); return; }
    state = loaded; currentStage = 0; writeDraft(); syncStatus = 'saved'; goTo(0);
  } catch (error) { console.error(error); showToast(friendlyError(error), 'error'); }
}
async function newForm() {
  await flushPending();
  state = freshState(); syncStatus = 'idle'; writeDraft(); goTo(0);
  document.querySelector('#f-identity-name')?.focus({ preventScroll: true });
}
async function ensureProfile() {
  try { profile = JSON.parse(localStorage.getItem(profileKey()) || 'null'); } catch { profile = null; }
  if (profile?.professional) {
    // Atualiza em segundo plano (pode ter mudado em outro aparelho).
    drive.loadProfile().then((p) => { if (p?.professional && p.professional !== profile.professional) { profile = p; localStorage.setItem(profileKey(), JSON.stringify(p)); } }).catch(() => {});
    return true;
  }
  try {
    const remote = await drive.loadProfile();
    if (remote?.professional) { profile = remote; localStorage.setItem(profileKey(), JSON.stringify(remote)); return true; }
  } catch (error) { console.warn('Não foi possível ler o perfil no Drive', error); }
  return false;
}
async function afterSignIn(session) {
  user = session.user;
  drive.resetDriveCache(); forms = null;
  const draft = loadDraft();
  if (draft) { state = draft; syncStatus = draft.meta.driveFileId ? 'idle' : 'dirty'; }
  if (view === 'login') { busy = t('login.preparing'); render(); }
  const hasProfile = await ensureProfile();
  busy = '';
  if (!draft) state = freshState();
  if (!hasProfile) { profileFirstTime = true; view = 'profile'; render(); return; }
  showList();
  if (draft && !draft.meta.driveFileId && String(draft.identity.name).trim()) syncToDrive(false);
}
async function signIn() {
  busy = t('login.connecting'); render();
  try { await afterSignIn(await auth.signIn()); }
  catch (error) { busy = ''; render(); showToast(friendlyError(error), 'error'); }
}
async function signOut() {
  const D = (k, p) => t(`dialogs.${k}`, p);
  const ok = await confirmDialog({ title: D('signOutTitle'), body: D('signOutBody'), confirmLabel: D('signOutConfirm') });
  if (!ok) return;
  await flushPending();
  // Dados de paciente não ficam no aparelho depois de sair (computador compartilhado, LGPD).
  // Se algo não chegou ao Drive (sem internet, ficha sem nome), avisa antes de apagar.
  if (syncStatus === 'dirty' || syncStatus === 'error' || syncStatus === 'offline') {
    const discard = await confirmDialog({
      title: D('unsavedTitle'),
      body: D('unsavedBody'),
      confirmLabel: D('discard'), danger: true,
    });
    if (!discard) return;
  }
  clearTimeout(driveTimer);
  localStorage.removeItem(draftKey());
  localStorage.removeItem(profileKey());
  try { await auth.signOut(); } catch (error) { console.warn(error); }
  user = null; profile = null; forms = null; state = createInitialState(); view = 'login'; render();
}
async function deleteForm() {
  const ok = await confirmDialog({ title: t('dialogs.deleteTitle', { name: state.identity.name || t('dialogs.unnamed') }), body: t('dialogs.deleteBody'), confirmLabel: t('dialogs.deleteConfirm'), danger: true });
  if (!ok) return;
  clearTimeout(driveTimer);
  try {
    if (state.meta.driveFileId) await drive.trashForm(state.meta.driveFileId);
    localStorage.removeItem(draftKey());
    state = freshState(); forms = null; showToast(t('toast.formDeleted')); showList();
  } catch (error) { showToast(friendlyError(error), 'error'); }
}

/** Valor digitado → valor salvo (números ficam entre 0 e o máximo do campo). */
function readInput(input) {
  if (input.type !== 'number') return input.value;
  if (input.value === '') return '';
  const n = Math.max(0, Number(input.value));
  const max = input.max === '' ? Infinity : Number(input.max);
  return Number.isFinite(n) ? Math.min(n, max) : '';
}

app.addEventListener('submit', event => {
  if (event.target.id !== 'profile-form') return;
  event.preventDefault();
  if (!busy) saveProfileFromForm(event.target);
});
app.addEventListener('input', event => {
  if (event.target.id === 'profile-name') { event.target.removeAttribute('aria-invalid'); const err = document.querySelector('#profile-error'); if (err) err.hidden = true; }
  if (event.target.id === 'list-search') { listQuery = event.target.value; render(); return; }
  const input = event.target.closest('[data-model]');
  if (!input || input.type === 'radio') return;
  // Número: enquanto digita, guarda sem cortar (o limite é aplicado ao sair do campo).
  const value = input.type === 'number' ? (input.value === '' ? '' : Number(input.value)) : input.value;
  setAtPath(state, input.dataset.model, value);
  if (input.classList.contains('phone-cc-select')) {
    const badge = input.closest('.phone-cc')?.querySelector('.phone-cc-badge');
    if (badge) badge.textContent = `${flagOf(value)} +${dialOf(value)}`;
  }
  if (input.dataset.model === 'identity.name') {
    const name = String(value).trim() || t('form.newAssessment');
    document.querySelectorAll('[data-bind="name"], .appbar-title').forEach(el => { el.textContent = name; });
  }
  setSync('dirty');
  clearTimeout(saveTimer); saveTimer = setTimeout(() => persist(), 250);
});
app.addEventListener('change', event => {
  const input = event.target.closest('[data-model]');
  if (!input) return;
  const path = input.dataset.model;
  setAtPath(state, path, readInput(input));
  // A idade sai da data de nascimento (na data da avaliação).
  if ((path === 'identity.birthDate' || path === 'identity.date') && state.identity.birthDate) {
    const age = ageAt(state.identity.birthDate, state.identity.date || localToday());
    if (age !== '') state.identity.age = age;
  }
  persist();
  if (input.type === 'date' || input.type === 'number') render();
});
app.addEventListener('click', event => {
  const tab = event.target.closest('[data-stage]');
  if (tab) { goTo(Number(tab.dataset.stage)); return; }
  const choice = event.target.closest('[data-choice-path]');
  if (choice) { toggleChoice(choice.dataset.choicePath, choice.dataset.choiceMode, choice.dataset.value); return; }
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  switch (button.dataset.action) {
    case 'previous': goTo(currentStage - 1); break;
    case 'next': goTo(currentStage + 1); break;
    case 'save': persist(true); break;
    case 'export-pdf': exportPdfFile(); break;
    case 'print': printForm(state).catch(error => showToast(friendlyError(error), 'error')); break;
    case 'delete': deleteForm(); break;
    case 'focus-assessment': goTo(currentStage); break;
    case 'show-list': flushPending(); showList(); break;
    case 'refresh-list': forms = null; showList(); loadList(); break;
    case 'new-form': newForm(); break;
    case 'profile-cancel': showList(); break;
    case 'open-form': openForm(button.dataset.file); break;
    case 'print-form': openForm(button.dataset.file, { andPrint: true }); break;
    case 'sign-in': signIn(); break;
    case 'switch-account': localStorage.removeItem('form-vestibular-session-v1'); signIn(); break;
    case 'account': openAccount(); break;
    case 'language': openLanguageSheet(); break;
    case 'steps-sheet': openStepsSheet(); break;
  }
});
window.addEventListener('online', () => { if (user && profilePending && profile) drive.saveProfile(profile).then(() => { profilePending = false; }).catch(() => {}); });
window.addEventListener('online', () => { if (user && (syncStatus === 'offline' || syncStatus === 'error' || syncStatus === 'dirty')) syncToDrive(false); });
window.addEventListener('offline', () => { if (user && view === 'form') setSync('offline'); });
window.addEventListener('beforeunload', () => { try { if (user) writeDraft(); } catch {} });

// Trocou o idioma: redesenha a tela atual.
onLanguageChange(() => { render(); });

async function boot() {
  render();
  const session = await auth.resume();
  if (session) await afterSignIn(session);
  else { view = 'login'; render(); }
}
boot();
