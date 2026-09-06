import { expect, test } from 'playwright/test';
import {
  cobrancasAtingidasPor,
  contratoVivoDoPedido,
  desfechoDoContrato,
  normalizarDiaDeVencimento,
  podeAditarContrato,
  podeGerirContrato,
  rotuloDeMotivo,
  rotuloDePeriodicidade,
  rotuloDeSituacao,
  rotuloDeTipoDeAditivo,
  situacaoDoContrato,
  totalPrevistoDoContrato,
  venceAntesDoInicio,
} from '../src/lib/contratos';

/**
 * As oito puras da fase Contratos 1 (setor 6, `6.1` a `6.4` e `6.7`). Nada de
 * React, nada de Supabase -- e o que torna o teste barato. Molde: `lib/vendas.ts`.
 *
 * NENHUMA DATA LITERAL AQUI -- tudo relativo a um `hoje` fixo do teste
 * (`current_date +/- interval`, nunca uma data escrita a mao). Regra dura de
 * `docs/superpowers/specs/2026-09-05-contratos-fase1-design.md` (topo do §10).
 */

const HOJE = new Date('2026-09-05T00:00:00.000Z');

function diasDepois(dias: number): string {
  const d = new Date(HOJE);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

test('normalizarDiaDeVencimento: 31 vira 28, e 10 continua 10 na mesma prova', () => {
  // O par que e a prova inteira: sem ele, um clamp que sempre devolvesse 28 passaria.
  expect(normalizarDiaDeVencimento(31)).toBe(28);
  expect(normalizarDiaDeVencimento(10)).toBe(10);
  expect(normalizarDiaDeVencimento(0)).toBe(1);
  expect(normalizarDiaDeVencimento(null)).toBe(10);
});

test('situacaoDoContrato: vigente com data_fim no futuro, a vencer, vencido, e data_fim nulo nunca vencido', () => {
  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(200), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('vigente');

  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(30), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('a_vencer');

  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(-1), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('vencido');

  // Ancora: data_fim nulo -- vigencia indeterminada -- nunca 'vencido'.
  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: null, vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('vigente');

  // O gravado vence o derivado: encerrado com data_fim no futuro continua 'encerrado'.
  expect(
    situacaoDoContrato(
      { status: 'encerrado', data_fim: diasDepois(200), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('encerrado');
});

test('situacaoDoContrato: o par de vigente_desde -- a_iniciar contra vigente, e a borda com aviso_dias', () => {
  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(400), vigente_desde: diasDepois(11), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('a_iniciar');

  // Ancora: o mesmo contrato com vigente_desde = hoje ja esta em vigor.
  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(400), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('vigente');

  // A borda: vigente_desde no futuro E data_fim dentro do aviso_dias -- ainda 'a_iniciar', nunca 'a_vencer'.
  expect(
    situacaoDoContrato(
      { status: 'vigente', data_fim: diasDepois(30), vigente_desde: diasDepois(11), aviso_dias: 90, aviso_encerramento_em: null },
      HOJE,
    ),
  ).toBe('a_iniciar');
});

test('situacaoDoContrato: o par do aviso de encerramento vence os outros derivados', () => {
  // Vigente, em curso, data_fim distante -- aviso para daqui a 30 dias.
  expect(
    situacaoDoContrato(
      {
        status: 'vigente',
        data_fim: diasDepois(400),
        vigente_desde: diasDepois(0),
        aviso_dias: 90,
        aviso_encerramento_em: diasDepois(30),
      },
      HOJE,
    ),
  ).toBe('encerramento_avisado');

  // Aviso ontem -- vencido.
  expect(
    situacaoDoContrato(
      {
        status: 'vigente',
        data_fim: diasDepois(400),
        vigente_desde: diasDepois(0),
        aviso_dias: 90,
        aviso_encerramento_em: diasDepois(-1),
      },
      HOJE,
    ),
  ).toBe('encerramento_vencido');

  // Ancora: sem aviso, apenas 'vigente'.
  expect(
    situacaoDoContrato(
      {
        status: 'vigente',
        data_fim: diasDepois(400),
        vigente_desde: diasDepois(0),
        aviso_dias: 90,
        aviso_encerramento_em: null,
      },
      HOJE,
    ),
  ).toBe('vigente');

  // A precedencia: vence em 30 dias (seria 'a_vencer') E tem aviso para daqui a 10 -- mostra o aviso.
  expect(
    situacaoDoContrato(
      {
        status: 'vigente',
        data_fim: diasDepois(30),
        vigente_desde: diasDepois(0),
        aviso_dias: 90,
        aviso_encerramento_em: diasDepois(10),
      },
      HOJE,
    ),
  ).toBe('encerramento_avisado');
});

test('situacaoDoContrato: os quatro estados que nao dependem do calendario -- o gravado passa reto', () => {
  // Todos com data_fim ONTEM na mesma linha: prova de que o status foi olhado
  // antes do derivado -- sem isso, uma implementacao que calculasse o
  // derivado primeiro devolveria 'vencido' para um rascunho.
  const base = { data_fim: diasDepois(-1), vigente_desde: diasDepois(0), aviso_dias: 90, aviso_encerramento_em: null };

  expect(situacaoDoContrato({ ...base, status: 'rascunho' }, HOJE)).toBe('rascunho');
  expect(situacaoDoContrato({ ...base, status: 'em_analise' }, HOJE)).toBe('em_analise');
  expect(situacaoDoContrato({ ...base, status: 'aprovado' }, HOJE)).toBe('aprovado');
  expect(situacaoDoContrato({ ...base, status: 'cancelado' }, HOJE)).toBe('cancelado');
});

test('desfechoDoContrato: o par decisivo -- vigente com vigente_desde ontem encerra, amanha cancela', () => {
  const comumBase = {
    status: 'vigente' as const,
    analisado_em: '2026-01-01T00:00:00.000Z',
  };

  // 🔴 O par decisivo desta tarefa: mesmo status 'vigente', so o vigente_desde muda.
  expect(desfechoDoContrato({ ...comumBase, vigente_desde: diasDepois(-1) }, HOJE)).toBe('encerrar');
  expect(desfechoDoContrato({ ...comumBase, vigente_desde: diasDepois(1) }, HOJE)).toBe('cancelar');
});

test('desfechoDoContrato: um por ramo, mais as bordas de rascunho', () => {
  expect(
    desfechoDoContrato({ status: 'aprovado', vigente_desde: null, analisado_em: '2026-01-01T00:00:00.000Z' }, HOJE),
  ).toBe('cancelar');

  // 🔴 O caso que faltava na redacao anterior -- 'em_analise' tambem cancela.
  expect(
    desfechoDoContrato({ status: 'em_analise', vigente_desde: null, analisado_em: null }, HOJE),
  ).toBe('cancelar');

  expect(
    desfechoDoContrato(
      { status: 'rascunho', vigente_desde: null, analisado_em: '2026-01-01T00:00:00.000Z' },
      HOJE,
    ),
  ).toBe('cancelar');

  // Ancora: rascunho NUNCA analisado -- apagar, nao cancelar.
  expect(
    desfechoDoContrato({ status: 'rascunho', vigente_desde: null, analisado_em: null }, HOJE),
  ).toBe('apagar');

  expect(
    desfechoDoContrato({ status: 'encerrado', vigente_desde: diasDepois(-100), analisado_em: '2026-01-01T00:00:00.000Z' }, HOJE),
  ).toBe('registro');
  expect(
    desfechoDoContrato({ status: 'cancelado', vigente_desde: null, analisado_em: '2026-01-01T00:00:00.000Z' }, HOJE),
  ).toBe('registro');
});

test('podeGerirContrato: olha gerir_contratos, e nao aprovar_desconto -- e a mesma perna de setor', () => {
  const setorA = 'setor-a';
  const setorB = 'setor-b';
  const contrato = { setor_id: setorA };

  // Membro comum, sem verbo nenhum.
  expect(
    podeGerirContrato({ papel: 'membro', permissoes: [], escopo: 'setor', setorId: setorA }, contrato),
  ).toBe(false);

  // Ancora: o mesmo membro, com o verbo, no mesmo setor.
  expect(
    podeGerirContrato(
      { papel: 'membro', permissoes: ['gerir_contratos'], escopo: 'setor', setorId: setorA },
      contrato,
    ),
  ).toBe(true);

  // Dono sempre pode.
  expect(podeGerirContrato({ papel: 'dono', permissoes: [], escopo: 'setor', setorId: setorA }, contrato)).toBe(
    true,
  );

  // 🔴 O par que impede a regressao de reusar o predicado de Vendas: tem
  // aprovar_desconto, NAO tem gerir_contratos -- false.
  expect(
    podeGerirContrato(
      { papel: 'membro', permissoes: ['aprovar_desconto'], escopo: 'setor', setorId: setorA },
      contrato,
    ),
  ).toBe(false);

  // Com o verbo, mas em contrato de OUTRO setor.
  expect(
    podeGerirContrato(
      { papel: 'membro', permissoes: ['gerir_contratos'], escopo: 'setor', setorId: setorB },
      contrato,
    ),
  ).toBe(false);
});

test('contratoVivoDoPedido: find, nunca [0] -- o cancelado vem primeiro de proposito', () => {
  type Linha = { status: 'rascunho' | 'em_analise' | 'aprovado' | 'vigente' | 'encerrado' | 'cancelado'; id: string };
  const cancelado: Linha = { status: 'cancelado', id: 'c1' };
  const vigente: Linha = { status: 'vigente', id: 'c2' };

  // 🔴 A prova inteira: o cancelado vem PRIMEIRO no arranjo -- um `[0]` erraria aqui.
  expect(contratoVivoDoPedido([cancelado, vigente])).toBe(vigente);

  // Ancora positiva.
  expect(contratoVivoDoPedido([vigente])).toBe(vigente);

  expect(contratoVivoDoPedido([cancelado])).toBeUndefined();
  expect(contratoVivoDoPedido([])).toBeUndefined();
  expect(contratoVivoDoPedido(null)).toBeUndefined();
});

test('rotuloDePeriodicidade, rotuloDeMotivo, rotuloDeSituacao: cada valor tem texto, desconhecido devolve o proprio valor', () => {
  expect(rotuloDePeriodicidade('mensal')).not.toBe('');
  expect(rotuloDePeriodicidade('unica')).not.toBe('');
  expect(rotuloDePeriodicidade('valor-desconhecido')).toBe('valor-desconhecido');

  expect(rotuloDeMotivo('vencimento')).not.toBe('');
  expect(rotuloDeMotivo('rescisao')).not.toBe('');
  expect(rotuloDeMotivo('distrato')).not.toBe('');
  expect(rotuloDeMotivo('valor-desconhecido')).toBe('valor-desconhecido');

  expect(rotuloDeSituacao('vigente')).not.toBe('');
  expect(rotuloDeSituacao('a_vencer')).not.toBe('');
  expect(rotuloDeSituacao('valor-desconhecido')).toBe('valor-desconhecido');
});

// -- As cinco puras da fase Contratos 2 (secao 4.3/9.3 da spec) -------------

test('totalPrevistoDoContrato: soma as nao canceladas, a cancelada sai da conta, vazio e nulo dao zero', () => {
  const tres = [{ valor: 1000, cancelada_em: null }, { valor: 1000, cancelada_em: null }, { valor: 1000, cancelada_em: null }];
  expect(totalPrevistoDoContrato(tres)).toBe(3000);

  // A prova inteira: uma das tres cancelada tira exatamente ela da soma.
  const comUmaCancelada = [
    { valor: 1000, cancelada_em: null },
    { valor: 1000, cancelada_em: null },
    { valor: 1000, cancelada_em: '2026-01-01T00:00:00.000Z' },
  ];
  expect(totalPrevistoDoContrato(comUmaCancelada)).toBe(2000);

  // 🔴 O par que o parametro valorPeriodo removido tornou definido: vazio e nulo dao zero, nunca indefinido.
  expect(totalPrevistoDoContrato([])).toBe(0);
  expect(totalPrevistoDoContrato(null)).toBe(0);

  // Centavos inteiros: 3 x 416,67 tem de dar 1.250,01 exato, nunca 1250.0099999999998.
  const tresParcelas = [
    { valor: 416.67, cancelada_em: null },
    { valor: 416.67, cancelada_em: null },
    { valor: 416.67, cancelada_em: null },
  ];
  expect(totalPrevistoDoContrato(tresParcelas)).toBe(1250.01);
});

test('cobrancasAtingidasPor: os dois modos NAO sao o mesmo filtro, e a cancelada/faturada saem dos dois', () => {
  const vencidaOntem = diasDepois(-1);
  const venceAmanha = diasDepois(1);

  const vencida = { id: 'venceu', vencimento: vencidaOntem, cancelada_em: null, faturada_em: null };
  const futura = { id: 'futura', vencimento: venceAmanha, cancelada_em: null, faturada_em: null };
  const cancelada = { id: 'cancelada', vencimento: venceAmanha, cancelada_em: '2026-01-01T00:00:00.000Z', faturada_em: null };
  const faturada = { id: 'faturada', vencimento: venceAmanha, cancelada_em: null, faturada_em: '2026-01-01T00:00:00.000Z' };

  const todas = [vencida, futura, cancelada, faturada];

  // 'encerrar' com jaVigorou = true: so a de vencimento POSTERIOR entra -- a vencida (ancora) fica de fora.
  const encerrarJaVigorou = cobrancasAtingidasPor(todas, 'encerrar', { jaVigorou: true, data: diasDepois(0) });
  expect(encerrarJaVigorou).toEqual([futura]);
  expect(encerrarJaVigorou.find((c) => c.id === 'venceu')).toBeUndefined();

  // 🔴 'encerrar' com jaVigorou = false: TODAS as vivas entram, inclusive a vencida.
  const encerrarNaoVigorou = cobrancasAtingidasPor(todas, 'encerrar', { jaVigorou: false, data: diasDepois(0) });
  expect(encerrarNaoVigorou).toEqual([vencida, futura]);
  expect(encerrarNaoVigorou.find((c) => c.id === 'venceu')).toBe(vencida);

  // 'regerar': todas as vivas, e a vencida entra (divida 186).
  const regerar = cobrancasAtingidasPor(todas, 'regerar', { jaVigorou: true, data: diasDepois(0) });
  expect(regerar).toEqual([vencida, futura]);
  expect(regerar.find((c) => c.id === 'venceu')).toBe(vencida);

  // 🔴 a cancelada nao entra em nenhum dos dois modos.
  expect(encerrarNaoVigorou.find((c) => c.id === 'cancelada')).toBeUndefined();
  expect(regerar.find((c) => c.id === 'cancelada')).toBeUndefined();

  // 🔴 a FATURADA nao entra em nenhum dos dois modos -- espelho da fronteira com Faturamento.
  expect(encerrarNaoVigorou.find((c) => c.id === 'faturada')).toBeUndefined();
  expect(regerar.find((c) => c.id === 'faturada')).toBeUndefined();

  // null/[] -> [] nos dois modos.
  expect(cobrancasAtingidasPor(null, 'encerrar', { jaVigorou: true, data: diasDepois(0) })).toEqual([]);
  expect(cobrancasAtingidasPor([], 'regerar', { jaVigorou: true, data: diasDepois(0) })).toEqual([]);
});

test('podeAditarContrato: vigente que ja comecou aceita aditivo, o mesmo contrato no futuro nao', () => {
  // Ancora: vigente com vigente_desde ontem -- ja vigorou -- aceita aditivo.
  expect(podeAditarContrato({ status: 'vigente', vigente_desde: diasDepois(-1) }, HOJE)).toBe(true);

  // 🔴 O par que prende a guarda 5 na tela: o MESMO contrato, so com vigente_desde amanha -- nao aceita.
  expect(podeAditarContrato({ status: 'vigente', vigente_desde: diasDepois(1) }, HOJE)).toBe(false);

  expect(podeAditarContrato({ status: 'aprovado', vigente_desde: null }, HOJE)).toBe(false);
  expect(podeAditarContrato({ status: 'encerrado', vigente_desde: diasDepois(-100) }, HOJE)).toBe(false);
});

test('venceAntesDoInicio: vencimento antes do dia de inicio, so na competencia do proprio mes de inicio', () => {
  function dataComDia(dia: number, deslocamentoMeses = 0): string {
    const d = new Date(Date.UTC(HOJE.getUTCFullYear(), HOJE.getUTCMonth() + deslocamentoMeses, dia));
    return d.toISOString().slice(0, 10);
  }
  function competenciaDoMes(deslocamentoMeses: number): string {
    return dataComDia(1, deslocamentoMeses);
  }

  const inicioDia20 = dataComDia(20);

  // Inicio dia 20, vencimento dia 10, na competencia do proprio mes de inicio: vence antes.
  expect(venceAntesDoInicio(competenciaDoMes(0), 10, inicioDia20)).toBe(true);

  // Ancora: a competencia SEGUINTE ja nao e mais a primeira -- nao vence antes.
  expect(venceAntesDoInicio(competenciaDoMes(1), 10, inicioDia20)).toBe(false);

  // Inicio dia 1: nenhum dia de vencimento (minimo 1) fica antes dele.
  const inicioDia1 = dataComDia(1);
  expect(venceAntesDoInicio(competenciaDoMes(0), 10, inicioDia1)).toBe(false);
});

test('rotuloDeTipoDeAditivo: os quatro tipos tem texto, desconhecido devolve o proprio valor', () => {
  expect(rotuloDeTipoDeAditivo('reajuste')).not.toBe('');
  expect(rotuloDeTipoDeAditivo('valor')).not.toBe('');
  expect(rotuloDeTipoDeAditivo('prazo')).not.toBe('');
  expect(rotuloDeTipoDeAditivo('escopo')).not.toBe('');
  expect(rotuloDeTipoDeAditivo('valor-desconhecido')).toBe('valor-desconhecido');
});
