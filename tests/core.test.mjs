import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState, getAtPath, setAtPath, getProgress, stageDone, normalizeState, fileNameFor,
  ALL_FIELDS, STAGES, stages, answerText, fieldById, ageAt,
} from '../src/core.js';
import { t } from '../src/i18n/index.js';

test('ficha começa vazia, com todos os campos do esquema', () => {
  const s = createInitialState();
  assert.equal(s.identity.name, '');
  assert.match(s.identity.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(s.data.complaint, []);
  assert.equal(s.data.diagnosis, '');
  assert.equal(s.data.complaintOther, '');
  assert.equal(stages.length, STAGES.length + 1);
  assert.equal(stages.at(-1).id, 'review');
});

test('ids de campo são únicos e todo rótulo e opção tem texto em pt-BR', () => {
  const ids = ALL_FIELDS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const f of ALL_FIELDS) {
    const key = f.label || `fields.${f.id}`;
    assert.notEqual(t(key), key, `sem texto: ${key}`);
    for (const o of f.opts || []) assert.notEqual(t(`opt.${o}`), `opt.${o}`, `sem texto: opt.${o}`);
  }
  for (const st of STAGES) {
    assert.notEqual(t(`stageInfo.${st.id}.title`), `stageInfo.${st.id}.title`);
    for (const b of st.blocks) {
      assert.notEqual(t(`sections.${b.section}`), `sections.${b.section}`);
      for (const f of b.fields) if (f.sub) assert.notEqual(t(`subs.${f.sub}`), `subs.${f.sub}`);
    }
  }
});

test('leitura e escrita por caminho', () => {
  const s = createInitialState();
  setAtPath(s, 'data.onset', 'sudden');
  assert.equal(getAtPath(s, 'data.onset'), 'sudden');
});

test('progresso cresce com as respostas e fica entre 0 e 100', () => {
  const s = createInitialState();
  const start = getProgress(s);
  s.identity.name = 'Paciente teste';
  s.data.complaint = ['vertigo'];
  const next = getProgress(s);
  assert.ok(next.answered > start.answered);
  assert.ok(next.percent >= 0 && next.percent <= 100);
});

test('etapas: paciente exige nome, idade e data; as outras, alguma resposta', () => {
  const s = createInitialState();
  assert.equal(stageDone(s, 'patient'), false);
  s.identity.name = 'Paciente teste'; s.identity.age = 38;
  assert.equal(stageDone(s, 'patient'), true);
  assert.equal(stageDone(s, 'vestibular'), false);
  s.data.nystagmus = 'present';
  assert.equal(stageDone(s, 'vestibular'), true);
  assert.equal(stageDone(s, 'review'), false);
});

test('respostas viram texto: múltipla com "outros", escala, número e data', () => {
  const s = createInitialState();
  s.data.complaint = ['vertigo', 'other']; s.data.complaintOther = 'cefaleia';
  s.data.intensity = '7'; s.data.dhi = 42; s.data.tug = 12.5; s.identity.birthDate = '1961-04-20';
  assert.equal(answerText(s, fieldById('complaint')), 'Vertigem, Outros: cefaleia');
  assert.equal(answerText(s, fieldById('intensity')), '7/10');
  assert.equal(answerText(s, fieldById('dhi')), '42/100');
  assert.equal(answerText(s, fieldById('tug')), '12,5 segundos');
  assert.equal(answerText(s, fieldById('birthDate')), '20/04/1961');
  assert.equal(answerText(s, fieldById('diagnosis')), '');
});

test('idade calculada pela data de nascimento', () => {
  assert.equal(ageAt('1961-04-20', '2026-12-16'), 65);
  assert.equal(ageAt('2000-12-17', '2026-12-16'), 25);
  assert.equal(ageAt('2000-12-16', '2026-12-16'), 26);
  assert.equal(ageAt('', '2026-12-16'), '');
});

test('normalizeState mantém respostas e completa campos novos', () => {
  const r = normalizeState({ version: 1, identity: { name: 'Ana' }, data: { onset: 'sudden' } });
  assert.equal(r.identity.name, 'Ana');
  assert.equal(r.data.onset, 'sudden');
  assert.deepEqual(r.data.treatment, []);
  assert.ok(r.meta.id);
  assert.equal(normalizeState({ version: 99, identity: { name: 'X' } }).identity.name, '');
  assert.equal(normalizeState(null).identity.name, '');
});

test('nome do arquivo no Drive é legível e seguro', () => {
  const s = createInitialState();
  s.identity.name = '  Maria / da: Silva ';
  s.identity.date = '2026-12-15';
  assert.equal(fileNameFor(s), 'Maria da Silva — 2026-12-15.json');
});

test('comparação de versões do aviso de atualização', async () => {
  globalThis.__APP_VERSION__ = '1.0.0';
  const { isNewer } = await import('../src/update.js').catch(() => ({}));
  if (!isNewer) return; // update.js depende de módulos do navegador
  assert.equal(isNewer('v1.0.1', '1.0.0'), true);
  assert.equal(isNewer('v1.0.0', '1.0.0'), false);
});

test('contato: país padrão Portugal (+351) e número completo na ficha', async () => {
  const { phoneText, countryList, DIAL_CODES } = await import('../src/countries.js');
  const s = createInitialState();
  assert.equal(s.identity.contactCountry, 'PT');
  assert.equal(phoneText('PT', '912 345 678'), '+351 912 345 678');
  assert.equal(phoneText('BR', '11 98765-4321'), '+55 11 98765-4321');
  assert.equal(phoneText('PT', '+44 20 7946 0000'), '+44 20 7946 0000');
  assert.equal(phoneText('PT', ''), '');
  assert.ok(Object.keys(DIAL_CODES).length >= 240);
  const list = countryList('pt-BR');
  assert.equal(list.find((c) => c.iso === 'PT').name, 'Portugal');
  assert.equal(list.find((c) => c.iso === 'PT').flag, '🇵🇹');
});
