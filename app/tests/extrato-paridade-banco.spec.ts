/**
 * T21 rodada 2 (`12.4`): PARIDADE REAL do extrato com o banco.
 *
 * O extrato mostra SALDO ANTERIOR -> movimentos -> SALDO FINAL. Os dois saldos
 * sao do banco (`saldo_efetivado_da_conta`, 0068 bloco 6); as linhas saem de
 * `montarExtrato` (`lib/extrato.ts`). Este teste prova, no PGlite com TODAS as
 * migrations, sob a RLS do dono, que
 *
 *     saldo_anterior(vespera) + soma(movimentos ate o corte) == saldo_efetivado_da_conta(corte)
 *
 * com a funcao SQL de verdade do outro lado -- nunca um numero digitado.
 *
 * O cenario cobre as pernas que ja erraram ou podem errar:
 * - movimento ANTES da janela (entra so pelo saldo anterior);
 * - lancamento efetivado direto DENTRO da janela;
 * - lancamento efetivado com data FUTURA (agendado: fora do saldo de hoje);
 * - baixa com JUROS e MULTA (o que andou) e com DESCONTO (que nao andou);
 * - baixa CRUZADA: titulo de OUTRA conta baixado NESTA (entra) e titulo DESTA
 *   conta baixado na outra (nao entra, e nao pode reaparecer pelo face);
 * - baixa ANTES da janela.
 *
 * As linhas sao lidas com as MESMAS colunas dos servicos (`COLUNAS_*` de
 * `financeiroLinhas.ts`) e passam pelos MESMOS mapeadores.
 */
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';
import {
  conferirComOBanco,
  corteDoExtrato,
  montarExtrato,
  separarAgendados,
  somaAssinadaEmCentavos,
  vesperaDe,
} from '../src/lib/extrato';
import {
  COLUNAS_BAIXA,
  COLUNAS_MOVIMENTO_DIRETO,
  mapearBaixaDoExtrato,
  mapearMovimentoDireto,
  mapearSaldoEfetivado,
} from '../src/lib/services/financeiroLinhas';
import type { LinhaBaixaDoExtrato, LinhaMovimentoDireto } from '../src/lib/services/financeiroLinhas';

const HOJE = '2026-09-16';
const JANELA = { dataInicio: '2026-09-01', dataFim: '2026-09-30' };

async function transacao(
  db: PGlite,
  p: { espaco: string; conta: string; dono: string; tipo: 'entrada' | 'saida'; valor: number; data: string; efetivada: boolean; descricao: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, $4, $5, $6::date, $7, $8) returning id`,
    [p.espaco, p.conta, p.valor, p.tipo, p.descricao, p.data, p.efetivada, p.dono],
  );
  return rows[0].id;
}

async function baixa(
  db: PGlite,
  p: { espaco: string; titulo: string; conta: string; dono: string; data: string; principal: number; juros?: number; multa?: number; desconto?: number },
): Promise<void> {
  await db.query(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, criado_por)
     values ($1, $2, $3::date, $4, $5, $6, $7, $8, 'manual', $9)`,
    [p.espaco, p.titulo, p.data, p.principal, p.juros ?? 0, p.multa ?? 0, p.desconto ?? 0, p.conta, p.dono],
  );
}

/** As duas pernas, lidas como o serviço lê (mesmas colunas, mesmos mapeadores), sob a RLS de quem olha. */
async function lerPernas(db: PGlite, espaco: string, conta: string) {
  const { rows: rb } = await db.query<LinhaBaixaDoExtrato>(
    `select ${COLUNAS_BAIXA.split(',').map((c) => `b.${c.trim()}`).join(', ')},
            json_build_object('tipo', t.tipo, 'descricao', t.descricao, 'setor_id', t.setor_id,
                              'categoria_id', t.categoria_id, 'transferencia_id', t.transferencia_id) as transacao
       from public.titulo_baixas b
       join public.transacoes t on t.id = b.transacao_id
      where b.espaco_id = $1 and b.conta_id = $2
        and b.data_baixa between $3::date and $4::date`,
    [espaco, conta, JANELA.dataInicio, JANELA.dataFim],
  );
  //  A perna (b) com o `not exists` que o anti-join `titulo_baixas=is.null`
  //  do PostgREST traduz.
  const { rows: rd } = await db.query<LinhaMovimentoDireto>(
    `select ${COLUNAS_MOVIMENTO_DIRETO.split(',').map((c) => `t.${c.trim()}`).join(', ')}
       from public.transacoes t
      where t.espaco_id = $1 and t.conta_id = $2 and t.efetivada
        and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
        and t.data between $3::date and $4::date`,
    [espaco, conta, JANELA.dataInicio, JANELA.dataFim],
  );
  const toIso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
  return {
    baixas: rb.map((l) => mapearBaixaDoExtrato({ ...l, data_baixa: toIso(l.data_baixa) })),
    diretos: rd.map((l) => mapearMovimentoDireto({ ...l, data: toIso(l.data) })),
  };
}

async function saldoDoBanco(db: PGlite, conta: string, ate: string): Promise<number> {
  const { rows } = await db.query<{ s: string }>(
    'select public.saldo_efetivado_da_conta($1, $2::date)::text as s', [conta, ate],
  );
  return mapearSaldoEfetivado(rows[0].s);
}

test('12.4: saldo anterior (do banco) + movimentos do extrato == saldo_efetivado_da_conta no corte', async () => {
  const db = await bancoComMigrationsReais();
  const e = await espacoDeEmpresa(db, 'Extrato 021');
  const A = e.conta;
  await db.query('update public.contas set saldo_inicial = 1000 where id = $1', [A]);
  const { rows: cb } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1, 'Outra', 'banco', 0) returning id`,
    [e.espaco],
  );
  const B = cb[0].id;
  const base = { espaco: e.espaco, dono: e.dono };

  // ANTES da janela: um direto e uma baixa -- so pelo saldo anterior.
  await transacao(db, { ...base, conta: A, tipo: 'entrada', valor: 500, data: '2026-08-20', efetivada: true, descricao: 'Antes' });
  const velho = await transacao(db, { ...base, conta: A, tipo: 'saida', valor: 50, data: '2026-08-10', efetivada: false, descricao: 'Titulo velho' });
  await baixa(db, { ...base, titulo: velho, conta: A, data: '2026-08-25', principal: 50 });

  // DENTRO da janela: direto efetivado.
  await transacao(db, { ...base, conta: A, tipo: 'entrada', valor: 305, data: '2026-09-05', efetivada: true, descricao: 'Venda balcao' });
  // Baixa com JUROS e MULTA (andou 105 + 2) e DESCONTO (nao andou).
  const aluguel = await transacao(db, { ...base, conta: A, tipo: 'saida', valor: 300, data: '2026-09-10', efetivada: false, descricao: 'Aluguel' });
  await baixa(db, { ...base, titulo: aluguel, conta: A, data: '2026-09-12', principal: 100, juros: 5, multa: 2, desconto: 10 });
  // Baixa CRUZADA que ENTRA: titulo da conta B, baixado na A.
  const deB = await transacao(db, { ...base, conta: B, tipo: 'entrada', valor: 200, data: '2026-09-08', efetivada: false, descricao: 'Recebivel de B' });
  await baixa(db, { ...base, titulo: deB, conta: A, data: '2026-09-14', principal: 150 });
  // Baixa CRUZADA que NAO entra: titulo da A, liquidado INTEIRO na conta B. Ele
  // vira `efetivada = true` pelo gatilho da 0067 e NAO pode voltar pelo face.
  const daA = await transacao(db, { ...base, conta: A, tipo: 'entrada', valor: 400, data: '2026-09-09', efetivada: false, descricao: 'Liquidado em B' });
  await baixa(db, { ...base, titulo: daA, conta: B, data: '2026-09-13', principal: 400 });

  // FUTURO dentro da janela: direto efetivado pre-datado -- agendado.
  await transacao(db, { ...base, conta: A, tipo: 'saida', valor: 40, data: '2026-09-25', efetivada: true, descricao: 'Debito agendado' });

  await comoUsuario(db, e.dono, async () => {
    const pernas = await lerPernas(db, e.espaco, A);
    const linhas = montarExtrato(pernas);
    const corte = corteDoExtrato(JANELA, HOJE);
    const { movimentos, agendados } = separarAgendados(linhas, corte);

    // ANCORA POSITIVA: o cenario montou o que foi pedido.
    expect(movimentos.map((l) => [l.descricao, l.valor]).sort()).toEqual([
      ['Aluguel', 107],
      ['Recebivel de B', 150],
      ['Venda balcao', 305],
    ]);
    expect(agendados.map((l) => l.descricao)).toEqual(['Debito agendado']);
    // O titulo liquidado na OUTRA conta nao aparece nesta, nem pelo face.
    expect(linhas.some((l) => l.descricao === 'Liquidado em B')).toBe(false);

    const anterior = await saldoDoBanco(db, A, vesperaDe(JANELA.dataInicio));
    const final = await saldoDoBanco(db, A, corte);
    // O saldo anterior e 1000 + 500 - 50 = 1450 (conferencia do cenario).
    expect(anterior).toBe(1450);
    // 🔴 A PARIDADE: anterior + movimentos == a funcao SQL no corte.
    //  (Pela MESMA funcao que a tela usa para dizer se o extrato fecha.)
    const conferencia = conferirComOBanco(anterior, movimentos, final);
    expect(conferencia.calculadoCentavos).toBe(Math.round(final * 100));
    expect(conferencia.fecha).toBe(true);
    // E o agendado NAO esta no saldo de hoje: so no do fim da janela.
    const noFimDaJanela = await saldoDoBanco(db, A, JANELA.dataFim);
    expect(Math.round(noFimDaJanela * 100)).toBe(Math.round(final * 100) + somaAssinadaEmCentavos(agendados));
  });
  await db.close();
});
