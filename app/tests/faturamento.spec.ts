import { expect, test } from 'playwright/test';
import type { CreditoDeFatura, ItemDeFatura } from '../src/lib/faturamento';
import {
  cobrancasFaturaveis,
  estadoDoTituloDaFatura,
  podeAnularFatura,
  rotuloDeStatusDeFatura,
  saldoCreditavelDaFatura,
  saldoDoTitulo,
  titulosDaFatura,
  totalDosItens,
} from '../src/lib/faturamento';

/**
 * As oito puras da fase Faturamento (setor 10, `10.4`). Nada de React, nada de
 * Supabase -- e o que torna o teste barato. Molde: `lib/contratos.ts`.
 *
 * NENHUMA DATA LITERAL AQUI -- tudo relativo a um `hoje` fixo do teste
 * (`current_date +/- interval`, nunca uma data escrita a mao).
 */

const HOJE = new Date('2026-09-07T00:00:00.000Z');

function diasDepois(dias: number): string {
  const d = new Date(HOJE);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function mesesAtras(meses: number): string {
  const d = new Date(HOJE);
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d.toISOString().slice(0, 10);
}

const SETOR_A = 'setor-a';
const SETOR_B = 'setor-b';

function item(overrides: Partial<ItemDeFatura>): ItemDeFatura {
  return {
    vencimento: diasDepois(10),
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: null,
    transacao: null,
    ...overrides,
  };
}

function credito(overrides: Partial<CreditoDeFatura>): CreditoDeFatura {
  return {
    numero: 1,
    valor: 300,
    efeito: 'titulo_reduzido',
    titulo_id: null,
    titulo_vencimento: null,
    titulo_setor_id: null,
    titulo_valor_antes: null,
    ...overrides,
  };
}

test('totalDosItens: soma em centavos inteiros, e null/[] dao zero', () => {
  expect(totalDosItens([{ valor: 1000 }, { valor: 1000 }, { valor: 1000 }])).toBe(3000);
  // 🔴 centavos: 3 x 416,67 -> 1250,01, nunca 1250.0099...
  expect(totalDosItens([{ valor: 416.67 }, { valor: 416.67 }, { valor: 416.67 }])).toBe(1250.01);
  expect(totalDosItens([])).toBe(0);
  expect(totalDosItens(null)).toBe(0);
});

test('saldoCreditavelDaFatura: total menos creditos, e NUNCA negativo', () => {
  expect(saldoCreditavelDaFatura({ total: 1000 }, [])).toBe(1000);
  expect(saldoCreditavelDaFatura({ total: 1000 }, [{ valor: 300 }])).toBe(700);
  expect(saldoCreditavelDaFatura({ total: 1000 }, [{ valor: 1000 }])).toBe(0);
  // 🔴 credito maior que o total -> 0, nunca negativo.
  expect(saldoCreditavelDaFatura({ total: 1000 }, [{ valor: 1500 }])).toBe(0);
});

test('titulosDaFatura: agrupa por (vencimento, setor_id), e NUNCA so por vencimento', () => {
  const v1 = diasDepois(10);
  const v2 = diasDepois(20);

  // Dois vencimentos -> dois titulos com as somas certas.
  const doisVencimentos = titulosDaFatura([
    item({ vencimento: v1, setor_id: SETOR_A, valor: 500 }),
    item({ vencimento: v2, setor_id: SETOR_A, valor: 700 }),
  ]);
  expect(doisVencimentos).toHaveLength(2);
  expect(doisVencimentos.find((t) => t.vencimento === v1)?.valor).toBe(500);
  expect(doisVencimentos.find((t) => t.vencimento === v2)?.valor).toBe(700);

  // Mesmo vencimento e mesmo setor -> um titulo.
  const mesmoVencimentoMesmoSetor = titulosDaFatura([
    item({ vencimento: v1, setor_id: SETOR_A, valor: 400 }),
    item({ vencimento: v1, setor_id: SETOR_A, valor: 600 }),
  ]);
  expect(mesmoVencimentoMesmoSetor).toHaveLength(1);
  expect(mesmoVencimentoMesmoSetor[0].valor).toBe(1000);

  // 🔴 Mesmo vencimento e SETORES DIFERENTES -> DOIS (a asserção que prende a
  // régua (vencimento, setor) -- sem ela, um agrupamento só por vencimento
  // passaria nas duas provas acima também).
  const mesmoVencimentoSetoresDiferentes = titulosDaFatura([
    item({ vencimento: v1, setor_id: SETOR_A, valor: 400 }),
    item({ vencimento: v1, setor_id: SETOR_B, valor: 600 }),
  ]);
  expect(mesmoVencimentoSetoresDiferentes).toHaveLength(2);

  // Dois avulsos do mesmo vencimento, os dois com setor NULO -> UM (o nulo casa com nulo).
  const doisAvulsosSetorNulo = titulosDaFatura([
    item({ vencimento: v1, setor_id: null, valor: 100 }),
    item({ vencimento: v1, setor_id: null, valor: 200 }),
  ]);
  expect(doisAvulsosSetorNulo).toHaveLength(1);
  expect(doisAvulsosSetorNulo[0].valor).toBe(300);

  // 🔴 A PROVA DE QUE O PAR É CHAVE: em toda saída, o par (vencimento, setor_id) é único.
  for (const saida of [
    doisVencimentos,
    mesmoVencimentoMesmoSetor,
    mesmoVencimentoSetoresDiferentes,
    doisAvulsosSetorNulo,
  ]) {
    const chaves = new Set(saida.map((t) => `${t.vencimento}|${t.setor_id}`));
    expect(chaves.size).toBe(saida.length);
  }

  // 🔴 A PROPAGAÇÃO: dois itens do mesmo grupo com o MESMO transacao_id e
  // transacao.efetivada = true -> o título sai com transacao_id preenchido e
  // transacao.efetivada === true.
  const [propagado] = titulosDaFatura([
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-1', transacao: { efetivada: true } }),
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-1', transacao: { efetivada: true } }),
  ]);
  expect(propagado.transacao_id).toBe('transacao-1');
  expect(propagado.transacao?.efetivada).toBe(true);

  // 🔴 E A INCOERÊNCIA: dois itens do mesmo grupo com transacao_id DIFERENTES
  // -> o título sai com transacao_id e transacao NULOS (⚠️ sem ela, a pura
  // escolheria o primeiro em silêncio).
  const [incoerente] = titulosDaFatura([
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-1', transacao: { efetivada: true } }),
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-2', transacao: { efetivada: false } }),
  ]);
  expect(incoerente.transacao_id).toBeNull();
  expect(incoerente.transacao).toBeNull();
});

test('saldoDoTitulo: abate so os creditos DESTE titulo, casando pelo PAR -- nunca pelo titulo_id', () => {
  const v1 = diasDepois(10);
  const v2 = diasDepois(20);
  const titulo: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: null,
    transacao: null,
  };

  expect(saldoDoTitulo(titulo, [])).toBe(1000);
  expect(
    saldoDoTitulo(titulo, [credito({ valor: 300, titulo_vencimento: v1, titulo_setor_id: SETOR_A })]),
  ).toBe(700);

  // ⚠️ A que separa os títulos: um crédito de 300 de OUTRO título não muda
  // este -> 1000. Sem ela, uma conta que somasse todos os créditos da fatura
  // passaria nas duas provas de cima.
  expect(
    saldoDoTitulo(titulo, [credito({ valor: 300, titulo_vencimento: v2, titulo_setor_id: SETOR_A })]),
  ).toBe(1000);

  // 🔴 (a) crédito com titulo_id NULO cujo par é o deste título -> ABATE (é o
  // crédito 'titulo_removido' depois do set null).
  expect(
    saldoDoTitulo(titulo, [
      credito({ valor: 300, titulo_id: null, titulo_vencimento: v1, titulo_setor_id: SETOR_A }),
    ]),
  ).toBe(700);

  // 🔴 (b) crédito com titulo_id apontando para ESTE título mas com o par de
  // OUTRO título -> NÃO abate (o casamento errado que a asserção de cima
  // sozinha não pegaria).
  expect(
    saldoDoTitulo(titulo, [
      credito({ valor: 300, titulo_id: 'titulo-deste', titulo_vencimento: v2, titulo_setor_id: SETOR_A }),
    ]),
  ).toBe(1000);
});

test('cobrancasFaturaveis: cancelada e faturada ficam fora, so vencimento <= ate entra', () => {
  const ate = diasDepois(30);
  const viva = { vencimento: diasDepois(10), cancelada_em: null, faturada_em: null };
  const cancelada = { vencimento: diasDepois(10), cancelada_em: diasDepois(-1), faturada_em: null };
  const faturada = { vencimento: diasDepois(10), cancelada_em: null, faturada_em: diasDepois(-1) };
  const posterior = { vencimento: diasDepois(60), cancelada_em: null, faturada_em: null };

  const resultado = cobrancasFaturaveis([viva, cancelada, faturada, posterior], ate);
  expect(resultado).toContain(viva); // âncora: a viva, não faturada, vencendo antes, entra
  expect(resultado).not.toContain(cancelada);
  expect(resultado).not.toContain(faturada);
  // 🔴 a faturada não entra
  expect(resultado.some((c) => c.faturada_em !== null)).toBe(false);
  expect(resultado).not.toContain(posterior);

  expect(cobrancasFaturaveis(null, ate)).toEqual([]);
  expect(cobrancasFaturaveis([], ate)).toEqual([]);
});

test('estadoDoTituloDaFatura: os cinco estados, um por prova', () => {
  const faturaEmitida = { status: 'emitida' };
  const faturaCancelada = { status: 'cancelada' };
  const v1 = diasDepois(10);

  const aReceber: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: 'transacao-1',
    transacao: { efetivada: false },
  };
  expect(estadoDoTituloDaFatura(faturaEmitida, aReceber, [])).toBe('a_receber');

  const recebido = { ...aReceber, transacao: { efetivada: true } };
  expect(estadoDoTituloDaFatura(faturaEmitida, recebido, [])).toBe('recebido');

  const creditosQueRemoveram: CreditoDeFatura[] = [
    credito({ efeito: 'titulo_removido', titulo_vencimento: v1, titulo_setor_id: SETOR_A }),
  ];
  const semTransacao = { ...aReceber, transacao_id: null, transacao: null };
  expect(estadoDoTituloDaFatura(faturaEmitida, semTransacao, creditosQueRemoveram)).toBe('creditado');

  expect(estadoDoTituloDaFatura(faturaEmitida, semTransacao, [])).toBe('removido_do_caixa');

  expect(estadoDoTituloDaFatura(faturaCancelada, semTransacao, [])).toBe('anulada');
});

test('estadoDoTituloDaFatura: o par que separa "removido" de "anulada" -- mesma transacao_id nula, status diferente', () => {
  const v1 = diasDepois(10);
  const titulo: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: null,
    transacao: null,
  };

  expect(estadoDoTituloDaFatura({ status: 'emitida' }, titulo, [])).toBe('removido_do_caixa');
  expect(estadoDoTituloDaFatura({ status: 'cancelada' }, titulo, [])).toBe('anulada');
});

test('estadoDoTituloDaFatura: N4 -- na mesma fatura, um titulo recebido e outro pendente dao estados DIFERENTES', () => {
  const fatura = { status: 'emitida' };
  const v1 = diasDepois(10);
  const v2 = diasDepois(20);

  const recebido: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 500,
    transacao_id: 'transacao-1',
    transacao: { efetivada: true },
  };
  const pendente: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v2,
    setor_id: SETOR_A,
    valor: 500,
    transacao_id: 'transacao-2',
    transacao: { efetivada: false },
  };

  expect(estadoDoTituloDaFatura(fatura, recebido, [])).toBe('recebido');
  expect(estadoDoTituloDaFatura(fatura, pendente, [])).toBe('a_receber');
});

test('estadoDoTituloDaFatura: o par que conserta o alarme falso -- mesmo titulo, mesmo transacao_id nulo, so a lista de creditos muda', () => {
  const fatura = { status: 'emitida' };
  const v1 = diasDepois(10);
  const titulo: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: null,
    transacao: null,
  };

  // (a) sem crédito nenhum -> o estado de aviso.
  expect(estadoDoTituloDaFatura(fatura, titulo, [])).toBe('removido_do_caixa');

  // (b) com um crédito 'titulo_removido' cujo par é o deste título -> 'creditado'.
  const creditoQueRemoveu = credito({ efeito: 'titulo_removido', titulo_vencimento: v1, titulo_setor_id: SETOR_A });
  expect(estadoDoTituloDaFatura(fatura, titulo, [creditoQueRemoveu])).toBe('creditado');
});

test('estadoDoTituloDaFatura: as DUAS pernas que impedem o casamento preguicoso', () => {
  const fatura = { status: 'emitida' };
  const v1 = diasDepois(10);
  const v2 = diasDepois(20);

  // Um crédito 'titulo_removido' do título de OUTRO vencimento não credita
  // este -- ele continua em aviso.
  const semTransacaoV1: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 1000,
    transacao_id: null,
    transacao: null,
  };
  const creditoDeOutroVencimento = credito({
    efeito: 'titulo_removido',
    titulo_vencimento: v2,
    titulo_setor_id: SETOR_A,
  });
  expect(estadoDoTituloDaFatura(fatura, semTransacaoV1, [creditoDeOutroVencimento])).toBe('removido_do_caixa');

  // Um crédito de efeito 'titulo_reduzido' sobre ESTE título não o torna
  // 'creditado' -- ele continua 'a receber'.
  const aReceberV1: ReturnType<typeof titulosDaFatura>[number] = {
    vencimento: v1,
    setor_id: SETOR_A,
    valor: 700,
    transacao_id: 'transacao-1',
    transacao: { efetivada: false },
  };
  const creditoReduzido = credito({ efeito: 'titulo_reduzido', titulo_vencimento: v1, titulo_setor_id: SETOR_A });
  expect(estadoDoTituloDaFatura(fatura, aReceberV1, [creditoReduzido])).toBe('a_receber');
});

test('rotuloDeStatusDeFatura: os dois valores para o texto, e desconhecido devolve o proprio valor', () => {
  expect(rotuloDeStatusDeFatura('emitida')).toBe('Emitida');
  expect(rotuloDeStatusDeFatura('cancelada')).toBe('Cancelada');
  expect(rotuloDeStatusDeFatura('valor-desconhecido')).toBe('valor-desconhecido');
});

test('podeAnularFatura: CINCO provas, recebendo os TituloDaFatura que a propria titulosDaFatura devolve', () => {
  const v1 = diasDepois(10);
  const v2 = diasDepois(20);

  const itensNaoRecebidos: ItemDeFatura[] = [
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-1', transacao: { efetivada: false } }),
    item({ vencimento: v2, setor_id: SETOR_A, transacao_id: 'transacao-2', transacao: { efetivada: false } }),
  ];
  const titulosNaoRecebidos = titulosDaFatura(itensNaoRecebidos);

  // Não recebida e sem crédito -> true.
  expect(podeAnularFatura({ status: 'emitida' }, titulosNaoRecebidos, [])).toBe(true);

  // 🔴 A mesma com UM DOS títulos recebido -> false (a prova usa uma fatura de
  // DOIS títulos com só o primeiro efetivado -- com um título só, "algum" e
  // "todos" dariam a mesma resposta).
  const itensUmRecebido: ItemDeFatura[] = [
    item({ vencimento: v1, setor_id: SETOR_A, transacao_id: 'transacao-1', transacao: { efetivada: true } }),
    item({ vencimento: v2, setor_id: SETOR_A, transacao_id: 'transacao-2', transacao: { efetivada: false } }),
  ];
  const titulosUmRecebido = titulosDaFatura(itensUmRecebido);
  expect(podeAnularFatura({ status: 'emitida' }, titulosUmRecebido, [])).toBe(false);

  // A mesma (não recebida) com um crédito -> false.
  expect(podeAnularFatura({ status: 'emitida' }, titulosNaoRecebidos, [credito({})])).toBe(false);

  // 🔴 A mesma emitida há DOIS MESES -> true (N2 -- esta prova é a que fica
  // vermelha se alguém restaurar a régua de calendário).
  const faturaAntiga = { status: 'emitida', emitida_em: mesesAtras(2) };
  expect(podeAnularFatura(faturaAntiga, titulosNaoRecebidos, [])).toBe(true);

  // status = 'cancelada' -> false.
  expect(podeAnularFatura({ status: 'cancelada' }, titulosNaoRecebidos, [])).toBe(false);
});
