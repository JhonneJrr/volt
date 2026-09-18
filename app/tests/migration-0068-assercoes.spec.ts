import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * O BLOCO 9 e o BLOCO M da 0068 (fase Contas, setor 12: 12.1, 12.3, 12.4, 12.5).
 *
 * O BLOCO M aborta a migration quando alguma rede do modelo cai. Este arquivo
 * prova, do lado de FORA, que as redes existem no banco construido -- e nao so
 * no texto do plano. Ele NAO substitui a sonda negativa (quebrar de proposito e
 * ver a migration ABORTAR): um teste que le o estado final nao prova que a
 * assercao aborta. As sondas estao no relatorio da T13.
 *
 * TRES REGRAS, as mesmas do BLOCO M:
 *  - privilegio e coluna se medem em `pg_catalog` (`has_table_privilege`,
 *    `pg_attribute`), nunca em `information_schema`, que e filtrada pelo
 *    privilegio de quem consulta;
 *  - busca em corpo de funcao e LINHA A LINHA, fora de comentario;
 *  - todo `expect` negativo tem ancora positiva no mesmo teste.
 *
 * A EPOCA E FIXA EM 0068: as contagens de marcador (8 e 11) sao da 0068 como
 * ela foi construida; uma 0069 que republique uma destas funcoes mudaria o
 * marcador e nao deve deixar este arquivo vermelho.
 *
 * MEDIDO: `bancoComMigrationsReais()` sobe um banco SEM NENHUM ESPACO, logo SEM
 * NENHUM CARGO -- o M-K e VACUAMENTE VERDADEIRO aqui. Quem prova o BLOCO 9 sao
 * os dois testes de cargo abaixo, cada um semeando o seu cenario.
 */

const EPOCA = 68;

const FAMILIA_0067 = [
  'baixar_titulo', 'cancelar_fatura', 'emitir_credito_de_fatura', 'emitir_fatura',
  'estornar_baixa', 'saldo_do_titulo', 'tg_titulo_baixas_contencao', 'tg_titulo_baixas_projetar',
];
const FAMILIA_0068 = [
  'abrir_conciliacao', 'ciclo_do_cartao', 'fechar_conciliacao', 'gerar_fatura_de_cartao',
  'pagar_fatura_de_cartao', 'posicao_de_caixa', 'projecao_de_caixa', 'saldo_efetivado_da_conta',
  'tg_transferencia_morre_em_par', 'titulos_por_faixa', 'transferir_entre_contas',
];
const AGREGACOES = ['posicao_de_caixa', 'projecao_de_caixa', 'saldo_efetivado_da_conta', 'titulos_por_faixa'];

/** `exists` linha a linha, fora de comentario -- o molde do BLOCO M. */
const linhaDeCodigo = (padrao: string) => `exists (
  select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
   where linha ~ '${padrao}' and linha !~ '^\\s*--')`;

/** Marcador: por definicao uma linha de comentario, com UM espaco. */
const marcador = (n: string) => `exists (
  select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
   where linha ~ '^\\s*-- ${n} ')`;

function lerMigration(): string {
  return readFileSync(join(pastaDasMigrations(), '0068_contas_fase2.sql'), 'utf8');
}

test('0068: as 19 funcoes das familias 0067 e 0068 tem UMA assinatura viva cada (M-A)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ proname: string; n: number }>(
    `select p.proname, count(*)::int as n
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      group by p.proname order by p.proname`,
    [[...FAMILIA_0067, ...FAMILIA_0068]],
  );
  // ANCORA POSITIVA: as 19 EXISTEM (senao o `every` abaixo passaria vazio).
  expect(rows.map((r) => r.proname)).toEqual([...FAMILIA_0067, ...FAMILIA_0068].sort());
  expect(rows.filter((r) => r.n !== 1)).toEqual([]);
  await db.close();
});

test('0068: os marcadores -- 8 funcoes com `-- 0067 ` e 11 com `-- 0068 `, e nenhuma 0068 fora da lista (M-B)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const nomesCom = async (n: string) => {
    const { rows } = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and ${marcador(n)} order by p.proname`,
    );
    return rows.map((r) => r.proname);
  };
  expect(await nomesCom('0067')).toEqual([...FAMILIA_0067].sort());
  expect(await nomesCom('0068')).toEqual([...FAMILIA_0068].sort());
  await db.close();
});

test('0068: as quatro tabelas novas nascem com RLS ligada e com policy de leitura (M-C, M-E)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ relname: string; relrowsecurity: boolean; leitura: boolean }>(`
    select c.relname, c.relrowsecurity,
           exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polcmd in ('r','*')) as leitura
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores')
     order by c.relname
  `);
  // ANCORA POSITIVA: as quatro tabelas EXISTEM.
  expect(rows.map((r) => r.relname)).toEqual([
    'conciliacoes', 'fatura_de_cartao', 'fornecedores', 'titulo_baixas',
  ]);
  expect(rows.filter((r) => !r.relrowsecurity || !r.leitura)).toEqual([]);
  await db.close();
});

test('0068: as tres SELADAS nao dao insert/update/delete a authenticated, e o select sobreviveu (M-D)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ nome: string; s: boolean; i: boolean; u: boolean; d: boolean }>(`
    select t.nome,
           has_table_privilege('authenticated', 'public.' || t.nome, 'SELECT') as s,
           has_table_privilege('authenticated', 'public.' || t.nome, 'INSERT') as i,
           has_table_privilege('authenticated', 'public.' || t.nome, 'UPDATE') as u,
           has_table_privilege('authenticated', 'public.' || t.nome, 'DELETE') as d
      from unnest(array['titulo_baixas','conciliacoes','fatura_de_cartao']) as t(nome)
     order by t.nome
  `);
  // ANCORA POSITIVA: o `select` SOBREVIVEU nas tres -- sem ele, "zero escrita"
  // seria sobre o nada.
  expect(rows.map((r) => [r.nome, r.s])).toEqual([
    ['conciliacoes', true], ['fatura_de_cartao', true], ['titulo_baixas', true],
  ]);
  expect(rows.filter((r) => r.i || r.u || r.d)).toEqual([]);
  await db.close();
});

test('0068: `fornecedores` NAO e selada, e isso e deliberado -- os quatro privilegios do CRUD (M-N)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ verbo: string }>(`
    select v.verbo from unnest(array['DELETE','INSERT','SELECT','UPDATE']) as v(verbo)
     where has_table_privilege('authenticated', 'public.fornecedores', v.verbo)
     order by v.verbo
  `);
  expect(rows.map((r) => r.verbo)).toEqual(['DELETE', 'INSERT', 'SELECT', 'UPDATE']);
  await db.close();
});

test('0068: o BLOCO 9 concede os dois verbos ao nivel 1 PROTEGIDO, deixa o do cliente em paz e e NO-OP na segunda vez', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme antiga', false) returning id`,
  );
  //  O retrato de uma empresa de ANTES da 0068: Admin protegido sem os verbos.
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Admin', 'tudo'::public.escopo_cargo,
             '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[], 1, true)
     returning id`, [esp[0].id],
  );
  //  Um cargo nivel 1 do CLIENTE, NAO protegido -- estado que /empresa/cargos produz.
  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Diretoria', 'tudo'::public.escopo_cargo,
             '{lancar}'::public.permissao_cargo[], 1, false)
     returning id`, [esp[0].id],
  );
  //  O retrato de PRODUCAO depois de 17/09: Admin protegido que JA recebeu os
  // dois verbos a mao. O BLOCO 9 nao pode toca-lo.
  const { rows: esp2 } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme ja concedida', false) returning id`,
  );
  const { rows: jaTem } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Admin', 'tudo'::public.escopo_cargo,
             '{lancar,baixar_titulo,conciliar_banco}'::public.permissao_cargo[], 1, true)
     returning id`, [esp2[0].id],
  );

  const tem = async (id: string) => {
    const { rows } = await db.query<{ t: boolean }>(
      `select permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[] as t
         from public.cargos where id = $1`, [id],
    );
    return rows[0].t;
  };
  // ANCORA POSITIVA: nenhum dos dois primeiros tem os verbos AGORA; o terceiro tem.
  expect(await tem(cg[0].id)).toBe(false);
  expect(await tem(cli[0].id)).toBe(false);
  expect(await tem(jaTem[0].id)).toBe(true);

  //  Aplica o MESMO bloco do ARQUIVO -- nao uma reescrita.
  const sql = lerMigration();
  const inicio = sql.indexOf('--  BLOCO 9');
  const fim = sql.indexOf('--  BLOCO M');
  expect(inicio).toBeGreaterThan(0);
  expect(fim).toBeGreaterThan(inicio);
  const bloco9 = sql.slice(inicio, fim);
  expect(bloco9).toContain('where nivel = 1 and protegido');
  //  As instrucoes vao UMA A UMA por `query`: o `affectedRows` do `exec` do
  // PGlite num script de varias instrucoes e ACUMULADO (medido: [1, 2]), e nao
  // diria qual `update` pegou o que.
  const updates = bloco9.match(/^update public\.cargos$[\s\S]*?;$/gm) ?? [];
  expect(updates).toHaveLength(2);
  const aplicar = async () => {
    const afetadas: number[] = [];
    for (const u of updates) afetadas.push((await db.query(u)).affectedRows ?? -1);
    return afetadas;
  };

  // Um update por verbo, cada um pega SO o Admin antigo.
  expect(await aplicar()).toEqual([1, 1]);

  // O protegido RECEBE; o do cliente NAO.
  expect(await tem(cg[0].id)).toBe(true);
  expect(await tem(cli[0].id)).toBe(false);

  //  IDEMPOTENTE: a segunda vez afeta ZERO linhas -- e o estado de producao
  // (o terceiro cargo, ja concedido) nunca foi tocado.
  expect(await aplicar()).toEqual([0, 0]);

  const card = async (id: string) => {
    const { rows } = await db.query<{ n: number }>(
      `select cardinality(permissoes)::int as n from public.cargos where id = $1`, [id],
    );
    return rows[0].n;
  };
  expect(await card(cg[0].id)).toBe(5);
  expect(await card(jaTem[0].id)).toBe(3);
  await db.close();
});

test('0068: empresa criada DEPOIS da migration nasce com os dois verbos no Admin', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@verbo068.local` });
  const espaco = await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_espaco_empresa('Acme nova', '11222333000181') as id`,
    );
    return rows[0].id;
  });
  const { rows } = await db.query<{ t: boolean; protegido: boolean }>(`
    select permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[] as t,
           protegido
      from public.cargos where espaco_id = $1 and nivel = 1
  `, [espaco]);
  // ANCORA POSITIVA: o Admin protegido existe.
  expect(rows).toHaveLength(1);
  expect(rows[0].protegido).toBe(true);
  expect(rows[0].t).toBe(true);
  await db.close();
});

test('0068: as quatro agregacoes sao definer, copiaram o predicado da policy e nenhuma chama posso_no_setor (M-H, M-G)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{
    proname: string; definer: boolean; meus: boolean; tudo: boolean;
    setores: boolean; semSetor: boolean; possoNoSetor: boolean;
  }>(
    `select p.proname, p.prosecdef as definer,
            ${linhaDeCodigo('espacos_meus\\(\\)')} as meus,
            ${linhaDeCodigo('espacos_escopo_tudo\\(\\)')} as tudo,
            ${linhaDeCodigo('meus_setores\\(\\)')} as setores,
            ${linhaDeCodigo('espacos_sem_setor\\(\\)')} as "semSetor",
            ${linhaDeCodigo('posso_no_setor')} as "possoNoSetor"
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [AGREGACOES],
  );
  // ANCORA POSITIVA: as quatro EXISTEM e cada uma tem as quatro pernas.
  expect(rows.map((r) => r.proname)).toEqual(AGREGACOES);
  for (const f of rows) {
    expect([f.definer, f.meus, f.tudo, f.setores, f.semSetor], f.proname).toEqual([true, true, true, true, true]);
  }
  expect(rows.filter((r) => r.possoNoSetor).map((r) => r.proname)).toEqual([]);
  await db.close();
});

test('0068: nenhuma funcao nova da 0068 usa current_date em linha de codigo (M-I)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ proname: string; usa: boolean }>(`
    select p.proname, ${linhaDeCodigo('current_date')} as usa
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and ${marcador('0068')}
     order by p.proname
  `);
  // ANCORA POSITIVA: as 11 funcoes marcadas estao aqui para examinar.
  expect(rows).toHaveLength(11);
  expect(rows.filter((r) => r.usa).map((r) => r.proname)).toEqual([]);
  await db.close();
});

test('0068: a view titulos_em_aberto tem security_invoker LIGADO (M-L)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ relkind: string; opcoes: string[] | null }>(`
    select c.relkind, c.reloptions as opcoes
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
  `);
  // ANCORA POSITIVA: a view EXISTE.
  expect(rows).toHaveLength(1);
  expect(rows[0].relkind).toBe('v');
  expect(rows[0].opcoes ?? []).toContain('security_invoker=true');
  await db.close();
});

test('0068: as colunas novas sao NULAVEIS e os indices da onda existem na tabela certa (M-F, M-J)', async () => {
  const db = await bancoComMigrationsReais(EPOCA);
  const { rows } = await db.query<{ tabela: string; coluna: string; notnull: boolean }>(`
    select c.relname as tabela, a.attname as coluna, a.attnotnull as notnull
      from pg_catalog.pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
       and ( (c.relname = 'transacoes' and a.attname in ('transferencia_id','fornecedor_id'))
          or (c.relname = 'contas' and a.attname in ('dia_fechamento','dia_vencimento')) )
     order by 1, 2
  `);
  // ANCORA POSITIVA: as quatro colunas EXISTEM.
  expect(rows.map((r) => `${r.tabela}.${r.coluna}`)).toEqual([
    'contas.dia_fechamento', 'contas.dia_vencimento',
    'transacoes.fornecedor_id', 'transacoes.transferencia_id',
  ]);
  expect(rows.filter((r) => r.notnull)).toEqual([]);

  const { rows: idx } = await db.query<{ indice: string; tabela: string }>(`
    select i.relname as indice, t.relname as tabela
      from pg_index x
      join pg_class i on i.oid = x.indexrelid
      join pg_class t on t.oid = x.indrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'public'
       and i.relname in ('idx_transacoes_transferencia','idx_transacoes_fornecedor',
                         'uq_conciliacoes_aberta','uq_fatura_de_cartao_ciclo')
     order by 1
  `);
  expect(idx.map((r) => `${r.indice}@${r.tabela}`)).toEqual([
    'idx_transacoes_fornecedor@transacoes',
    'idx_transacoes_transferencia@transacoes',
    'uq_conciliacoes_aberta@conciliacoes',
    'uq_fatura_de_cartao_ciclo@fatura_de_cartao',
  ]);
  await db.close();
});

test('0068: o arquivo tem UM commit, e o BLOCO M e o ultimo executavel antes dele', () => {
  const sql = lerMigration();
  const commits = sql.match(/^commit;$/gm) ?? [];
  expect(commits).toHaveLength(1);
  const posBloco9 = sql.indexOf('--  BLOCO 9');
  const posBlocoM = sql.indexOf('--  BLOCO M');
  const posCommit = sql.search(/^commit;$/m);
  // ANCORA POSITIVA: os tres marcos existem e estao na ordem.
  expect(posBloco9).toBeGreaterThan(0);
  expect(posBlocoM).toBeGreaterThan(posBloco9);
  expect(posCommit).toBeGreaterThan(posBlocoM);
  // Entre o fim do `do $$` do BLOCO M e o `commit;` so ha comentario.
  const fimDoBlocoM = sql.lastIndexOf('end $$;', posCommit);
  expect(fimDoBlocoM).toBeGreaterThan(posBlocoM);
  const entre = sql.slice(fimDoBlocoM + 'end $$;'.length, posCommit);
  const executavel = entre.split('\n').filter((l) => l.trim() !== '' && !/^\s*--/.test(l));
  expect(executavel).toEqual([]);
});

test('0068: o arquivo e ASCII puro', () => {
  const bytes = readFileSync(join(pastaDasMigrations(), '0068_contas_fase2.sql'));
  // ANCORA POSITIVA: o arquivo nao esta vazio.
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.filter((b) => b > 127).length).toBe(0);
});
