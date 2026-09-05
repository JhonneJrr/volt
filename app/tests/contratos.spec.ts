import { expect, test } from 'playwright/test';
import {
  contratoVivoDoPedido,
  desfechoDoContrato,
  normalizarDiaDeVencimento,
  podeGerirContrato,
  rotuloDeMotivo,
  rotuloDePeriodicidade,
  rotuloDeSituacao,
  situacaoDoContrato,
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
