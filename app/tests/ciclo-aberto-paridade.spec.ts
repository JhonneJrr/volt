import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';
import {
  escolherFechamento,
  escolherUltimoFechamento,
  escolherVencimento,
  faturaSobrepostaAoCiclo,
  primeiroDiaDoMesAnterior,
  primeiroDiaDoMesSeguinte,
} from '../src/lib/cicloAberto';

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
  /**
   * 🔴 ADAPTADO PELA 0069 -- UM CARTAO NOVO POR CASO, e por COMANDO de geracao.
   *
   * Ate a 0068 este laco reusava UM cartao por combo e gerava fatura para
   * NOVE `hoje` diferentes (de 2026 a 2028) nele, mais a do ultimo ciclo
   * fechado de cada um -- dezoito faturas de ciclos soltos no mesmo cartao. A
   * 0069 (item 68) fez `gerar_fatura_de_cartao` RECUSAR ciclo cujo intervalo se
   * SOBREPOE ao de uma fatura ja emitida do mesmo cartao, espelhando
   * `faturaSobrepostaAoCiclo` -- inclusive a perna CONSERVADORA `alcanca`, que
   * barra gerar um ciclo ANTERIOR quando ja existe fatura do seguinte.
   *
   * 🔴 O QUE ESTE TESTE MEDE NAO MUDOU: a paridade entre a conta de ciclo da
   * TELA e a do BANCO, caso a caso. O acumulo de faturas era ARTEFATO DA
   * FIXTURE, nunca parte da regra -- nenhum cartao de verdade tem fatura de
   * 2026, 2027 e 2028 abertas ao mesmo tempo. Cartao novo por comando devolve a
   * cada caso o banco limpo que ele sempre presumiu, e a guarda nova da 0069
   * continua provada, do lado positivo, em `migration-0069-fatura-cartao`.
   */
  const novoCartao = async (rotulo: string, diaFech: number, diaVenc: number) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
       values ($1, $2, 'cartao', $3, $4) returning id`,
      [e.espaco, `Cartao ${rotulo}`, diaFech, diaVenc],
    );
    return rows[0].id;
  };

  for (const [diaFech, diaVenc] of COMBOS) {
    for (const hoje of HOJES) {
      const cartao = await novoCartao(`${diaFech}/${diaVenc} ${hoje}`, diaFech, diaVenc);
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

      //  C1 (rodada 1): o ULTIMO CICLO FECHADO -- a referencia de "Gerar". E
      //  exatamente o fechamento anterior ao ciclo aberto, e e ANTES de hoje.
      const ultimo = escolherUltimoFechamento(
        hoje,
        await ciclo(db, diaFech, hoje),
        await ciclo(db, diaFech, primeiroDiaDoMesAnterior(hoje)),
      );
      expect(ultimo, `${caso}: ultimo fechado`).toBe(ant[0].d);
      expect(ultimo < hoje, `${caso}: ultimo fechado e antes de hoje`).toBe(true);
      //  CARTAO NOVO TAMBEM AQUI: gerar o ciclo ANTERIOR no cartao que ja tem a
      // fatura do ciclo aberto e exatamente o caso que a perna `alcanca` da
      // 0069 barra -- e o que se quer medir nesta linha e a conta do ultimo
      // ciclo fechado, nao a guarda de sobreposicao.
      const cartaoDoUltimo = await novoCartao(`${diaFech}/${diaVenc} ${hoje} U`, diaFech, diaVenc);
      const gravadaDoUltimo = await comoUsuario(db, e.dono, async () => {
        const { rows: f } = await db.query<{ id: string }>(
          'select public.gerar_fatura_de_cartao($1, $2::date) as id',
          [cartaoDoUltimo, ultimo],
        );
        const { rows: r } = await db.query<{ fechamento: string }>(
          'select fechamento::text as fechamento from public.fatura_de_cartao where id = $1',
          [f[0].id],
        );
        return r[0].fechamento;
      });
      expect(gravadaDoUltimo, `${caso}: gerar com o ultimo grava o ciclo FECHADO`).toBe(ultimo);
      conferidos += 1;
    }
  }
  // ANCORA POSITIVA: o laco rodou todos os casos (nenhum pulou por vacuidade).
  expect(conferidos).toBe(COMBOS.length * HOJES.length);
  await db.close();
});

test('primeiroDiaDoMesAnterior vira o ano para tras; ultimo fechamento no proprio dia ainda e o anterior', () => {
  expect(primeiroDiaDoMesAnterior('2027-01-10')).toBe('2026-12-01');
  expect(primeiroDiaDoMesAnterior('2026-09-16')).toBe('2026-08-01');
  expect(escolherUltimoFechamento('2026-09-20', '2026-09-20', '2026-08-20')).toBe('2026-08-20');
  expect(escolherUltimoFechamento('2026-09-21', '2026-09-20', '2026-08-20')).toBe('2026-09-20');
});

test('primeiroDiaDoMesSeguinte vira o ano e recusa data malformada', () => {
  expect(primeiroDiaDoMesSeguinte('2026-12-31')).toBe('2027-01-01');
  expect(primeiroDiaDoMesSeguinte('2027-01-31')).toBe('2027-02-01');
  expect(() => primeiroDiaDoMesSeguinte('31/12/2026')).toThrow();
});

test('rodada 2: fatura de outro dia de fechamento que cobre parte do ciclo novo e SOBREPOSICAO', () => {
  const ultimo = '2026-09-20';
  const anterior = '2026-08-20';
  // A propria fatura do ciclo nao e sobreposicao (ancora).
  expect(faturaSobrepostaAoCiclo([{ fechamento: '2026-09-20' }], ultimo, anterior)).toBeNull();
  // Fechou no dia VELHO (15) dentro da janela nova (20/08, 20/09]: sobrepoe.
  expect(faturaSobrepostaAoCiclo([{ fechamento: '2026-09-15' }], ultimo, anterior)).toEqual({ fechamento: '2026-09-15' });
  // Fechou no dia velho 25/08: dentro da janela nova tambem.
  expect(faturaSobrepostaAoCiclo([{ fechamento: '2026-08-25' }], ultimo, anterior)).toEqual({ fechamento: '2026-08-25' });
  // Fechou DEPOIS (25/09): a janela dela alcanca 20/09 -- sobrepoe.
  expect(faturaSobrepostaAoCiclo([{ fechamento: '2026-09-25' }], ultimo, anterior)).toEqual({ fechamento: '2026-09-25' });
  // Ciclos antigos, fora da janela, nao sobrepoem.
  expect(faturaSobrepostaAoCiclo([{ fechamento: '2026-08-20' }, { fechamento: '2026-07-20' }], ultimo, anterior)).toBeNull();
});
