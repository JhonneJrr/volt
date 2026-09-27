/**
 * A regra de ouro (spec 5.6, 9.6; D6): o resumo recolhido contem a MESMA string
 * do numero-lider, e carregando/erro nao tem texto de numero.
 */
import { expect, test } from 'playwright/test';
import {
  chaveDoBloco,
  estadoDaFonte,
  mensagemDeErroDoBloco,
  resumoDoBloco,
  textoDoResumo,
  type DadosDoBloco,
} from '../src/features/empresa/components/painel/resumosDoPainel';
import {
  modeloCaixa,
  modeloComercial,
  modeloContratos,
  modeloFaturamento,
  modeloLancamentos,
  modeloOrcamento,
  modeloResultado,
  modeloResultadoCaixa,
  modeloSuporte,
  modeloVendas,
} from '../src/features/empresa/components/painel/modelosDosBlocos';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import {
  orcadoExemplo,
  resumoComercialExemplo,
  resumoDeContasExemplo,
  resumoDeContratosExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
  resumoDeVendasExemplo,
  totaisExemplo,
} from './helpers/painelRespostas';

const ONZE: DadosDoBloco[] = [
  { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(totaisExemplo()) },
  { bloco: 'caixa', modelo: modeloCaixa(resumoDeContasExemplo()) },
  { bloco: 'resultado', modelo: modeloResultado(totaisExemplo()) },
  { bloco: 'comercial', modelo: modeloComercial(resumoComercialExemplo()) },
  { bloco: 'vendas', modelo: modeloVendas(resumoDeVendasExemplo()) },
  { bloco: 'contratos', modelo: modeloContratos(resumoDeContratosExemplo()) },
  { bloco: 'faturamento', modelo: modeloFaturamento(resumoDeFaturamentoExemplo(), { ehMesCorrente: true, nomeDoMes: 'setembro' }) },
  { bloco: 'suporte', modelo: modeloSuporte(resumoDeSuporteExemplo()) },
  { bloco: 'orcamento', modelo: modeloOrcamento(orcadoExemplo(), 'setembro') },
  { bloco: 'consultor', texto: 'Aluguel subiu 12,5% neste mês.' },
  { bloco: 'lancamentos', modelo: modeloLancamentos([], 42, 'setembro') },
];

test('9.6: os onze -- o resumo pronto contem a chave, e a chave e a PRIMEIRA ocorrencia depois do prefixo', () => {
  // ANCORA: sao onze, um por bloco do registro.
  expect(new Set(ONZE.map((d) => d.bloco)).size).toBe(11);
  for (const d of ONZE) {
    const chave = chaveDoBloco(d);
    const texto = textoDoResumo(d);
    expect(texto.length, d.bloco).toBeGreaterThan(0);
    if (chave === null) continue;
    expect(texto, d.bloco).toContain(chave);
    // A chave que viaja (partesDoResumo) e a primeira ocorrencia: nenhum outro
    // numero do resumo pode vir antes dela com o mesmo texto.
    expect(texto.indexOf(chave), d.bloco).toBeLessThan(texto.indexOf(' · ') === -1 ? texto.length : texto.indexOf(' · '));
  }
});

test('5.6: os textos literais da tabela dos onze resumos', () => {
  const [bloco1, caixa, , , vendas, contratos, faturamento, suporte, orcamento] = ONZE;
  expect(textoDoResumo(bloco1!)).toBe(
    `Saldo ${formatarCentavos(2_500_000)} · entradas ${formatarCentavos(5_000_000)} · saídas ${formatarCentavos(2_500_000)} · projetado ${formatarCentavos(3_000_000)}`,
  );
  expect(textoDoResumo(caixa!)).toBe(
    `Em contas ${formatarCentavos(12_345_678)} · projetado ${formatarCentavos(11_000_000)} · positivo nas 13 semanas`,
  );
  expect(textoDoResumo(vendas!)).toBe(
    `Aprovado ${formatarCentavos(21_000_000)} (7 pedidos) · ticket ${formatarCentavos(3_000_000)} · comissões ${formatarCentavos(1_050_000)}`,
  );
  expect(textoDoResumo(contratos!)).toBe(`Recorrente ${formatarCentavos(5_400_000)}/mês · 14 vigentes · 3 a vencer em 90 dias`);
  expect(textoDoResumo(faturamento!)).toBe(
    `Faturado ${formatarCentavos(18_000_000)} · a faturar em setembro ${formatarCentavos(6_000_000)} · 11,5 h a faturar hoje`,
  );
  expect(textoDoResumo(suporte!)).toBe('90,0% no SLA · 11 abertos · 2 estourados · 3 em risco');
  expect(textoDoResumo(orcamento!)).toBe(
    `3 de 4 centros dentro do teto · realizado ${formatarCentavos(2_100_000)} de ${formatarCentavos(3_000_000)} orçado`,
  );
});

test('Review Focus 3: saldo negativo sai com o menos tipografico U+2212, nunca o hifen', () => {
  const t = { ...totaisExemplo(), mes: { receita_cent: 100_000, despesa_cent: 223_456, saldo_cent: -123_456, quantidade: 3 } };
  const d: DadosDoBloco = { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(t) };
  expect(chaveDoBloco(d)).toMatch(/^−R\$/);
  expect(textoDoResumo(d)).not.toContain('-R$');
  // ANCORA: o texto tem o numero (so trocou o sinal).
  expect(textoDoResumo(d)).toContain('1.234,56');
});

test('9.6: carregando e erro nao tem texto -- nunca "R$ 0,00" fabricado', () => {
  expect(resumoDoBloco({ estado: 'carregando' }, null)).toEqual({ estado: 'carregando' });
  expect(resumoDoBloco({ estado: 'erro', semAcesso: false }, ONZE[0]!)).toEqual({ estado: 'erro' });
  // ANCORA: pronto com dado tem texto.
  expect(resumoDoBloco({ estado: 'pronto' }, ONZE[0]!)).toMatchObject({ estado: 'pronto' });
});

test('9.2: estado da fonte -- 42501 e "sem acesso" mesmo com dado velho; atualizacao que falha com dado bom segue pronta', () => {
  expect(estadoDaFonte({ isError: true, error: { code: '42501' }, data: { x: 1 } })).toEqual({ estado: 'erro', semAcesso: true });
  expect(estadoDaFonte({ isError: true, error: new Error('rede'), data: { x: 1 } })).toEqual({ estado: 'pronto' });
  expect(estadoDaFonte({ isError: true, error: new Error('rede'), data: undefined })).toEqual({ estado: 'erro', semAcesso: false });
  expect(estadoDaFonte({ isError: false, error: null, data: undefined })).toEqual({ estado: 'carregando' });
  expect(mensagemDeErroDoBloco('Suporte', true)).toBe('Seu cargo não dá mais acesso a Suporte.');
  expect(mensagemDeErroDoBloco('Suporte', false)).toBe('Não consegui carregar Suporte agora.');
});

test('6.11/9.3: orcamento vazio -- resumo "Nenhum orcamento para {mes}" e SEM chave', () => {
  const d: DadosDoBloco = { bloco: 'orcamento', modelo: modeloOrcamento({ ...orcadoExemplo(), centros: [] }, 'setembro') };
  expect(chaveDoBloco(d)).toBeNull();
  expect(textoDoResumo(d)).toBe('Nenhum orçamento para setembro');
});
