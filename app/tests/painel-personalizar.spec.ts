/**
 * Personalizar (spec 5.5, 8.6; D7, D8): as puras do rascunho, os anuncios em
 * pt-BR, e os controles renderizados em Node. Sem simular arrasto (regra 02/09).
 */
import { createElement, createRef } from 'react';
import { expect, test } from 'playwright/test';
import {
  arrastarPara,
  esconder,
  focoDepoisDeEsconder,
  mensagemDoArrasto,
  moverVisivel,
  posicaoVisivel,
  trazerDeVolta,
  visiveisDe,
} from '../src/features/empresa/components/painel/personalizar';
import { BarraDoPersonalizar } from '../src/features/empresa/components/painel/BarraDoPersonalizar';
import { ControlesDoBloco } from '../src/features/empresa/components/painel/ControlesDoBloco';
import { GavetaDeEscondidos } from '../src/features/empresa/components/painel/GavetaDeEscondidos';
import type { RascunhoDeOrdem } from '../src/features/empresa/components/painel/registroDeBlocos';
import { renderizar } from './helpers/renderizar';

const R: RascunhoDeOrdem = { ordem: ['resultado_caixa', 'caixa', 'resultado', 'comercial', 'vendas'], escondidos: ['resultado'] };

test('5.5: mover pula o escondido e nao passa das pontas', () => {
  expect(moverVisivel(R, 'comercial', -1).ordem).toEqual(['resultado_caixa', 'comercial', 'resultado', 'caixa', 'vendas']);
  expect(moverVisivel(R, 'resultado_caixa', -1)).toEqual(R);
  expect(moverVisivel(R, 'vendas', 1)).toEqual(R);
  // ANCORA: os visiveis sao os quatro sem o escondido.
  expect(visiveisDe(R)).toEqual(['resultado_caixa', 'caixa', 'comercial', 'vendas']);
});

test('5.5: arrastar poe o ativo na posicao do alvo; esconder e trazer de volta mexem so no escondidos', () => {
  expect(arrastarPara(R, 'vendas', 'caixa').ordem).toEqual(['resultado_caixa', 'vendas', 'caixa', 'resultado', 'comercial']);
  expect(esconder(R, 'vendas').escondidos).toEqual(['resultado', 'vendas']);
  expect(esconder(R, 'resultado')).toEqual(R);
  expect(trazerDeVolta(R, 'resultado').escondidos).toEqual([]);
  expect(trazerDeVolta(R, 'resultado').ordem).toEqual(R.ordem);
});

test('8.6: a posicao conta os visiveis; o foco depois de esconder vai ao proximo, ou ao anterior no ultimo', () => {
  expect(posicaoVisivel(R, 'comercial')).toEqual({ posicao: 3, total: 4 });
  const visiveis = visiveisDe(R);
  expect(focoDepoisDeEsconder(visiveis, 'caixa')).toBe('comercial');
  expect(focoDepoisDeEsconder(visiveis, 'vendas')).toBe('comercial');
  expect(focoDepoisDeEsconder(['caixa'], 'caixa')).toBeNull();
});

test('8.6: os anuncios do arrasto em pt-BR, literais da spec', () => {
  expect(mensagemDoArrasto('pegou', 'Vendas', 5, 11)).toBe('Bloco Vendas pego. Posição 5 de 11.');
  expect(mensagemDoArrasto('moveu', 'Vendas', 4, 11)).toBe('Bloco Vendas movido para a posição 4 de 11.');
  expect(mensagemDoArrasto('soltou', 'Vendas', 4, 11)).toBe('Bloco Vendas solto na posição 4 de 11.');
  expect(mensagemDoArrasto('cancelou', 'Vendas', 5, 11)).toBe('Movimento cancelado. Bloco Vendas voltou para a posição 5 de 11.');
});

test('8.6: os controles -- nomes com o bloco, subir desabilitado no primeiro, alvos de 44 px', () => {
  const html = renderizar(createElement(ControlesDoBloco, {
    titulo: 'Vendas', primeiro: true, ultimo: false, aoSubir: () => undefined, aoDescer: () => undefined, aoEsconder: () => undefined,
  }));
  expect(html).toContain('aria-label="Arrastar Vendas"');
  expect(html).toMatch(/<button[^>]*aria-label="Mover Vendas para cima"[^>]*disabled=""/);
  expect(html).toContain('aria-label="Mover Vendas para baixo"');
  expect(html).toContain('aria-label="Esconder Vendas"');
  expect(html.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(4);
});

test('5.5/9.5: a barra do modo e a gaveta -- Trazer de volta so dentro do modo', () => {
  const barra = renderizar(createElement(BarraDoPersonalizar, {
    refDoTitulo: createRef<HTMLHeadingElement>(), aoRestaurar: () => undefined, aoCancelar: () => undefined, aoConcluir: () => undefined,
  }));
  expect(barra).toMatch(/<h2[^>]*id="t-personalizar"[^>]*tabindex="-1"/);
  for (const r of ['Restaurar padrão', 'Cancelar', 'Concluir']) expect(barra).toContain(r);
  const noModo = renderizar(createElement(GavetaDeEscondidos, { escondidos: [{ id: 'vendas', titulo: 'Vendas' }], aoTrazerDeVolta: () => undefined }));
  expect(noModo).toContain('aria-label="Trazer de volta Vendas"');
  const foraDoModo = renderizar(createElement(GavetaDeEscondidos, { escondidos: [{ id: 'vendas', titulo: 'Vendas' }] }));
  // ANCORA: fora do modo, a gaveta diz onde o bloco foi, sem botao.
  expect(foraDoModo).toContain('data-gaveta-de-escondidos');
  expect(foraDoModo).toContain('Vendas');
  expect(foraDoModo).not.toContain('Trazer de volta');
  expect(renderizar(createElement(GavetaDeEscondidos, { escondidos: [] }))).toBe('');
});
