/**
 * Personalizar (spec 5.5, 8.6; D7, D8): as puras do rascunho, os anuncios em
 * pt-BR, e os controles renderizados em Node. Sem simular arrasto (regra 02/09).
 *
 * Fix round 1 (revisao Codex, 2 achados importantes):
 * - achado 1 (a11y/motion): `estiloDoOrdenavel` decide a transicao do
 *   dnd-kit fora do componente -- com menos movimento ela cai, o
 *   deslocamento fica.
 * - achado 2 (motion D9/8.3): tripwire provando, SEM simular DOM, que
 *   `ListaDeBlocos` usa presenca de saida (`AnimatePresence`) e que ela e a
 *   `GavetaDeEscondidos` compartilham a MESMA chave de `layoutId`
 *   (`chaveDeApresentacaoDoBloco`) -- a base do bloco "encolher para dentro
 *   da gaveta" e do caminho inverso.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, createRef } from 'react';
import { expect, test } from 'playwright/test';
import {
  arrastarPara,
  chaveDeApresentacaoDoBloco,
  esconder,
  estiloDoOrdenavel,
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

const PASTA_PAINEL = join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel');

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

test('fix round 1, achado 1 (a11y/motion): estiloDoOrdenavel desliga a transicao com menos movimento, mas mantem o deslocamento', () => {
  const t = { x: 12, y: -4 };
  expect(estiloDoOrdenavel(t, 'transform 200ms', false)).toEqual({ transform: 'translate3d(12px, -4px, 0)', transition: 'transform 200ms' });
  // ANCORA: com menos movimento o BLOCO NAO FICA PARADO -- o deslocamento
  // (a posicao) continua, so a transicao animada de 200ms cai.
  expect(estiloDoOrdenavel(t, 'transform 200ms', true)).toEqual({ transform: 'translate3d(12px, -4px, 0)', transition: undefined });
  expect(estiloDoOrdenavel(null, undefined, false)).toEqual({ transform: undefined, transition: undefined });
});

test('fix round 1, achado 2 (motion D9/8.3): a chave de apresentacao e deterministica e distingue blocos', () => {
  expect(chaveDeApresentacaoDoBloco('vendas')).toBe(chaveDeApresentacaoDoBloco('vendas'));
  expect(chaveDeApresentacaoDoBloco('vendas')).not.toBe(chaveDeApresentacaoDoBloco('caixa'));
});

test('fix round 1, achado 2 (tripwire, sem simular DOM): a lista usa presenca de saida, e a lista e a gaveta compartilham o MESMO layoutId', () => {
  const lista = readFileSync(join(PASTA_PAINEL, 'ListaDeBlocos.tsx'), 'utf8');
  const gaveta = readFileSync(join(PASTA_PAINEL, 'GavetaDeEscondidos.tsx'), 'utf8');
  const USA_ANIMATE_PRESENCE = /\bAnimatePresence\b/;
  const USA_CHAVE_COMPARTILHADA = /chaveDeApresentacaoDoBloco\s*\(/;
  // ANCORA: as regex casam o que tem de casar, e falham quando nao ha o padrao.
  expect(USA_ANIMATE_PRESENCE.test('<AnimatePresence initial={false}>x</AnimatePresence>')).toBe(true);
  expect(USA_ANIMATE_PRESENCE.test('<div>sem presenca de saida</div>')).toBe(false);
  expect(USA_CHAVE_COMPARTILHADA.test('layoutId={chaveDeApresentacaoDoBloco(id)}')).toBe(true);
  expect(USA_CHAVE_COMPARTILHADA.test('layoutId="chave-fixa-sem-a-pura"')).toBe(false);
  // A lista tem presenca de saida (o bloco encolhendo ao esconder).
  expect(USA_ANIMATE_PRESENCE.test(lista)).toBe(true);
  // A MESMA pura decide o layoutId dos dois lados -- nunca duas strings que
  // podem divergir (o que provaria "parecido", nao "compartilhado").
  expect(USA_CHAVE_COMPARTILHADA.test(lista)).toBe(true);
  expect(USA_CHAVE_COMPARTILHADA.test(gaveta)).toBe(true);
});
