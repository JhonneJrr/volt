/**
 * T21 rodada 3: PARIDADE REAL entre `hojeNoFuso` (`lib/hojeNoEspaco.ts`) e a
 * funcao do banco `public.hoje_no_espaco(p_espaco)` (0064:313-324).
 *
 * O bloco 1 (`posicao_de_caixa`) corta o efetivado em `hoje_no_espaco`; o
 * extrato corta no hoje que o CLIENTE calcula. Se os dois "hoje" divergem, a
 * mesma conta mostra dois saldos. Este arquivo prova, no PGlite com TODAS as
 * migrations, que o cliente chega ao MESMO dia:
 *
 * (1) pela funcao de verdade: `hoje_no_espaco` e `now()` lidos no MESMO
 *     comando (mesma transacao, logo o mesmo instante), e `hojeNoFuso` aplicado
 *     a esse instante, com o fuso gravado no calendario padrao do espaco;
 * (2) num instante FIXO perto da meia-noite UTC, onde os fusos discordam do dia
 *     UTC, com a MESMA expressao do corpo da funcao (`(ts at time zone fuso)::date`)
 *     -- a funcao le `now()` e nao aceita instante, entao (2) prova a conversao
 *     de fuso nos pontos dificeis e (1) prova a funcao inteira.
 *
 * E prova que o fuso e LEGIVEL por quem e do espaco (a RLS de
 * `calendarios_expediente`), que e a premissa de o cliente poder calcular.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';
import { hojeNoFuso } from '../src/lib/hojeNoEspaco';

const FUSOS = ['America/Sao_Paulo', 'Asia/Tokyo', 'Pacific/Auckland', 'America/Los_Angeles', 'Asia/Kolkata'];

test('hoje_no_espaco: o cliente chega ao MESMO dia que a funcao do banco, fuso por fuso', async () => {
  const db = await bancoComMigrationsReais();
  const e = await espacoDeEmpresa(db, 'Fusos 021');
  for (const fuso of FUSOS) {
    const { affectedRows } = await db.query(
      'update public.calendarios_expediente set fuso = $2 where espaco_id = $1 and padrao', [e.espaco, fuso],
    );
    // ANCORA: o espaco de empresa nasce com calendario padrao (0064), e ele mudou.
    expect(affectedRows, `calendario padrao de ${fuso}`).toBe(1);

    // O fuso e legivel por quem e do espaco -- a leitura que o servico faz.
    const lido = await comoUsuario(db, e.dono, async () => {
      const { rows } = await db.query<{ fuso: string }>(
        'select fuso from public.calendarios_expediente where espaco_id = $1 and padrao', [e.espaco],
      );
      return rows;
    });
    expect(lido).toEqual([{ fuso }]);

    // A funcao de verdade e o instante dela, no MESMO comando.
    const { rows } = await db.query<{ hoje: string; agora: Date }>(
      'select public.hoje_no_espaco($1)::text as hoje, now() as agora', [e.espaco],
    );
    expect(hojeNoFuso(lido[0].fuso, new Date(rows[0].agora)), fuso).toBe(rows[0].hoje);
  }
  await db.close();
});

test('hoje_no_espaco: perto da meia-noite UTC cada fuso tem o SEU dia, igual ao do Postgres', async () => {
  const db = await bancoComMigrationsReais();
  const instantes = [
    '2026-09-16T23:30:00.000Z', // Asia ja virou para 17; America ainda e 16
    '2026-09-16T00:30:00.000Z', // Sao Paulo e Los Angeles ainda sao 15; Asia e 16
    '2026-12-31T11:30:00.000Z', // Auckland (+13 no verao) ja e 01/01/2027
  ];
  const vistos = new Set<string>();
  for (const instante of instantes) {
    for (const fuso of FUSOS) {
      const { rows } = await db.query<{ dia: string }>(
        `select (($1::timestamptz) at time zone $2)::date::text as dia`, [instante, fuso],
      );
      expect(hojeNoFuso(fuso, new Date(instante)), `${fuso} em ${instante}`).toBe(rows[0].dia);
      vistos.add(`${instante}|${rows[0].dia}`);
    }
  }
  // ANCORA: os instantes escolhidos de fato separam os fusos em dias diferentes
  // (se todos dessem o mesmo dia, o teste nao provaria nada).
  expect(hojeNoFuso('Asia/Tokyo', new Date(instantes[0]))).toBe('2026-09-17');
  expect(hojeNoFuso('America/Sao_Paulo', new Date(instantes[0]))).toBe('2026-09-16');
  expect(hojeNoFuso('Pacific/Auckland', new Date(instantes[2]))).toBe('2027-01-01');
  expect(vistos.size).toBeGreaterThan(instantes.length);
  await db.close();
});

test('hojeNoFuso: fuso nulo e o mesmo coalesce da funcao (Sao Paulo); fuso desconhecido LANCA', () => {
  const instante = new Date('2026-09-16T02:00:00.000Z');
  // Ancora: 02:00 UTC e 23:00 de 15/09 em Sao Paulo.
  expect(hojeNoFuso('America/Sao_Paulo', instante)).toBe('2026-09-15');
  expect(hojeNoFuso(null, instante)).toBe('2026-09-15');
  expect(() => hojeNoFuso('Nao/Existe', instante)).toThrow(RangeError);
});
