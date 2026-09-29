/**
 * As vistas de Faturamento, Suporte, Consultor e Ultimos lancamentos (spec
 * 6.8, 6.9, 6.11, 8.4, 9.3), renderizadas em Node (D-P6).
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { VistaConsultor } from '../src/features/empresa/components/painel/vistas/VistaConsultor';
import { VistaFaturamento } from '../src/features/empresa/components/painel/vistas/VistaFaturamento';
import { VistaLancamentos } from '../src/features/empresa/components/painel/vistas/VistaLancamentos';
import { VistaSuporte } from '../src/features/empresa/components/painel/vistas/VistaSuporte';
import { MarcaDeHoje } from '../src/features/empresa/components/terminal/MarcaDeHoje';
import { modeloFaturamento, modeloLancamentos, modeloSuporte } from '../src/features/empresa/components/painel/modelosDosBlocos';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import { resumoDeFaturamentoExemplo, resumoDeSuporteExemplo } from './helpers/painelRespostas';
import { renderizar } from './helpers/renderizar';

const PRONTO = { estado: 'pronto' as const };
const base = { destino: null, recolhido: false, aoTentarDeNovo: () => undefined };
const marca = createElement(MarcaDeHoje, { hoje: '2026-09-27', mesAtivo: { ano: 2026, mes: 9 } });

test('6.8/5.4: faturamento no mes corrente -- faturado, a faturar em {mes}, atrasadas e horas com a marca HOJE', () => {
  const m = modeloFaturamento(resumoDeFaturamentoExemplo(), { ehMesCorrente: true, nomeDoMes: 'setembro' });
  const html = renderizar(createElement(VistaFaturamento, { ...base, estado: PRONTO, modelo: m, marcaDeHoje: marca }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-faturamento-faturado">${formatarCentavos(18_000_000)}</span>`);
  expect(html).toContain('A faturar em setembro');
  expect(html).toContain('Atrasadas de meses anteriores');
  expect(html).toContain(`1 · ${formatarCentavos(1_145_000)}`);
  //  B2: as horas viram o valor da linha (`11,5 h`) e o dinheiro/hora vai na nota embaixo.
  expect(html).toMatch(/data-testid="painel-faturamento-horas"[^>]*>11,5 h</);
  expect(html).toContain(formatarCentavos(1_380_000));
  expect(html).toContain('HOJE · 27/09');
});

test('R3/6.8: sem ver_contratos e sem faturar as linhas somem -- nunca "R$ 0,00"; mes passado sem atrasadas', () => {
  const r = { ...resumoDeFaturamentoExemplo(), a_faturar: null, horas: null };
  const html = renderizar(createElement(VistaFaturamento, {
    ...base, estado: PRONTO, modelo: modeloFaturamento(r, { ehMesCorrente: true, nomeDoMes: 'setembro' }), marcaDeHoje: marca,
  }));
  // ANCORA: o faturado esta la.
  expect(html).toContain('data-testid="painel-faturamento-faturado"');
  expect(html).not.toContain('A faturar em');
  expect(html).not.toContain('Horas a faturar');
  expect(html).not.toContain(formatarCentavos(0));
  const passado = renderizar(createElement(VistaFaturamento, {
    ...base, estado: PRONTO, marcaDeHoje: marca,
    modelo: modeloFaturamento(resumoDeFaturamentoExemplo(), { ehMesCorrente: false, nomeDoMes: 'agosto' }),
  }));
  expect(passado).toContain('A faturar em agosto');
  expect(passado).not.toContain('Atrasadas de meses anteriores');
});

test('D17: horas sem valor-hora aparecem SEM R$', () => {
  const r = { ...resumoDeFaturamentoExemplo(), horas: { avulsos_minutos: 600, excedente_minutos: 90, valor_cent: null } };
  const html = renderizar(createElement(VistaFaturamento, {
    ...base, estado: PRONTO, modelo: modeloFaturamento(r, { ehMesCorrente: true, nomeDoMes: 'setembro' }), marcaDeHoje: marca,
  }));
  expect(html).toMatch(/data-testid="painel-faturamento-horas"[^>]*>11,5 h</);
  expect(html).not.toContain('11,5 h ·');
});

test('6.9/8.3: suporte -- % no SLA do mes em p.p., a pilha de hoje e a linha Em risco pulsando em fase', () => {
  const html = renderizar(createElement(VistaSuporte, { ...base, estado: PRONTO, modelo: modeloSuporte(resumoDeSuporteExemplo()), marcaDeHoje: marca }));
  expect(html).toContain('<span class="sr-only" data-testid="painel-suporte-sla">90,0%</span>');
  expect(html).toContain('p.p.');
  expect(html.match(/data-segmento=/g)).toHaveLength(4);
  expect(html).toContain('data-pulso-linha="em_risco"');
  const semRisco = { ...resumoDeSuporteExemplo(), abertos: { total: 6, no_prazo: 5, em_risco: 0, estourado: 0, pausado: 1, sem_responsavel: 0 } };
  const calmo = renderizar(createElement(VistaSuporte, { ...base, estado: PRONTO, modelo: modeloSuporte(semRisco), marcaDeHoje: marca }));
  // ANCORA: a pilha existe; so o pulso some.
  expect(calmo).toContain('data-segmento=');
  expect(calmo).not.toContain('data-pulso');
});

test('R2/6.0a: suporte com mes ativo != hoje -- No prazo, Em risco, Estourado e Sem responsavel levam a marca; o lider do mes, nao', () => {
  const marcaAgosto = createElement(MarcaDeHoje, { hoje: '2026-09-27', mesAtivo: { ano: 2026, mes: 8 } });
  const html = renderizar(createElement(VistaSuporte, { ...base, estado: PRONTO, modelo: modeloSuporte(resumoDeSuporteExemplo()), marcaDeHoje: marcaAgosto }));
  // ANCORA: a marca existe, e aparece nas QUATRO linhas de hoje (No prazo, Em risco, Estourado e, com chamado sem dono, Sem responsavel).
  expect(html.match(/HOJE · 27\/09/g)).toHaveLength(4);
  // O lider (% no SLA no mes, ANTES da primeira linha de razao) nao leva a marca.
  const antesDasLinhas = html.split('painel-suporte-sla')[1]?.split('(b)')[0] ?? '';
  // ANCORA: o pedaco medido nao e vazio (tem o % e a variacao do lider).
  expect(antesDasLinhas).toContain('p.p.');
  expect(antesDasLinhas).not.toContain('HOJE');
});

test('9.3: suporte sem chamado aberto e sem resolvido -- "Nenhum chamado aberto." e o SLA "—"', () => {
  const r = { ...resumoDeSuporteExemplo(), abertos: { total: 0, no_prazo: 0, em_risco: 0, estourado: 0, pausado: 0, sem_responsavel: 0 }, mes: { resolvidos_cumprido: 0, resolvidos_com_atraso: 0 } };
  const html = renderizar(createElement(VistaSuporte, { ...base, estado: PRONTO, modelo: modeloSuporte(r), marcaDeHoje: marca }));
  expect(html).toContain('Nenhum chamado aberto.');
  expect(html).toContain('<span class="sr-only" data-testid="painel-suporte-sla">—</span>');
});

test('8.4/D11: consultor -- linha de console com os numeros realcados e os DOIS destinos', () => {
  const html = renderizar(createElement(VistaConsultor, {
    texto: 'Aluguel subiu 12,5% neste mês.', hoje: '2026-09-27', destino: '/empresa/consultor', destinoDaLeitura: '/empresa/analises',
  }));
  expect(html).toContain('[27/09]');
  expect(html).toContain('<b data-numero="true"');
  expect(html).toMatch(/<a[^>]*href="\/empresa\/consultor"[^>]*>Perguntar sobre isso/);
  expect(html).toMatch(/<a[^>]*href="\/empresa\/analises"[^>]*>Ver a leitura do mês/);
  const semInsight = renderizar(createElement(VistaConsultor, { texto: null, hoje: '2026-09-27', destino: '/empresa/consultor', destinoDaLeitura: null }));
  expect(semInsight).toContain('Pergunte ao Consultor');
  expect(semInsight).toMatch(/>Abrir o Consultor/);
  expect(semInsight).not.toContain('Ver a leitura do mês');
});

test('6.11/9.3: ultimos lancamentos -- vazio convida a lancar; com fita, o ultimo e a quantidade do mes', () => {
  const vazio = renderizar(createElement(VistaLancamentos, { ...base, estado: PRONTO, modelo: modeloLancamentos([], 0, 'setembro') }));
  expect(vazio).toContain('Nenhum lançamento em setembro.');
  expect(vazio).toMatch(/<a[^>]*href="\/empresa\/lancamentos"[^>]*>Lançar<\/a>/);
  const t = {
    id: 'x', espaco_id: 'e', criado_em: '2026-09-11T10:00:00Z', atualizado_em: '', conta_id: 'c', categoria_id: null, valor: 25.5,
    tipo: 'saida' as const, descricao: 'Papelaria', data: '2026-09-11', origem: 'manual' as const, origem_metadata: null,
    boleto_url: null, efetivada: true, criado_por: null, setor_id: null, transferencia_id: null, fornecedor_id: null,
  };
  const cheio = renderizar(createElement(VistaLancamentos, { ...base, estado: PRONTO, modelo: modeloLancamentos([t], 42, 'setembro') }));
  //  B2: sem numero-lider -- o valor do 1o item da fita e a chave (com o sinal da saida).
  expect(cheio).toContain(`data-testid="painel-ultimo-lancamento">−${formatarCentavos(2_550)}<`);
  expect(cheio).toContain('Papelaria');
  // ANCORA: a quantidade do mes (42) vive na barra de status da topbar (painel-casca.spec), nao repete aqui.
  expect(cheio).not.toContain('Lançamentos no mês');
});
