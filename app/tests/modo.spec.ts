import { expect, test } from 'playwright/test';
import { modoPorHostname } from '../src/lib/modo';

test('hostname de empresa devolve empresa', () => {
  expect(modoPorHostname('volt-empresa.vercel.app')).toBe('empresa');
  expect(modoPorHostname('empresa.volt.app.br')).toBe('empresa');
});

test('qualquer outro hostname devolve pessoal — o padrão é o app que já existe', () => {
  expect(modoPorHostname('gastoss-pi.vercel.app')).toBe('pessoal');
  expect(modoPorHostname('localhost')).toBe('pessoal');
  expect(modoPorHostname('')).toBe('pessoal');
});

test('o forçado vence, e é como o desenvolvimento local alcança a porta de empresa', () => {
  expect(modoPorHostname('localhost', 'empresa')).toBe('empresa');
  expect(modoPorHostname('volt-empresa.vercel.app', 'pessoal')).toBe('pessoal');
});

test('forçado inválido é ignorado, não vira empresa por acidente', () => {
  expect(modoPorHostname('localhost', 'EMPRESAS')).toBe('pessoal');
  expect(modoPorHostname('localhost', '')).toBe('pessoal');
});
