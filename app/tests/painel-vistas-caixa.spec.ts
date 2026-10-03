/**
 * As vistas do bloco 1, do Caixa e do Resultado (spec 6.2-6.4, 9.1-9.4),
 * renderizadas em Node (D-P6). Cada negativo tem ancora positiva.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { VistaCaixa } from '../src/features/empresa/components/painel/vistas/VistaCaixa';
import { VistaResultado } from '../src/features/empresa/components/painel/vistas/VistaResultado';
import { VistaResultadoCaixa } from '../src/features/empresa/components/painel/vistas/VistaResultadoCaixa';
import { modeloCaixa, modeloResultado, modeloResultadoCaixa } from '../src/features/empresa/components/painel/modelosDosBlocos';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import { fluxoExemplo, resumoDeContasExemplo, totaisExemplo } from './helpers/painelRespostas';
import { renderizar } from './helpers/renderizar';

const PRONTO = { estado: 'pronto' as const };
const CARREGANDO = { estado: 'carregando' as const };
// `verContas` só é lido por `VistaResultadoCaixa` -- `VistaCaixa`/`VistaResultado`
// ignoram a chave extra do spread (nenhuma delas a declara nas props).
const base = { destino: '/empresa/analises', recolhido: false, aoTentarDeNovo: () => undefined, verContas: true };

test('6.2: bloco 1 pronto -- saldo no texto final, recorte da variacao, projetado, acumulado e o rio', () => {
  const html = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-saldo-mes">${formatarCentavos(2_500_000)}</span>`);
  expect(html).toContain('1–27/09 vs 1–27/08');
  expect(html).toContain('Previsto no fim do mês');
  // ANCORA do rotulo antigo: ele nao existe mais, e o do lider segue "Saldo do mês" no mes corrente.
  expect(html).not.toContain('Projeção fim do mês');
  expect(html).toContain('Saldo do mês');
  expect(html).not.toContain('Previsto do mês');
  expect(html).toContain('Acumulado 2026 · jan–set');
  expect(html).toContain('Fluxo de caixa mensal');
  expect(html).toContain('data-segue-o-mes');
  // Sem o Painel enxuto, sem atalho.
  expect(html).not.toContain('>Lançar<');
});

test('fix round 2: pronto com projecao/ano null (verbo revogado na sessao, vinculo em cache ainda diz que tem) nao fica "carregando" para sempre', () => {
  // ANCORA: o resto do corpo (saldo, entradas, rio) continua normal -- o
  // teste discrimina SO as duas linhas afetadas, com o MESMO verContas/destino
  // (base) que fariam a linha aparecer se o dado tivesse vindo preenchido.
  const semProjecao = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa({ ...fluxoExemplo(), a_realizar: null }), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(semProjecao).toContain('data-testid="painel-saldo-mes"');
  expect(semProjecao).toContain('data-testid="painel-entradas-mes"');
  expect(semProjecao).not.toContain('data-testid="painel-previsto"'); // nao "carregando pra sempre": a linha some.
  const semAno = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa({ ...fluxoExemplo(), ano: null }), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(semAno).toContain('data-testid="painel-saldo-mes"');
  expect(semAno).toContain('Fluxo de caixa mensal'); // o rio (mesmo verbo) segue normal -- so o acumulado que falta.
  expect(semAno).not.toContain('data-testid="painel-acumulado-ano"');
});

test('9.1: bloco 1 carregando -- a mesma grade com esqueleto, e NENHUM "R$" fabricado', () => {
  const html = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: CARREGANDO, modelo: null, rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  // ANCORA: o esqueleto esta la (aria-busy) e o rotulo do lider tambem.
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('Saldo do mês');
  expect(html).not.toContain('R$');
  // Fix round 1 (achado do revisor): as linhas de texto gateadas por verbo
  // que o vinculo ALCANCA (aqui, ver_contas + ver_dre_analises, os dois em
  // `base`) reservam o MESMO data-testid do pronto -- nao esperam o dado
  // chegar pra nascer. ANCORA: o pronto do MESMO vinculo tem os dois
  // marcadores (prova que os seletores nao tem erro de digitacao antes de
  // cobrar a ausencia deles no `semVerbo` abaixo).
  const pronto = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  for (const marcador of ['data-testid="painel-previsto"', 'data-testid="painel-acumulado-ano"']) {
    expect(pronto).toContain(marcador); // ANCORA: existe no pronto do mesmo vinculo.
    expect(html).toContain(marcador); // e reservado igual no carregando.
  }
  // O rio nao tem testid proprio -- o esqueleto do carregando (a caixa
  // `hero-rio`, o slot do B2) e o que reserva a MESMA area que o RioFluxo ocupa no
  // pronto (nao repete a caixa: no pronto o slot ja tem o grafico real).
  expect(html).toContain('hero-rio');
  // Entrada discriminante: o MESMO carregando, mas o vinculo NAO alcanca
  // nenhum dos dois verbos -- as tres partes nao aparecem em NENHUM estado.
  const semVerbo = renderizar(createElement(VistaResultadoCaixa, {
    ...base, destino: null, verContas: false, estado: CARREGANDO, modelo: null, rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(semVerbo).not.toContain('data-testid="painel-previsto"');
  expect(semVerbo).not.toContain('data-testid="painel-acumulado-ano"');
  expect(semVerbo).not.toContain('hero-rio');
});

test('9.2: erro -- role=alert com "Tentar de novo"; 42501 diz que o cargo nao da acesso e nao oferece tentar', () => {
  const erro = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: { estado: 'erro', semAcesso: false }, modelo: null, rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(erro).toMatch(/role="alert"[^>]*>.*Não consegui carregar o resultado e o caixa do mês agora\./s);
  expect(erro).toContain('Tentar de novo');
  expect(erro).not.toContain('R$');
  const semAcesso = renderizar(createElement(VistaCaixa, {
    ...base, estado: { estado: 'erro', semAcesso: true }, modelo: null,
  }));
  expect(semAcesso).toContain('Seu cargo não dá mais acesso a Caixa.');
  expect(semAcesso).not.toContain('Tentar de novo');
});

test('9.4/6.2: sem ver_dre_analises nao ha rio nem acumulado; sem ver_contas nao ha projetado; enxuto tem Lancar', () => {
  const t = { ...fluxoExemplo(), serie: null, ano: null, a_realizar: null };
  const html = renderizar(createElement(VistaResultadoCaixa, {
    ...base, destino: null, verContas: false, estado: PRONTO, modelo: modeloResultadoCaixa(t), rotuloDoMes: 'Setembro de 2026', mostrarLancar: true,
  }));
  // ANCORA: o saldo esta la.
  expect(html).toContain('data-testid="painel-saldo-mes"');
  expect(html).not.toContain('Fluxo de caixa mensal');
  expect(html).not.toContain('Acumulado em');
  expect(html).not.toContain('Previsto no fim do mês');
  // ANCORA: o MESMO modelo, com verContas, tem a linha -- a ausencia acima e do verbo, nao do texto.
  const comContas = renderizar(createElement(VistaResultadoCaixa, {
    ...base, verContas: true, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(comContas).toContain('Previsto no fim do mês');
  expect(html).toMatch(/<a[^>]*href="\/empresa\/lancamentos"[^>]*>Lançar<\/a>/);
});

test('9.3/A5: seis meses sem movimento -- o vazio que convida a lancar, e o atalho obedece mostrarLancar', () => {
  const t = fluxoExemplo();
  const vazio = { ...t, serie: t.serie!.map((p) => ({ ...p, entradas_cent: 0, saidas_cent: 0 })) };
  // Ruling A5: com o Painel enxuto (mostrarLancar), o atalho aparece no vazio.
  const comAtalho = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(vazio), rotuloDoMes: 'Setembro de 2026', mostrarLancar: true,
  }));
  expect(comAtalho).toContain('Nenhum lançamento nestes seis meses.');
  expect(comAtalho).toMatch(/<a[^>]*href="\/empresa\/lancamentos"[^>]*>Lançar<\/a>/);
  // ANCORA: a mesma tela, sem mostrarLancar -- so o texto, sem o atalho.
  const semAtalho = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(vazio), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(semAtalho).toContain('Nenhum lançamento nestes seis meses.');
  expect(semAtalho).not.toContain('>Lançar<');
});

test('6.3/6.0a: caixa -- de hoje (sem data-segue-o-mes, sem variacao), 13 semanas, proximos com o destino da fila', () => {
  const html = renderizar(createElement(VistaCaixa, { ...base, destino: '/empresa/contas', estado: PRONTO, modelo: modeloCaixa(resumoDeContasExemplo()) }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-caixa-em-contas">${formatarCentavos(12_345_678)}</span>`);
  expect(html).toContain('positivo nas 13 semanas');
  expect(html).toMatch(/href="\/empresa\/contas\?aba=pagar#bloco-titulos"[^>]*>.*Aluguel/s);
  expect(html).not.toContain('data-segue-o-mes');
  expect(html).not.toContain('data-variacao');
  const comNegativa = { ...resumoDeContasExemplo(), projecao: { ...resumoDeContasExemplo().projecao, primeira_negativa: '2026-10-12' } };
  expect(renderizar(createElement(VistaCaixa, { ...base, estado: PRONTO, modelo: modeloCaixa(comNegativa) }))).toContain('1ª semana negativa');
  // ANCORA: a data que o banco deu (`primeira_negativa`) aparece junto do selo.
  expect(renderizar(createElement(VistaCaixa, { ...base, estado: PRONTO, modelo: modeloCaixa(comNegativa) }))).toContain('S3 · 12/10');
});

test('6.4: resultado -- margem, variacao em p.p., gasto por setor com nome e o recorte do setor', () => {
  const html = renderizar(createElement(VistaResultado, {
    ...base, destino: '/empresa/dre', estado: PRONTO, modelo: modeloResultado(totaisExemplo()),
    nomeDoSetor: (id: string | null) => (id === null ? 'Sem setor' : id === 'setor-operacoes' ? 'Operações' : 'Comercial'),
    setorDoRecorte: 'Comercial',
  }));
  expect(html).toContain('50,0%');
  expect(html).toContain('p.p.');
  expect(html).toContain('Operações');
  expect(html).toContain('Sem setor');
  expect(html).toContain('Você vê o setor Comercial');
  // Sem ver_dre_analises o bloco nao existe -- mas por_setor null (o banco nao mandou) some sem erro.
  const semSetor = renderizar(createElement(VistaResultado, {
    ...base, estado: PRONTO, modelo: modeloResultado({ ...totaisExemplo(), por_setor: null }), nomeDoSetor: () => '', setorDoRecorte: null,
  }));
  expect(semSetor).toContain('50,0%');
  expect(semSetor).not.toContain('data-testid="gasto-por-setor"');
});

test('fix round 1 (Resultado): carregando reserva a linha de gasto por setor quando o vinculo alcanca (mesmo destino do bloco)', () => {
  const nomeDoSetor = () => '';
  const carregando = renderizar(createElement(VistaResultado, {
    ...base, destino: '/empresa/dre', estado: CARREGANDO, modelo: null, nomeDoSetor, setorDoRecorte: null,
  }));
  // ANCORA: o pronto do MESMO vinculo (destino nao-nulo) mostra a secao.
  const pronto = renderizar(createElement(VistaResultado, {
    ...base, destino: '/empresa/dre', estado: PRONTO, modelo: modeloResultado(totaisExemplo()), nomeDoSetor, setorDoRecorte: null,
  }));
  expect(pronto).toContain('Gasto por setor');
  expect(carregando).toContain('Gasto por setor');
  expect(carregando).toContain('data-testid="gasto-por-setor-esqueleto"');
  // Entrada discriminante: sem destino (sem ver_dre_analises), a secao nao
  // aparece em NENHUM dos dois estados.
  const semDestino = renderizar(createElement(VistaResultado, {
    ...base, destino: null, estado: CARREGANDO, modelo: null, nomeDoSetor, setorDoRecorte: null,
  }));
  expect(semDestino).not.toContain('Gasto por setor');
});

test('M5 (0074): no mes futuro o lider e o PREVISTO e o rotulo diz "Previsto do mês"; no mes corrente segue "Saldo do mês"', () => {
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const futuro = modeloResultadoCaixa({
    ...fluxoExemplo(), competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  });
  const html = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: futuro, rotuloDoMes: 'Outubro de 2026', mostrarLancar: false,
  }));
  expect(html).toContain('Previsto do mês');
  // O numero grande e o previsto (R$ 7.000,00), nao o saldo realizado (zero).
  expect(html).toContain(`<span class="sr-only" data-testid="painel-saldo-mes">${formatarCentavos(700_000)}</span>`);
  // ANCORA: o mes corrente, do mesmo helper, nao usa o rotulo de previsto.
  const corrente = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(corrente).not.toContain('Previsto do mês');
});
