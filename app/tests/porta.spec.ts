import { expect, test } from 'playwright/test';
import { mensagemPortaErrada, podeEntrar } from '../src/lib/modo';

test('cada conta entra pela sua porta', () => {
  expect(podeEntrar('pessoal', 'pessoal')).toBe(true);
  expect(podeEntrar('empresa', 'trabalho')).toBe(true);
});

test('a porta errada é recusada nos dois sentidos', () => {
  expect(podeEntrar('pessoal', 'trabalho')).toBe(false);
  expect(podeEntrar('empresa', 'pessoal')).toBe(false);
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
