/**
 * O Recolhivel evoluido (spec 5.6; R6). Sem as props novas ele usa o
 * localStorage como antes; com `recolhido`, ignora o armazenamento. E as fases
 * da variante animada.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { Recolhivel } from '../src/components/ui/Recolhivel';
import {
  chaveDeBloco,
  faseDoRecolher,
  lerBlocoRecolhido,
  painelEscondido,
  partesDoResumo,
  recolhidoEfetivo,
} from '../src/components/ui/recolhivelEstado';
import { renderizar } from './helpers/renderizar';

function comArmazenamento(valores: Record<string, string>) {
  const antes = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => valores[k] ?? null,
    setItem: (k: string, v: string) => { valores[k] = v; },
  };
  return () => { (globalThis as { localStorage?: unknown }).localStorage = antes; };
}

test('R6: sem as props novas, o estado vem do localStorage de sempre (ancora: volt.blocos.contas.posicao)', () => {
  const restaurar = comArmazenamento({ 'volt.blocos.contas.posicao': '1' });
  try {
    expect(chaveDeBloco('contas', 'posicao')).toBe('volt.blocos.contas.posicao');
    expect(lerBlocoRecolhido('contas', 'posicao')).toBe(true);
    expect(recolhidoEfetivo(undefined, () => lerBlocoRecolhido('contas', 'posicao'))).toBe(true);
  } finally {
    restaurar();
  }
});

test('5.6: com `recolhido`, o armazenamento NEM e lido', () => {
  const lerQueExplode = () => { throw new Error('nao devia ler o armazenamento'); };
  expect(recolhidoEfetivo(true, lerQueExplode)).toBe(true);
  expect(recolhidoEfetivo(false, lerQueExplode)).toBe(false);
});

test('5.6: controlado -- recolhido=true desenha o painel escondido e o botao fechado, mesmo com o armazenamento dizendo aberto', () => {
  const restaurar = comArmazenamento({ 'volt.blocos.painel.caixa': '0' });
  try {
    const html = renderizar(createElement(Recolhivel, {
      tela: 'painel', bloco: 'caixa', idDoCabecalho: 't-caixa', cabecalho: createElement('h2', { id: 't-caixa' }, 'Caixa'),
      resumo: { estado: 'pronto', texto: 'Em contas R$ 10,00' }, recolhido: true, aoAlternar: () => undefined,
    }, createElement('p', null, 'corpo')));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/id="regiao-painel-caixa"[^>]*hidden/);
    // ANCORA: o resumo aparece (so aparece recolhido).
    expect(html).toContain('data-resumo="caixa"');
  } finally {
    restaurar();
  }
});

test('D6: as fases da variante animada -- o corpo so some DEPOIS de esmaecer', () => {
  expect(faseDoRecolher('aberto', 'recolher')).toBe('fechando');
  expect(painelEscondido('fechando')).toBe(false);
  expect(faseDoRecolher('fechando', 'terminou')).toBe('fechado');
  expect(painelEscondido('fechado')).toBe(true);
  expect(faseDoRecolher('fechado', 'expandir')).toBe('abrindo');
  expect(painelEscondido('abrindo')).toBe(false);
  expect(faseDoRecolher('abrindo', 'terminou')).toBe('aberto');
  // Clicar de novo no meio da animacao inverte na hora.
  expect(faseDoRecolher('fechando', 'expandir')).toBe('abrindo');
  expect(faseDoRecolher('aberto', 'terminou')).toBe('aberto');
});

test('9.6: a chave dentro do resumo -- partes antes, chave e depois; sem a chave no texto, nada', () => {
  expect(partesDoResumo('Saldo R$ 10,00 · entradas R$ 20,00', 'R$ 10,00')).toEqual({
    antes: 'Saldo ', chave: 'R$ 10,00', depois: ' · entradas R$ 20,00',
  });
  expect(partesDoResumo('frase do consultor', null)).toBeNull();
  expect(partesDoResumo('Saldo R$ 10,00', 'R$ 99,00')).toBeNull();
});
