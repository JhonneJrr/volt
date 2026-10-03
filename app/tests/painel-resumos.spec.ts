/**
 * A regra de ouro (spec 5.6, 9.6; D6): o resumo recolhido contem a MESMA string
 * do numero-lider, e carregando/erro nao tem texto de numero.
 */
import { expect, test } from 'playwright/test';
import {
  chaveDoBloco,
  combinarEstados,
  estadoDaFonte,
  mensagemDeErroDoBloco,
  resumoDoBloco,
  rotuloDoSetor,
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
import type { Transacao } from '../src/types';
import {
  fluxoExemplo,
  orcadoExemplo,
  resumoComercialExemplo,
  resumoDeContasExemplo,
  resumoDeContratosExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
  resumoDeVendasExemplo,
  totaisExemplo,
} from './helpers/painelRespostas';

/** Fixture de transacao completa (molde `comoLinhaDaLista`, `TitulosPorFaixa.tsx:130-153`). */
function transacaoExemplo(id: string, criadoEm: string, valor: number, descricao: string): Transacao {
  return {
    id, espaco_id: 'e', criado_em: criadoEm, atualizado_em: '', conta_id: 'c', categoria_id: null, valor, tipo: 'saida',
    descricao, data: '2026-09-10', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true,
    criado_por: null, setor_id: null, transferencia_id: null, fornecedor_id: null,
  };
}

const ONZE: DadosDoBloco[] = [
  { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(fluxoExemplo()) },
  { bloco: 'caixa', modelo: modeloCaixa(resumoDeContasExemplo()) },
  { bloco: 'resultado', modelo: modeloResultado(totaisExemplo()) },
  { bloco: 'comercial', modelo: modeloComercial(resumoComercialExemplo()) },
  { bloco: 'vendas', modelo: modeloVendas(resumoDeVendasExemplo()) },
  { bloco: 'contratos', modelo: modeloContratos(resumoDeContratosExemplo()) },
  { bloco: 'faturamento', modelo: modeloFaturamento(resumoDeFaturamentoExemplo(), { ehMesCorrente: true, nomeDoMes: 'setembro' }) },
  { bloco: 'suporte', modelo: modeloSuporte(resumoDeSuporteExemplo()) },
  { bloco: 'orcamento', modelo: modeloOrcamento(orcadoExemplo(), 'setembro') },
  { bloco: 'consultor', texto: 'Aluguel subiu 12,5% neste mês.' },
  {
    bloco: 'lancamentos',
    // NAO vazia: prova que a chave viaja do lancamento MAIS RECENTE de verdade.
    modelo: modeloLancamentos(
      [
        transacaoExemplo('a', '2026-09-10T10:00:00Z', 100, 'Aluguel'),
        transacaoExemplo('b', '2026-09-15T09:00:00Z', 250.75, 'Cliente Beta'),
      ],
      5,
      'setembro',
    ),
  },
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
  // ANCORA: os ONZE, um por bloco -- nenhum ficou de fora da tabela da spec.
  const [bloco1, caixa, resultado, comercial, vendas, contratos, faturamento, suporte, orcamento, consultor, lancamentos] = ONZE;
  expect(textoDoResumo(bloco1!)).toBe(
    `Saldo ${formatarCentavos(2_500_000)} · entradas ${formatarCentavos(5_000_000)} · saídas ${formatarCentavos(2_500_000)} · previsto ${formatarCentavos(3_000_000)}`,
  );
  expect(textoDoResumo(caixa!)).toBe(
    `Em contas ${formatarCentavos(12_345_678)} · projetado ${formatarCentavos(11_000_000)} · positivo nas 13 semanas`,
  );
  expect(textoDoResumo(resultado!)).toBe(
    `Resultado ${formatarCentavos(2_500_000)} · margem 50,0% · receita ${formatarCentavos(5_000_000)} · despesa ${formatarCentavos(2_500_000)}`,
  );
  expect(textoDoResumo(comercial!)).toBe(
    `Em aberto ${formatarCentavos(48_000_000)} (20 oportunidades) · ganhos no mês ${formatarCentavos(8_400_000)} · taxa 75,0%`,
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
    `1 de 4 acima do orçado · orçado ${formatarCentavos(3_000_000)} · realizado ${formatarCentavos(2_100_000)}`,
  );
  // Consultor: a propria frase do insight, sem chave (§14.2) -- sai IDENTICA.
  expect(textoDoResumo(consultor!)).toBe('Aluguel subiu 12,5% neste mês.');
  // Lancamentos com fixture NAO vazia: o ultimo e o mais recente (Cliente Beta, 15/09), nao o primeiro da lista.
  expect(textoDoResumo(lancamentos!)).toBe(`último ${formatarCentavos(25_075)} (Cliente Beta) · 5 lançamentos no mês`);
});

test('Review Focus 3: saldo negativo sai com o menos tipografico U+2212, nunca o hifen', () => {
  const f = { ...fluxoExemplo(), mes: { entradas_cent: 100_000, saidas_cent: 223_456, saldo_cent: -123_456 } };
  const d: DadosDoBloco = { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(f) };
  expect(chaveDoBloco(d)).toMatch(/^−R\$/);
  expect(textoDoResumo(d)).not.toContain('-R$');
  // ANCORA: o texto tem o numero (so trocou o sinal).
  expect(textoDoResumo(d)).toContain('1.234,56');
});

test('9.6 (0074): no mes futuro a chave que viaja e o PREVISTO -- a mesma string do numero-lider', () => {
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const f = {
    ...fluxoExemplo(), competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  };
  const d: DadosDoBloco = { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(f) };
  expect(chaveDoBloco(d)).toBe(formatarCentavos(700_000));
  expect(textoDoResumo(d)).toBe(`Previsto ${formatarCentavos(700_000)} · entradas ${formatarCentavos(0)} · saídas ${formatarCentavos(0)}`);
  // ANCORA: no mes corrente a chave continua sendo o saldo realizado.
  expect(chaveDoBloco(ONZE[0]!)).toBe(formatarCentavos(2_500_000));
});

test('9.6: carregando e erro nao tem texto -- nunca "R$ 0,00" fabricado', () => {
  expect(resumoDoBloco({ estado: 'carregando' }, null)).toEqual({ estado: 'carregando' });
  expect(resumoDoBloco({ estado: 'erro', semAcesso: false }, ONZE[0]!)).toEqual({ estado: 'erro' });
  // ANCORA: pronto com dado tem o MESMO texto que textoDoResumo produz para o mesmo dado (D6) --
  // nao so a forma { estado: 'pronto' }, sem provar que o campo `texto` existe e bate.
  expect(resumoDoBloco({ estado: 'pronto' }, ONZE[0]!)).toEqual({ estado: 'pronto', texto: textoDoResumo(ONZE[0]!) });
});

test('9.2: estado da fonte -- 42501 e "sem acesso" mesmo com dado velho; atualizacao que falha com dado bom segue pronta', () => {
  expect(estadoDaFonte({ isError: true, error: { code: '42501' }, data: { x: 1 } })).toEqual({ estado: 'erro', semAcesso: true });
  expect(estadoDaFonte({ isError: true, error: new Error('rede'), data: { x: 1 } })).toEqual({ estado: 'pronto' });
  expect(estadoDaFonte({ isError: true, error: new Error('rede'), data: undefined })).toEqual({ estado: 'erro', semAcesso: false });
  expect(estadoDaFonte({ isError: false, error: null, data: undefined })).toEqual({ estado: 'carregando' });
  expect(mensagemDeErroDoBloco('Suporte', true)).toBe('Seu cargo não dá mais acesso a Suporte.');
  expect(mensagemDeErroDoBloco('Suporte', false)).toBe('Não consegui carregar Suporte agora.');
});

test('Task 17 revisao round 1: combinarEstados -- erro vence, depois carregando, so as DUAS prontas liberam o pronto', () => {
  const CARREGANDO = { estado: 'carregando' as const };
  const PRONTO = { estado: 'pronto' as const };
  const ERRO_SEM_ACESSO = { estado: 'erro' as const, semAcesso: true };
  const ERRO_GENERICO = { estado: 'erro' as const, semAcesso: false };
  // ENTRADA 1 (carregando): uma fonte ainda sem dado -- o bloco todo segue no
  // esqueleto (nunca "Setor removido" fabricado num id que so ainda nao foi buscado).
  expect(combinarEstados(PRONTO, CARREGANDO)).toEqual(CARREGANDO);
  // ENTRADA 2 (erro): uma fonte errou -- erro do bloco, nao um rotulo inventado,
  // mesmo com a outra fonte pronta; o `semAcesso` de QUEM errou viaja inteiro.
  expect(combinarEstados(PRONTO, ERRO_SEM_ACESSO)).toEqual(ERRO_SEM_ACESSO);
  expect(combinarEstados(ERRO_GENERICO, CARREGANDO)).toEqual(ERRO_GENERICO);
  // ENTRADA 3 (pronto): as DUAS fontes prontas -- so agora "Setor removido"
  // pode significar um id GENUINAMENTE ausente da lista que chegou.
  expect(combinarEstados(PRONTO, PRONTO)).toEqual(PRONTO);
});

test('Task 17 revisao round 2: rotuloDoSetor -- as CINCO entradas, com ancora positiva em cada', () => {
  const LISTA_VELHA = [{ id: 's1', nome: 'Operações' }];
  // ENTRADA 1 (carregando): setores ainda sem dado nenhum, sem erro --
  // "Carregando...", nunca "Setor removido" num id so ainda nao buscado.
  expect(rotuloDoSetor('s1', undefined, false)).toBe('Carregando…');
  // ENTRADA 2 (erro SEM cache): setores nunca carregaram e a consulta esta em
  // erro -- rotulo NEUTRO, nunca "removido" (ninguem verificou isso).
  expect(rotuloDoSetor('s1', undefined, true)).toBe('Setor desconhecido');
  // ENTRADA 3 (erro COM cache velho + id NOVO): e o achado da revisao round 2
  // -- `estadoDaFonte` chamaria isto de "pronto" (dado bom no cache), mas o id
  // 's2' e novo (o orcamento trouxe DEPOIS que a lista de setores envelheceu)
  // e o refetch dos setores esta em erro. NUNCA "Setor removido" aqui.
  expect(rotuloDoSetor('s2', LISTA_VELHA, true)).toBe('Setor desconhecido');
  // ENTRADA 3b: com erro mas o id AINDA esta no cache velho, o nome real vale
  // (o cache pode estar certo mesmo errando o refetch).
  expect(rotuloDoSetor('s1', LISTA_VELHA, true)).toBe('Operações');
  // ENTRADA 4 (pronto + id ausente): a lista CHEGOU, sem erro, e o id
  // genuinamente nao esta nela -- SO AQUI "Setor removido" e verdade.
  expect(rotuloDoSetor('s2', LISTA_VELHA, false)).toBe('Setor removido');
  // ENTRADA 5 (pronto + id presente): o nome real da lista chegada.
  expect(rotuloDoSetor('s1', LISTA_VELHA, false)).toBe('Operações');
  // id nulo (sem setor) vale em qualquer estado -- nao e "carregando" nem "erro".
  expect(rotuloDoSetor(null, undefined, true)).toBe('Sem setor');
});

test('6.11/9.3: orcamento vazio -- resumo "Nenhum orcamento para {mes}" e SEM chave', () => {
  const d: DadosDoBloco = { bloco: 'orcamento', modelo: modeloOrcamento({ ...orcadoExemplo(), centros: [] }, 'setembro') };
  expect(chaveDoBloco(d)).toBeNull();
  expect(textoDoResumo(d)).toBe('Nenhum orçamento para setembro');
});
