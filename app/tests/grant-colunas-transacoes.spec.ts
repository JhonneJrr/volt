import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';

/**
 * PARIDADE GERAL do grant fino de colunas de `public.transacoes` -- a rede do
 * FUTURO, e ela nao existe em nenhum outro lugar.
 *
 * A `0068` (bloco do grant fino) revoga insert/update de TABELA em
 * `transacoes` e reconcede uma lista de colunas derivada de `pg_attribute`,
 * menos `transferencia_id`. A assercao que vive dentro da 0068 so enxerga a
 * lista no momento em que ela roda: coluna criada DEPOIS -- numa 0069, por
 * exemplo -- ela nao ve, por construcao. E coluna nova nao herda privilegio
 * nenhum (`alter default privileges` so age em tabela NOVA), entao ela nasceria
 * SO-LEITURA para o cliente com a migration verde, e o app descobriria em
 * producao que um campo parou de salvar.
 *
 * Este spec roda contra `bancoComMigrationsReais()` SEM NUMERO -- todas as
 * migrations do disco -- e por isso roda DEPOIS de qualquer migration futura.
 * 🔴 NAO fixe a epoca aqui: com numero, ele deixa de ver o futuro e vira teatro.
 *
 * 🔴 A LISTA DE EXCLUSAO E EXPLICITA E CURTA DE PROPOSITO. Hoje so
 * `transferencia_id` e fechada ao cliente (e do banco: quem escreve e
 * `transferir_entre_contas`). Uma coluna futura fechada DE PROPOSITO vai deixar
 * este teste vermelho ate alguem acrescenta-la a `FECHADAS` -- e isso e o
 * desenho, nao atrito: fechar coluna ao cliente e decisao, e tem de ser
 * consciente e aparecer no diff deste arquivo.
 */
const FECHADAS = ['transferencia_id'];

test('grant fino: toda coluna de transacoes, menos as FECHADAS, tem insert E update para authenticated', async () => {
  const db = await bancoComMigrationsReais();

  const { rows } = await db.query<{ attname: string; ins: boolean; upd: boolean }>(
    `select a.attname,
            has_column_privilege('authenticated', 'public.transacoes', a.attname, 'insert') as ins,
            has_column_privilege('authenticated', 'public.transacoes', a.attname, 'update') as upd
       from pg_catalog.pg_attribute a
      where a.attrelid = 'public.transacoes'::regclass
        and a.attnum > 0
        and not a.attisdropped
      order by a.attnum`,
  );
  // `pg_attribute`, nunca `information_schema.columns`: a segunda e FILTRADA
  // POR PRIVILEGIO e esconderia exatamente a coluna que se quer pegar.

  // ANCORA 1: a consulta mede alguma coisa. Com `regclass` resolvendo para a
  // tabela errada, ou lista vazia, o `filter` abaixo daria [] e passaria.
  expect(rows.length).toBeGreaterThan(0);
  const porNome = new Map(rows.map((r) => [r.attname, r]));

  // ANCORA 2: coluna legitima esta ABERTA (o grant fino nao fechou demais).
  expect(porNome.get('valor')).toMatchObject({ ins: true, upd: true });

  // ANCORA 3: 🔴 `transferencia_id` esta FECHADA. Sem esta, um `grant insert,
  // update on table public.transacoes` que REABRISSE TUDO deixaria o resto do
  // teste verde, e o escalonamento de privilegio da T10 (membro plantando o
  // discriminador do par e destruindo as pernas do dono pelo gatilho) voltaria
  // sem ninguem ver.
  expect(porNome.get('transferencia_id')).toMatchObject({ ins: false, upd: false });

  // A PARIDADE: nenhuma coluna fora de FECHADAS sem os dois privilegios. O
  // `toEqual([])` imprime o NOME da coluna faltando quando fica vermelho.
  const semPrivilegio = rows
    .filter((r) => !FECHADAS.includes(r.attname))
    .filter((r) => !(r.ins && r.upd))
    .map((r) => r.attname);
  expect(semPrivilegio).toEqual([]);

  await db.close();
});
