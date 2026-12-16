import { t, formatDate, formatNumber } from './i18n/index.js';
import { DEFAULT_COUNTRY, phoneText } from './countries.js';

export const STORAGE_KEY = 'form-vestibular-draft-v1';
export const APP_NAME = 'Form Vestibular';

// ---------------------------------------------------------------------------
// Esquema da ficha (Ficha de Avaliação Fisioterapêutica — Reabilitação Vestibular).
// A tela, a revisão, a impressão e o PDF são montados a partir daqui.
// - As respostas ficam em state.data[id] (ou no `path` indicado), guardando CÓDIGOS
//   (ex.: "vertigo"), nunca o texto: trocar o idioma não altera nenhuma ficha.
// - Rótulos: fields.<id> (ou `label`), opções: opt.<código>, seções: sections.<s>, subtítulos: subs.<s>.
// - `other: true` acrescenta um campo de texto "Especifique" salvo em data.<id>Other.
// ---------------------------------------------------------------------------
const multi = (id, opts, extra = {}) => ({ id, type: 'multi', opts, ...extra });
const single = (id, opts, extra = {}) => ({ id, type: 'single', opts, ...extra });
const text = (id, extra = {}) => ({ id, type: 'text', ...extra });
const area = (id, extra = {}) => ({ id, type: 'area', ...extra });
const num = (id, extra = {}) => ({ id, type: 'number', ...extra });
const row = (...fields) => ({ row: fields });
const sub = (key) => ({ sub: key });

const YES_NO = ['yes', 'no'];
const SIDES = ['right', 'left', 'bilateral'];

export const STAGES = [
  { id: 'patient', blocks: [{ section: 'personal', fields: [
    text('name', { path: 'identity.name', label: 'patient.name', placeholder: 'patient.namePlaceholder', help: 'patient.nameHelp', required: true, autocomplete: 'off' }),
    row(
      { id: 'birthDate', type: 'date', path: 'identity.birthDate' },
      num('age', { path: 'identity.age', label: 'patient.age', unit: 'common.yearsUnit', max: 130, inputmode: 'numeric' }),
    ),
    single('sex', ['female', 'male'], { path: 'identity.sex' }),
    row(text('profession', { path: 'identity.profession' }), { id: 'contact', type: 'phone', path: 'identity.contact', countryPath: 'identity.contactCountry' }),
    row(
      { id: 'date', type: 'date', path: 'identity.date', label: 'patient.date' },
      text('professional', { path: 'identity.professional', label: 'patient.professional', placeholder: 'patient.professionalPlaceholder' }),
    ),
  ] }] },
  { id: 'complaint', blocks: [
    { section: 'complaint', fields: [
      multi('complaint', ['dizziness', 'vertigo', 'imbalance', 'gaitInstability', 'nausea', 'tinnitus', 'other'], { other: true, bare: true }),
    ] },
    { section: 'hda', fields: [
      row(single('onset', ['sudden', 'progressive']), single('frequency', ['daily', 'weekly', 'sporadic'])),
      multi('crisisDuration', ['seconds', 'minutes', 'hours', 'days']),
      multi('triggers', ['positionChange', 'turningInBed', 'lookingUp', 'fastMovements', 'busyEnvironments', 'other'], { other: true }),
      text('relief'),
      area('symptomNotes'),
    ] },
  ] },
  { id: 'history', blocks: [
    { section: 'history', fields: [
      multi('history', ['hypertension', 'diabetes', 'migraine', 'anxiety', 'depression', 'neckProblems', 'fallHistory', 'other'], { other: true, bare: true }),
      area('medications'),
    ] },
    { section: 'symptoms', fields: [
      { id: 'intensity', type: 'scale', max: 10 },
      multi('associated', ['nausea', 'vomiting', 'sweating', 'pallor']),
      row(single('oscillopsia', YES_NO), single('fallSensation', YES_NO)),
    ] },
  ] },
  { id: 'balance', blocks: [{ section: 'balance', fields: [
    sub('static'),
    row(single('staticResult', ['normal', 'altered']), single('staticSide', SIDES)),
    multi('staticTests', ['romberg', 'rombergSensitized', 'singleLeg']),
    text('staticNotes'),
    sub('dynamic'),
    multi('gait', ['normalGait', 'deviatedGait', 'wideBase', 'instability']),
    multi('dynamicTests', ['tandemGait', 'headTurnGait']),
    text('dynamicNotes'),
  ] }] },
  { id: 'vestibular', blocks: [{ section: 'vestibular', fields: [
    sub('positional'),
    multi('positionalTests', ['dixRight', 'dixLeft'], { bare: true }),
    text('dixResult'),
    multi('rollTest', ['roll']),
    text('rollResult'),
    sub('nystagmus'),
    single('nystagmus', ['absent', 'present'], { bare: true }),
    multi('nystagmusType', ['horizontal', 'vertical', 'torsional']),
    text('nystagmusDuration'),
    sub('vor'),
    single('vor', ['normal', 'altered'], { bare: true }),
    multi('vorTests', ['headImpulse', 'gazeFixation']),
    sub('hypothesis'),
    multi('hypothesis', ['bppvPosterior', 'bppvHorizontal', 'unilateralHypo', 'bilateralHypo', 'cervicogenic', 'central', 'other'], { other: true, bare: true }),
  ] }] },
  { id: 'cervical', blocks: [{ section: 'cervical', fields: [
    single('neckPain', YES_NO),
    row(single('rom', ['normal', 'reduced']), single('romSide', SIDES)),
    multi('affectedMovements', ['flexion', 'extension', 'rotationRight', 'rotationLeft', 'lateralFlexionRight', 'lateralFlexionLeft']),
    multi('cervicalTests', ['cfrt', 'other'], { other: true }),
    text('cervicalNotes'),
  ] }] },
  { id: 'functional', blocks: [{ section: 'functional', fields: [
    multi('functional', ['dailyDifficulty', 'fearOfFalling', 'avoidsMovement'], { bare: true }),
    sub('scales'),
    row(
      num('dhi', { max: 100, suffix: '/100', inputmode: 'numeric' }),
      num('berg', { max: 56, suffix: '/56', inputmode: 'numeric' }),
      num('tug', { step: 0.1, unit: 'common.secondsUnit', inputmode: 'decimal' }),
    ),
    area('functionalNotes'),
  ] }] },
  { id: 'plan', blocks: [
    { section: 'diagnosis', fields: [area('diagnosis', { bare: true })] },
    { section: 'treatment', fields: [
      multi('treatment', ['repositioning', 'habituation', 'adaptation', 'balanceTraining', 'gaitTraining', 'homeGuidance', 'manualTherapy', 'other'], { other: true, bare: true }),
    ] },
    { section: 'goals', fields: [area('goalShort'), area('goalMid'), area('goalLong')] },
    { section: 'notes', fields: [area('generalNotes', { bare: true })] },
  ] },
];

const STAGE_IDS = [...STAGES.map((s) => s.id), 'review'];
export const stages = STAGE_IDS.map((id) => ({
  id,
  get label() { return t(`stages.${id}`); },
}));

/** Todos os campos de resposta (sem linhas e subtítulos), em ordem. */
export const flatFields = (fields) => fields.flatMap((f) => (f.row ? f.row : f.sub ? [] : [f]));
export const stageFields = (stage) => stage.blocks.flatMap((b) => flatFields(b.fields));
export const ALL_FIELDS = STAGES.flatMap(stageFields);
export const fieldById = (id) => ALL_FIELDS.find((f) => f.id === id);
export const pathOf = (f) => f.path || `data.${f.id}`;
export const otherPath = (f) => `data.${f.id}Other`;
export const fieldLabel = (f) => t(f.label || `fields.${f.id}`);
export const optionLabel = (code) => t(`opt.${code}`);

export function createInitialState() {
  const now = new Date().toISOString();
  const data = {};
  for (const f of ALL_FIELDS) {
    if (f.path) continue;
    data[f.id] = f.type === 'multi' ? [] : '';
    if (f.other) data[`${f.id}Other`] = '';
  }
  return {
    version: 1,
    meta: { id: newId(), driveFileId: '', createdAt: now, updatedAt: now },
    identity: { name: '', birthDate: '', age: '', sex: '', profession: '', contactCountry: DEFAULT_COUNTRY, contact: '', date: localToday(), professional: '' },
    data,
    completedStages: [],
  };
}

/** Data de hoje no fuso do aparelho (AAAA-MM-DD). */
export function localToday(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Idade em anos completos na data de referência (ambas AAAA-MM-DD). '' se não der para calcular. */
export function ageAt(birth, ref = localToday()) {
  const re = /^(\d{4})-(\d{2})-(\d{2})$/;
  const b = re.exec(birth || ''); const r = re.exec(ref || '');
  if (!b || !r) return '';
  let age = Number(r[1]) - Number(b[1]);
  if (Number(r[2]) < Number(b[2]) || (r[2] === b[2] && Number(r[3]) < Number(b[3]))) age -= 1;
  return age >= 0 && age < 130 ? age : '';
}

export function getAtPath(object, path) {
  return path.split('.').reduce((value, key) => value == null ? undefined : value[key], object);
}

export function setAtPath(object, path, value) {
  const keys = path.split('.');
  let current = object;
  for (const key of keys.slice(0, -1)) {
    if (current[key] == null || typeof current[key] !== 'object') current[key] = {};
    current = current[key];
  }
  current[keys.at(-1)] = value;
  return object;
}

export function nonEmpty(value) {
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined && String(value).trim() !== '';
}
const answered = (state, f) => nonEmpty(getAtPath(state, pathOf(f)));

export function getProgress(state) {
  const checks = ALL_FIELDS.map((f) => answered(state, f));
  const done = checks.filter(Boolean).length;
  return { answered: done, total: checks.length, percent: Math.round(done / checks.length * 100) };
}

export function stageDone(state, id) {
  if (id === 'review') return false;
  if (id === 'patient') return ['identity.name', 'identity.age', 'identity.date'].every((p) => nonEmpty(getAtPath(state, p)));
  const stage = STAGES.find((s) => s.id === id);
  return !!stage && stageFields(stage).some((f) => answered(state, f));
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Mescla uma ficha salva (local ou do Drive) sobre o modelo vazio, sem perder campos novos. */
export function normalizeState(saved) {
  const base = createInitialState();
  if (!isPlainObject(saved) || saved.version !== 1) return base;
  const merge = (target, source) => {
    for (const [key, value] of Object.entries(source)) {
      if (isPlainObject(value) && isPlainObject(target[key])) merge(target[key], value);
      else if (value !== undefined) target[key] = value;
    }
    return target;
  };
  const merged = merge(base, saved);
  if (!merged.meta.id) merged.meta.id = newId();
  return merged;
}

/** Nome legível do arquivo no Drive: "Maria da Silva — 2026-12-15.json". */
export function fileNameFor(state) {
  const name = String(state.identity.name || 'Paciente sem nome').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const date = state.identity.date || state.meta.createdAt.slice(0, 10);
  return `${name} — ${date}.json`;
}

/** Sufixo de um campo numérico ("/100", "segundos", "anos"). */
export const fieldSuffix = (f) => f.suffix || (f.unit ? t(f.unit) : '');

/** Resposta de um campo em texto, no idioma atual. '' quando não respondido. */
export function answerText(state, f) {
  const value = getAtPath(state, pathOf(f));
  const other = f.other ? String(getAtPath(state, otherPath(f)) || '').trim() : '';
  if (f.type === 'multi') {
    const list = Array.isArray(value) ? value : [];
    const parts = list.map((code) => (code === 'other' && other ? `${optionLabel(code)}: ${other}` : optionLabel(code)));
    if (other && !list.includes('other')) parts.push(other);
    return parts.join(', ');
  }
  if (!nonEmpty(value)) return '';
  if (f.type === 'single') return optionLabel(value);
  if (f.type === 'scale') return `${formatNumber(value)}/${f.max}`;
  if (f.type === 'date') return formatDate(value);
  if (f.type === 'phone') return phoneText(getAtPath(state, f.countryPath), value);
  if (f.type === 'number') {
    const suffix = fieldSuffix(f);
    return suffix.startsWith('/') ? `${formatNumber(value)}${suffix}` : `${formatNumber(value)} ${suffix}`.trim();
  }
  return String(value).trim();
}
