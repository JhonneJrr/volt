import { expect, test } from 'playwright/test';
import { mensagemPortaErrada, podeEntrar, podeEntrarComEspaco } from '../src/lib/modo';

test('cada conta entra pela sua porta', () => {
  expect(podeEntrar('pessoal', 'pessoal')).toBe(true);
  expect(podeEntrar('empresa', 'trabalho')).toBe(true);
});

test('a porta errada é recusada nos dois sentidos', () => {
  expect(podeEntrar('pessoal', 'trabalho')).toBe(false);
  expect(podeEntrar('empresa', 'pessoal')).toBe(false);
});

// ── C1 (revisão da migration 0033): `podeEntrarComEspaco` ───────────────────
// A 0033 promove quem CRIA uma empresa para `tipo_conta = 'trabalho'` —
// inclusive quem já era 'pessoal' e criou uma empresa ADICIONAL (o diálogo de
// Ajustes). Sem esta função, essa conta — que continua tendo espaço pessoal
// de verdade — seria expulsa da própria porta pessoal. A pergunta certa
// nunca foi "o flag diz pessoal?", é "esta conta TEM espaço pessoal?".

test('C1: os dois casos comuns são idênticos a podeEntrar (não precisam de espaço)', () => {
  expect(podeEntrarComEspaco('pessoal', 'pessoal', null)).toBe(true);
  expect(podeEntrarComEspaco('pessoal', 'pessoal', false)).toBe(true); // nem olha pro 3º argumento
  expect(podeEntrarComEspaco('empresa', 'trabalho', null)).toBe(true);
  expect(podeEntrarComEspaco('empresa', 'trabalho', false)).toBe(true);
});

test('C1: a porta de EMPRESA não ganha exceção nenhuma — continua só tipo_conta', () => {
  expect(podeEntrarComEspaco('empresa', 'pessoal', true)).toBe(false);
  expect(podeEntrarComEspaco('empresa', 'pessoal', null)).toBe(false);
});

test('C1: conta "trabalho" promovida que TEM espaço pessoal entra na porta pessoal mesmo assim', () => {
  expect(podeEntrarComEspaco('pessoal', 'trabalho', true)).toBe(true);
});

test('C1: conta "trabalho" pura (nunca teve espaço pessoal) continua expulsa da porta pessoal', () => {
  expect(podeEntrarComEspaco('pessoal', 'trabalho', false)).toBe(false);
});

test('C1: incerto (consulta de espacos ainda carregando ou falhou) é FAIL-OPEN — mesma filosofia da porta', () => {
  expect(podeEntrarComEspaco('pessoal', 'trabalho', null)).toBe(true);
});

// ── A mensagem que a porta errada mostra no login ───────────────────────────
// `mensagemPortaErrada` recebe o modo ERRADO (a porta em que a pessoa está) e
// aponta para a outra — é só texto (ver o cabeçalho de `podeEntrar`).

test('modo pessoal (conta é de empresa) aponta para a porta de empresa', () => {
  const msg = mensagemPortaErrada('pessoal');
  expect(msg).toContain('empresa');
  expect(msg).toContain('https://volt-empresa.vercel.app');
});

test('modo empresa (conta é pessoal) aponta para a porta pessoal', () => {
  const msg = mensagemPortaErrada('empresa');
  expect(msg).toContain('pessoal');
  expect(msg).toContain('https://gastoss-pi.vercel.app');
});
