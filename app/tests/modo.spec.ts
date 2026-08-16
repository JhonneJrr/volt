import { expect, test } from 'playwright/test';
import { modoPorHostname, modoAtual } from '../src/lib/modo';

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

test('[Cobertura 1] hostname parecido continua pessoal — casos adversariais', () => {
  // Hostnames que contêm marcas mas não são exatos — devem ser pessoal
  expect(modoPorHostname('notempresa.volt.app.br')).toBe('pessoal');
  expect(modoPorHostname('minha-empresa.io')).toBe('pessoal');
  expect(modoPorHostname('sobre-empresa.volt.app.br')).toBe('pessoal');
  expect(modoPorHostname('empresa.attacker.com')).toBe('pessoal');
});

test('[Cobertura 1] preview da Vercel do projeto empresa cai em empresa', () => {
  expect(modoPorHostname('volt-empresa-git-main-jhonne.vercel.app')).toBe('empresa');
  expect(modoPorHostname('volt-empresa-feat-xyz.vercel.app')).toBe('empresa');
  expect(modoPorHostname('volt-empresa-123.vercel.app')).toBe('empresa');
});

test('[Cobertura 1] hostname em MAIÚSCULAS é normalizado e funciona', () => {
  expect(modoPorHostname('VOLT-EMPRESA.VERCEL.APP')).toBe('empresa');
  expect(modoPorHostname('EMPRESA.VOLT.APP.BR')).toBe('empresa');
  expect(modoPorHostname('VOLT-EMPRESA-GIT-MAIN.VERCEL.APP')).toBe('empresa');
});

test('[Cobertura 2] modoAtual sem window devolve pessoal', () => {
  // Ambiente de teste Node puro — window não existe
  expect(modoAtual()).toBe('pessoal');
});

test('[Cobertura 2] modoAtual com window simulado', () => {
  // Montar window mínimo com location.hostname
  const originalWindow = (globalThis as any).window;
  try {
    (globalThis as any).window = {
      location: {
        hostname: 'volt-empresa.vercel.app',
      },
    };
    expect(modoAtual()).toBe('empresa');

    // Testar com hostname pessoal
    (globalThis as any).window.location.hostname = 'localhost';
    expect(modoAtual()).toBe('pessoal');
  } finally {
    // Limpar
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  }
});
