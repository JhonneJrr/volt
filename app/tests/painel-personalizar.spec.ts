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
 *
 * Fix round 2 (re-revisao Codex): o tripwire do achado 2 procurava os
 * tokens no ARQUIVO INTEIRO -- `ItemOrdenavel` podia voltar a aplicar
 * `transition` direto, ou o `.map` podia sair de dentro do
 * `<AnimatePresence>`, que o teste continuava verde. As tres provas abaixo
 * prendem cada uma ao PONTO DE USO (o atributo, a ordem textual
 * abre-antes/fecha-depois), cada uma com ancora positiva (casa o trecho
 * certo) e negativa (recusa um trecho-isca com o defeito exato).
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

/** O bloco `return (` até o fim do arquivo -- onde o JSX de fato vive. */
function retornoJsx(codigo: string): string {
  const i = codigo.indexOf('return (');
  if (i < 0) throw new Error('sem "return (" -- o arquivo mudou de forma');
  return codigo.slice(i);
}

/**
 * (a) `ItemOrdenavel.tsx`: o `style` usa o RETORNO de `estiloDoOrdenavel(`,
 * e a `transition` crua do `useSortable` NÃO aparece em outro lugar do JSX
 * (a regressao exata do achado 1: voltar a escrever `transition,` direto).
 */
const STYLE_USA_ESTILO_DO_ORDENAVEL = /style=\{\{\s*\.\.\.estiloDoOrdenavel\(/;
function soUsaTransitionDentroDoEstiloDoOrdenavel(retorno: string): boolean {
  if (!STYLE_USA_ESTILO_DO_ORDENAVEL.test(retorno)) return false;
  const semAChamada = retorno.replace(/estiloDoOrdenavel\([^)]*\)/, '');
  return !/\btransition\b/.test(semAChamada);
}

/**
 * (b)/(c): o item usa o `layoutId` compartilhado -- aceita a forma real
 * (gated por `menos`, ex.: `layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(id)}`)
 * sem se contentar com QUALQUER `chaveDeApresentacaoDoBloco(` solta no
 * arquivo (o achado do round 2): a chamada tem de estar dentro do valor do
 * PRÓPRIO atributo `layoutId={...}`.
 */
const LAYOUT_ID_USA_CHAVE_COMPARTILHADA = /layoutId=\{[^}]*chaveDeApresentacaoDoBloco\(/;

/**
 * (b) `ListaDeBlocos.tsx`: o `.map` dos visíveis está DENTRO do
 * `<AnimatePresence` -- a abertura vem textualmente antes do `.map(` e o
 * `</AnimatePresence>` depois. Prova a regressao exata do achado 2: o
 * `<AnimatePresence>` sair do arquivo, ou o `.map` ser puxado para fora dele.
 *
 * ONDA FINAL (achado do controlador, item 8/9 do ledger, parked na Task 21):
 * `.map(` sozinho aceita QUALQUER `.map` que caia dentro das tags -- um
 * `.map` inócuo de outra lista bastava para o tripwire passar mesmo com o
 * `visiveis.map(` de verdade puxado para FORA. Exige o `.map` de `visiveis`
 * por nome.
 */
function mapDentroDeAnimatePresence(codigo: string): boolean {
  const abre = codigo.indexOf('<AnimatePresence');
  if (abre < 0) return false;
  const doMap = codigo.indexOf('visiveis.map(', abre);
  if (doMap < 0) return false;
  const fecha = codigo.indexOf('</AnimatePresence>', doMap);
  return fecha > doMap;
}

test('fix round 2 (a), tripwire preso ao ponto de uso: ItemOrdenavel so usa a transicao crua DENTRO de estiloDoOrdenavel(', () => {
  // ANCORA POSITIVA: o trecho certo casa.
  const certo = 'return (\n  <div style={{\n    ...estiloDoOrdenavel(transform, transition, menos),\n    zIndex: 1,\n  }} />\n);';
  expect(soUsaTransitionDentroDoEstiloDoOrdenavel(certo)).toBe(true);
  // ANCORA NEGATIVA 1: a regressao exata do achado 1 -- `transition` direto, sem a pura.
  const iscaSemAPura = 'return (\n  <div style={{ transform: t, transition, zIndex: 1 }} />\n);';
  expect(soUsaTransitionDentroDoEstiloDoOrdenavel(iscaSemAPura)).toBe(false);
  // ANCORA NEGATIVA 2: usa a pura, mas AINDA aplica `transition` em outro
  // canto do JSX -- e o que o round 2 apontou que o tripwire antigo deixava passar.
  const iscaComVazamento = 'return (\n  <div style={{ ...estiloDoOrdenavel(transform, transition, menos) }} data-x={transition} />\n);';
  expect(soUsaTransitionDentroDoEstiloDoOrdenavel(iscaComVazamento)).toBe(false);
  // O ARQUIVO REAL.
  const item = readFileSync(join(PASTA_PAINEL, 'ItemOrdenavel.tsx'), 'utf8');
  expect(soUsaTransitionDentroDoEstiloDoOrdenavel(retornoJsx(item))).toBe(true);
});

test('fix round 2 (b), tripwire preso ao ponto de uso: ListaDeBlocos -- o .map dos visiveis fica DENTRO do AnimatePresence, e o item usa o layoutId compartilhado', () => {
  // ANCORA POSITIVA.
  const certo = '<AnimatePresence initial={false}>\n{visiveis.map((id) => (\n  <m.div layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(id)} />\n))}\n</AnimatePresence>';
  expect(mapDentroDeAnimatePresence(certo)).toBe(true);
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(certo)).toBe(true);
  // ANCORA NEGATIVA 1: a regressao exata do achado 2 -- o .map puxado para
  // FORA do AnimatePresence (que sobra vazio, sem presenca de saida real).
  const iscaMapForaDoAnimatePresence = '{visiveis.map((id) => (\n  <m.div layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(id)} />\n))}\n<AnimatePresence initial={false}></AnimatePresence>';
  expect(mapDentroDeAnimatePresence(iscaMapForaDoAnimatePresence)).toBe(false);
  // ANCORA NEGATIVA 3 (onda final, achado do controlador): um `.map` INOCUO
  // de outra lista cai DENTRO do `<AnimatePresence>`, mas o `visiveis.map(`
  // de verdade foi puxado pra FORA -- a regressao exata que o tripwire
  // generico ('.map(' sem nome) deixava passar (Task 21, parked).
  const iscaMapInocuoDentroVisiveisFora =
    '<AnimatePresence initial={false}>\n{outros.map((x) => x)}\n</AnimatePresence>\n{visiveis.map((id) => (\n  <m.div layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(id)} />\n))}';
  expect(mapDentroDeAnimatePresence(iscaMapInocuoDentroVisiveisFora)).toBe(false);
  // ANCORA NEGATIVA 2: layoutId com uma chave FIXA, nao a pura compartilhada.
  const iscaLayoutIdFixo = '<AnimatePresence>{visiveis.map((id) => (\n  <m.div layoutId="chave-fixa-sem-a-pura" />\n))}</AnimatePresence>';
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(iscaLayoutIdFixo)).toBe(false);
  // O ARQUIVO REAL.
  const lista = readFileSync(join(PASTA_PAINEL, 'ListaDeBlocos.tsx'), 'utf8');
  expect(mapDentroDeAnimatePresence(lista)).toBe(true);
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(lista)).toBe(true);
});

test('fix round 2 (c), tripwire preso ao ponto de uso: GavetaDeEscondidos -- o item usa o layoutId compartilhado', () => {
  // As mesmas ancoras positiva/negativa de (b) valem para a mesma regex --
  // reafirmadas aqui contra o conteudo desta gaveta.
  const certo = '<m.li layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(b.id)} />';
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(certo)).toBe(true);
  const iscaLayoutIdFixo = '<m.li layoutId="chave-fixa-sem-a-pura" />';
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(iscaLayoutIdFixo)).toBe(false);
  // O ARQUIVO REAL.
  const gaveta = readFileSync(join(PASTA_PAINEL, 'GavetaDeEscondidos.tsx'), 'utf8');
  expect(LAYOUT_ID_USA_CHAVE_COMPARTILHADA.test(gaveta)).toBe(true);
});
