import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';
import { escolherFechamento, escolherVencimento, primeiroDiaDoMesSeguinte } from '../src/lib/cicloAberto';

/**
 * PARIDADE DO CICLO ABERTO COM O BANCO (T22, ruling R1).
 *
 * O dia de cada ciclo vem SEMPRE de `ciclo_do_cartao` (a mesma RPC que
 * `useCicloAbertoDoCartao` chama); `lib/cicloAberto.ts` so escolhe O MES. Este
 * teste faz exatamente o que o hook faz -- as quatro perguntas a funcao SQL
 * real, e a escolha pelas funcoes puras -- e confere o resultado contra
 * `gerar_fatura_de_cartao`, que e a DONA da regra de vencimento:
 *   1. gerar a fatura com `p_referencia = fechamento escolhido` grava EXATAMENTE
 *      o fechamento e o vencimento que a tela mostra;
 *   2. `hoje` cai dentro da janela desse ciclo, `(fechamento anterior, fechamento]`.
 */

const COMBOS: Array<[number, number]> = [[20, 10], [20, 28], [5, 25], [28, 1], [1, 28], [28, 28], [15, 15]];
const HOJES = [
  '2026-09-16', '2026-09-20', '2026-09-21', '2026-12-25', '2027-01-31',
  '2027-02-28', '2028-02-29', '2026-01-01', '2026-02-01',
];

async function ciclo(db: PGlite, dia: number, ref: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>('select public.ciclo_do_cartao($1::smallint, $2::date)::text as d', [dia, ref]);
  return rows[0].d;
}

test.describe.configure({ timeout: 240_000 });

test('o ciclo aberto que a tela mostra e o que gerar_fatura_de_cartao grava, e contem hoje', async () => {
  const db = await bancoComMigrationsReais();
  const e = await espacoDeEmpresa(db, 'Acme ciclo');
  let conferidos = 0;
  for (const [diaFech, diaVenc] of COMBOS) {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
       values ($1, $2, 'cartao', $3, $4) returning id`,
      [e.espaco, `Cartao ${diaFech}/${diaVenc}`, diaFech, diaVenc],
    );
    const cartao = rows[0].id;
    for (const hoje of HOJES) {
      const fechamento = escolherFechamento(
        hoje,
        await ciclo(db, diaFech, hoje),
        await ciclo(db, diaFech, primeiroDiaDoMesSeguinte(hoje)),
      );
      const vencimento = escolherVencimento(
        fechamento,
        await ciclo(db, diaVenc, fechamento),
        await ciclo(db, diaVenc, primeiroDiaDoMesSeguinte(fechamento)),
      );
      const caso = `fecha ${diaFech}, vence ${diaVenc}, hoje ${hoje}`;

      const gravada = await comoUsuario(db, e.dono, async () => {
        const { rows: f } = await db.query<{ id: string }>(
          'select public.gerar_fatura_de_cartao($1, $2::date) as id',
          [cartao, fechamento],
        );
        const { rows: r } = await db.query<{ fechamento: string; vencimento: string }>(
          `select fechamento::text as fechamento, vencimento::text as vencimento
             from public.fatura_de_cartao where id = $1`,
          [f[0].id],
        );
        return r[0];
      });
      expect(gravada, caso).toEqual({ fechamento, vencimento });

      const { rows: ant } = await db.query<{ d: string }>(
        `select public.ciclo_do_cartao($1::smallint, ($2::date - interval '1 month')::date)::text as d`,
        [diaFech, fechamento],
      );
      expect(hoje > ant[0].d && hoje <= fechamento, `${caso}: hoje na janela (${ant[0].d}, ${fechamento}]`).toBe(true);
      conferidos += 1;
    }
  }
  // ANCORA POSITIVA: o laco rodou todos os casos (nenhum pulou por vacuidade).
  expect(conferidos).toBe(COMBOS.length * HOJES.length);
  await db.close();
});

test('primeiroDiaDoMesSeguinte vira o ano e recusa data malformada', () => {
  expect(primeiroDiaDoMesSeguinte('2026-12-31')).toBe('2027-01-01');
  expect(primeiroDiaDoMesSeguinte('2027-01-31')).toBe('2027-02-01');
  expect(() => primeiroDiaDoMesSeguinte('31/12/2026')).toThrow();
});
