import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from '../src/core.js';

// print.js importa platform.js, que usa @capacitor/core; em Node só precisamos do HTML.
const { buildPrintDocument } = await import('../src/print.js');

test('ficha impressa traz as 13 seções, as respostas e as assinaturas', () => {
  const s = createInitialState();
  s.identity.name = 'Paciente Teste';
  s.identity.date = '2026-12-15';
  s.identity.sex = 'female';
  s.data.complaint = ['vertigo'];
  s.data.positionalTests = ['dixRight'];
  s.data.berg = 48;
  s.data.treatment = ['repositioning'];
  const html = buildPrintDocument(s);
  for (const text of ['Paciente Teste', '15/12/2026', 'Feminino', 'Vertigem', 'Dix-Hallpike direito', '48/56', 'Manobras de reposicionamento',
    '1. Dados pessoais', '7. Avaliação vestibular', '13. Observações gerais', 'Assinatura e carimbo do profissional']) {
    assert.ok(html.includes(text), `faltou: ${text}`);
  }
});

test('ficha impressa escapa HTML digitado nos campos', () => {
  const s = createInitialState();
  s.identity.name = '<img src=x onerror=alert(1)>';
  s.data.diagnosis = '<script>x</script>';
  const html = buildPrintDocument(s);
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<script>x'));
  assert.ok(html.includes('&lt;img src=x'));
});
