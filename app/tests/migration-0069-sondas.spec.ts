import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';
import {
  baixarDireto, espacoDeEmpresa, semearTituloEm, simularPagamentoNaCorrida,
} from './helpers/financeiro-fabricas';

/**
 * AS SONDAS DA 0069 -- cada regra da migration QUEBRADA DE PROPOSITO numa
 * COPIA EM MEMORIA, para provar que a rede que a vigia realmente pega.
 *
 * 🔴 POR QUE ISTO E UM SPEC, e nao um script de fora: sonda que roda uma vez na
 * mao e some do repositorio nao protege ninguem amanha. Aqui ela fica commitada
 * e roda no CI junto com o resto.
 *
 * 🔴 COMO A COPIA EM MEMORIA FUNCIONA: o banco sobe com as migrations ATE A
 * 0068 (`bancoComMigrationsReais(68)`) e a 0069 e aplicada DEPOIS, por
 * `db.exec`, com o texto do arquivo MUTADO em memoria. O arquivo no disco nunca
 * e tocado -- a primeira versao destas sondas reescrevia o arquivo e restaurava
 * no `finally`, e isso e uma corrida esperando acontecer com qualquer outra
 * coisa que leia a migration ao mesmo tempo.
 *
 * DUAS FAMILIAS:
 *  - `M-*`  -- quebram o que uma ASSERCAO do BLOCO M vigia. A prova e a
 *              migration ABORTAR, com a mensagem daquela assercao;
 *  - `S-*`  -- quebram uma GUARDA de dominio. A prova e o banco ACEITAR o que
 *              deveria recusar (e o teste falha se ele recusar mesmo assim, o
 *              que significaria que a sonda nao estava medindo nada).
 */

const SQL_0069 = readFileSync(join(pastaDasMigrations(), '0069_contas_travas.sql'), 'utf8');

/** Troca EXATA e UNICA. Se a ancora nao casar 1x, a sonda explode -- e isso e
 *  metade do valor dela: ancora que nao casa mais e regra que mudou de forma. */
function mutar(pares: Array<[string, string]>): string {
  let t = SQL_0069;
  for (const [de, para] of pares) {
    const partes = t.split(de);
    expect(partes.length, `a ancora da sonda casa 1x:\n${de.slice(0, 120)}`).toBe(2);
    t = partes[0] + para + partes[1];
  }
  return t;
}

/** Aplica a 0069 mutada sobre um banco na epoca 0068 e devolve o erro. */
async function abortaCom(pares: Array<[string, string]>): Promise<string> {
  const db = await bancoComMigrationsReais(68);
  const erro = await erroDe(() => db.exec(mutar(pares)));
  await db.close();
  return erro.message;
}

// ── AS ASSERCOES DO BLOCO M ────────────────────────────────────────────────

test('sonda M-A: uma sobrecarga viva de `baixar_titulo` aborta a migration', async () => {
  const msg = await abortaCom([[
    '--  BLOCO M -- AS ASSERCOES.',
    `create or replace function public.baixar_titulo(p_transacao uuid)
returns jsonb language sql as $sonda$ select '{}'::jsonb $sonda$;

--  BLOCO M -- AS ASSERCOES.`,
  ]]);
  console.log('[M-A]', msg);
  expect(msg).toContain('M-A');
  expect(msg).toContain('mais de uma assinatura viva');
});

test('sonda M-B: sem o marcador `-- 0069 ` a migration aborta', async () => {
  const msg = await abortaCom([[
    '  -- 0069 -- republicada: recusa data futura e periodo conciliado fechado\n',
    '',
  ]]);
  console.log('[M-B]', msg);
  expect(msg).toContain('M-B');
  expect(msg).toContain('esperava 5 funcoes com o marcador 0069');
});

test('sonda M-C: sem o `for update` de `baixar_titulo` a migration aborta', async () => {
  const msg = await abortaCom([[
    `    from public.transacoes t where t.id = p_transacao
     for update;`,
    '    from public.transacoes t where t.id = p_transacao;',
  ]]);
  console.log('[M-C]', msg);
  expect(msg).toContain('M-C');
  expect(msg).toContain('duas baixas simultaneas voltam a passar juntas');
});

test('sonda M-D: gatilho sem `security definer` aborta a migration', async () => {
  const msg = await abortaCom([[
    `returns trigger
language plpgsql
security definer
set search_path = ''`,
    `returns trigger
language plpgsql
set search_path = ''`,
  ]]);
  console.log('[M-D/definer]', msg);
  expect(msg).toContain('M-D');
  expect(msg).toContain('security definer com search_path vazio');
});

test('sonda M-D: gatilho SEM a lista de colunas (`update` inteiro) aborta', async () => {
  const msg = await abortaCom([[
    '  before update of valor, tipo on public.transacoes',
    '  before update on public.transacoes',
  ]]);
  console.log('[M-D/colunas]', msg);
  expect(msg).toContain('M-D');
  expect(msg).toContain('before update of (valor, tipo)');
});

/**
 * 🔴 A M-D CONFERIA SO `tgtype` E `array_length(tgattr) = 2`: um gatilho
 * `update of data, descricao`, ou um que chamasse OUTRA funcao, deixava a
 * assercao verde sem a protecao. Agora ela exige a FUNCAO (`tgfoid`) e o
 * CONJUNTO EXATO das colunas ({tipo, valor}, nomes lidos de `pg_attribute`).
 * As tres sondas abaixo sao as entradas que ela tem de reprovar -- e a quarta
 * e a perna que tem de passar (o gatilho certo).
 */
test('sonda M-D: gatilho `update of data, descricao` (duas colunas ERRADAS) aborta', async () => {
  const msg = await abortaCom([[
    '  before update of valor, tipo on public.transacoes',
    '  before update of data, descricao on public.transacoes',
  ]]);
  console.log('[M-D/colunas-erradas]', msg);
  expect(msg).toContain('M-D');
  expect(msg).toContain('before update of (valor, tipo)');
});

test('sonda M-D: gatilho com as colunas certas MAIS UMA (`valor, tipo, data`) aborta', async () => {
  const msg = await abortaCom([[
    '  before update of valor, tipo on public.transacoes',
    '  before update of valor, tipo, data on public.transacoes',
  ]]);
  console.log('[M-D/coluna-a-mais]', msg);
  expect(msg).toContain('M-D');
  expect(msg).toContain('before update of (valor, tipo)');
});

test('sonda M-D: gatilho que executa OUTRA funcao aborta', async () => {
  const msg = await abortaCom([[
    `create trigger tg_transacoes_trava_com_baixa
  before update of valor, tipo on public.transacoes
  for each row execute function public.tg_transacoes_trava_com_baixa();`,
    `create function public.tg_sonda_outra_funcao() returns trigger
language plpgsql as $sonda$ begin return new; end $sonda$;
create trigger tg_transacoes_trava_com_baixa
  before update of valor, tipo on public.transacoes
  for each row execute function public.tg_sonda_outra_funcao();`,
  ]]);
  console.log('[M-D/outra-funcao]', msg);
  expect(msg).toContain('M-D');
  expect(msg).toContain('nao executa a funcao public.tg_transacoes_trava_com_baixa');
});

test('sonda M-D: o gatilho CERTO passa, e o catalogo confirma funcao e colunas', async () => {
  //  SEM MUTACAO: a migration inteira, com o BLOCO M, aplica sem erro. Se a
  // assercao reprovasse o gatilho certo, o `exec` levantaria e o teste morreria
  // aqui com a mensagem dela.
  const db = await bancoComSonda([]);
  const { rows } = await db.query<{ funcao: string; colunas: string }>(
    `select fp.proname as funcao,
            (select string_agg(a.attname::text, ',' order by a.attname::text)
               from pg_catalog.pg_attribute a
              where a.attrelid = g.tgrelid and a.attnum = any (g.tgattr::int2[])) as colunas
       from pg_trigger g join pg_proc fp on fp.oid = g.tgfoid
      where g.tgname = 'tg_transacoes_trava_com_baixa' and not g.tgisinternal`,
  );
  console.log('[M-D/certo]', JSON.stringify(rows));
  expect(rows).toEqual([{ funcao: 'tg_transacoes_trava_com_baixa', colunas: 'tipo,valor' }]);
  await db.close();
});

/**
 * 🔴 A PRIMEIRA VERSAO DESTA SONDA MEDIA OUTRA COISA. Ela tirava a VIRGULA de
 * `t.transferencia_id,` para "apagar" a coluna, e a migration abortava com
 * `syntax error at or near "."` -- um erro do PARSER, nao a assercao. Sonda que
 * quebra a SINTAXE nao prova rede nenhuma: qualquer assercao passaria por ela.
 * A mutacao certa apaga a LINHA da coluna e deixa o SQL valido.
 */
test('sonda M-E: view sem `criado_por` aborta a migration', async () => {
  const msg = await abortaCom([[
    `    t.transferencia_id,
    --  0069 -- O AUTOR DA LINHA (item 72). ULTIMA COLUNA, obrigatoriamente.
    -- Nao vaza nada que a linha ja nao entregue: quem alcanca a linha da view
    -- alcanca a linha em \`transacoes\`, que tem esta mesma coluna desde a 0023.
    t.criado_por
  from public.transacoes t;`,
    `    t.transferencia_id
  from public.transacoes t;`,
  ]]);
  console.log('[M-E/criado_por]', msg);
  expect(msg).toContain('M-E');
  expect(msg).toContain('sem a coluna criado_por');
});

test('sonda M-E: view que perde o `security_invoker` aborta a migration', async () => {
  const msg = await abortaCom([[
    `create or replace view public.titulos_em_aberto
with (security_invoker = true)`,
    `create or replace view public.titulos_em_aberto
with (security_invoker = false)`,
  ]]);
  console.log('[M-E/invoker]', msg);
  expect(msg).toContain('M-E');
  expect(msg).toContain('perdeu o security_invoker');
});

test('sonda M-F: `execute` para `anon` aborta a migration', async () => {
  const msg = await abortaCom([[
    'revoke all on function public.tg_transacoes_trava_com_baixa() from public, anon;',
    `revoke all on function public.tg_transacoes_trava_com_baixa() from public, anon;
grant execute on function public.tg_transacoes_trava_com_baixa() to anon;`,
  ]]);
  console.log('[M-F/anon]', msg);
  expect(msg).toContain('M-F');
  expect(msg).toContain('execute para anon');
});

/**
 * 🔴 MEDIDO: sem o `revoke`, quem aborta e a perna do `anon`, NAO a do PUBLIC --
 * e isso esta CERTO, porque `anon` HERDA o execute que PUBLIC ganha por padrao.
 * Nao da para montar uma mutacao que acione a perna do PUBLIC sozinha: toda
 * funcao com execute para PUBLIC tem execute para `anon` junto.
 *  A perna do PUBLIC continua valendo a pena e nao e redundante -- ela e a que
 * pega o caso em que o papel `anon` NAO EXISTE no banco (o PGlite o cria porque
 * o helper o cria; um banco montado de outro jeito pode nao ter), e ai
 * `has_function_privilege('anon', ...)` nem chega a ser avaliado.
 */
test('sonda M-F: sem o `revoke`, a funcao nasce publica e a migration aborta', async () => {
  const msg = await abortaCom([[
    'revoke all on function public.tg_transacoes_trava_com_baixa() from public, anon;',
    'select 1;',
  ]]);
  console.log('[M-F/publico]', msg);
  expect(msg).toContain('M-F');
  expect(msg).toContain('execute para anon');
});

/**
 * 🔴 A PRIMEIRA VERSAO DESTA SONDA NAO QUEBRAVA NADA, e o achado e util:
 * APAGAR o `grant execute ... to authenticated` NAO tira o privilegio, porque
 * `create or replace function` sobre uma funcao que JA EXISTE **preserva a ACL
 * dela** -- e `gerar_fatura_de_cartao` ja vem com o grant da 0068. A sonda
 * passava verde e eu teria registrado uma perna positiva que nao vigia nada.
 *  Para acionar a perna e preciso REVOGAR de verdade.
 *  E a licao vale para a migration inteira: os `grant` das quatro republicadas
 * sao doutrina (e a rede para o dia em que alguem trocar o `create or replace`
 * por `drop` + `create`), nao o que mantem as RPCs chamaveis hoje.
 */
test('sonda M-F: a PERNA POSITIVA -- RPC sem execute para authenticated aborta', async () => {
  const msg = await abortaCom([[
    'grant execute on function public.gerar_fatura_de_cartao(uuid, date) to authenticated;',
    'revoke execute on function public.gerar_fatura_de_cartao(uuid, date) from authenticated;',
  ]]);
  console.log('[M-F/ancora]', msg);
  expect(msg).toContain('M-F: ancora');
});

test('sonda M-G: `current_date` de volta aborta a migration (divida 257)', async () => {
  const msg = await abortaCom([[
    `      public.hoje_no_espaco(v_espaco),
                            --  E NAO o vencimento do titulo: a devolucao e uma`,
    `      current_date,
                            --  E NAO o vencimento do titulo: a devolucao e uma`,
  ]]);
  console.log('[M-G]', msg);
  expect(msg).toContain('M-G');
  expect(msg).toContain('usando current_date');
});

// ── AS GUARDAS DE DOMINIO ──────────────────────────────────────────────────

/** Banco na epoca 0068 + a 0069 MUTADA aplicada por cima. */
async function bancoComSonda(pares: Array<[string, string]>) {
  const db = await bancoComMigrationsReais(68);
  await db.exec(mutar(pares));
  return db;
}

test('sonda S1: sem a recusa de troca de tipo, o titulo com baixa INVERTE', async () => {
  const db = await bancoComSonda([[
    `  if new.tipo is distinct from old.tipo then
    raise exception 'este titulo ja tem baixa no caixa: o tipo nao muda mais. Estorne as baixas antes de inverter entrada e saida.'
      using errcode = '55000';
  end if;`,
    `  if false then
    raise exception 'sonda' using errcode = '55000';
  end if;`,
  ]]);
  const c = await semearTituloEm(db, await espacoDeEmpresa(db, 'Sonda S1'), 1000);
  await baixarDireto(db, c, { principal: 300 });

  //  A PROVA: com a guarda quebrada o `update` PASSA -- e o sinal da baixa de
  // R$ 300 se inverte retroativamente, que e o dano do item 79.
  const r = await db.query(`update public.transacoes set tipo = 'saida' where id = $1`, [c.titulo]);
  expect(r.affectedRows).toBe(1);
  const { rows } = await db.query<{ tipo: string }>(
    'select tipo from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0].tipo).toBe('saida');
  console.log('[S1] sem a guarda, o update passou e o tipo virou:', rows[0].tipo);
  await db.close();
});

test('sonda S2: sem o piso, o valor cai abaixo do baixado e o saldo fica NEGATIVO', async () => {
  const db = await bancoComSonda([[
    '  if new.valor < v_baixado then',
    '  if false and new.valor < v_baixado then',
  ]]);
  const c = await semearTituloEm(db, await espacoDeEmpresa(db, 'Sonda S2'), 1000);
  await baixarDireto(db, c, { principal: 300, desconto: 50 });

  const r = await db.query('update public.transacoes set valor = 10 where id = $1', [c.titulo]);
  expect(r.affectedRows).toBe(1);
  const { rows } = await db.query<{ s: string; efetivada: boolean }>(
    `select public.saldo_do_titulo(t.id)::text as s, t.efetivada
       from public.transacoes t where t.id = $1`, [c.titulo],
  );
  //  O dano do item 79: o saldo fica NEGATIVO (350 baixados num titulo de 10).
  expect(Number(rows[0].s)).toBeLessThan(0);

  // 🔴 MEDIDO, e corrige o que esta sonda AFIRMAVA na primeira versao:
  // `efetivada` NAO vira `true` na hora. O gatilho de projecao (0067, bloco 2)
  // vive em `titulo_baixas`, nao em `transacoes` -- baixar o `valor` nao o
  // dispara. A linha fica com saldo negativo e `efetivada = false` ate a
  // PROXIMA baixa ou estorno daquele titulo, e so entao some das faixas.
  //  Isso torna o defeito PIOR, nao melhor: ele fica latente, e estoura depois,
  // longe da edicao que o causou.
  expect(rows[0].efetivada).toBe(false);
  console.log('[S2] sem a guarda: saldo =', rows[0].s, '| efetivada =', rows[0].efetivada);
  await db.close();
});

/**
 * 🔴 ESTA SONDA NAO CONFIRMOU O PIOR CASO, e o resultado FICA REGISTRADO em vez
 * de ser apagado.
 *
 * A hipotese era: como INVOKER, um membro de cargo `proprios` nao enxergaria a
 * baixa que o colega registrou, a contagem daria ZERO e a trava abriria
 * (fail-open por RLS). **Medido em 21/09: a trava continuou pegando** -- a
 * recusa veio com "este titulo ja tem R$ 400.00 baixados".
 *
 * O MOTIVO: `titulo_baixas_select` (0067:103-110) ESPELHA a visibilidade de
 * `transacoes` -- quem alcanca a linha para edita-la enxerga o livro dela. Nao
 * ha, com as policies de HOJE, um caminho em que se UPDATE o titulo sem ver a
 * baixa.
 *
 * 🔴 O `security definer` FICA assim mesmo, e o comentario da migration foi
 * REESCRITO para dizer a verdade: ele nao e o que faz a guarda funcionar hoje,
 * e o que a mantem funcionando quando `transacoes_update` e `transacoes_select`
 * -- que sao policies SEPARADAS -- divergirem. A M-D e quem o impoe, e ela tem
 * sonda propria logo acima.
 *
 * O teste abaixo mede o que a sonda REALMENTE mostrou: como INVOKER, a trava
 * ainda pega. Se um dia isso mudar (policy nova, divergencia entre select e
 * update), ele fica vermelho e a hipotese volta a mesa -- que e exatamente o
 * que se quer de uma sonda que nao confirmou.
 */
test('sonda S3: como INVOKER a trava AINDA pega -- a hipotese de fail-open nao se confirmou', async () => {
  //  DUAS mutacoes: tirar o `security definer` E relaxar a M-D, que abortaria a
  // migration antes de a sonda chegar ao comportamento. A M-D e sondada sozinha
  // logo acima.
  const db = await bancoComSonda([
    [`returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_n        integer;`,
      `returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_n        integer;`],
    [`     and p.prosecdef
     and exists (select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg(v)
                  where cfg.v ~ '^search_path=(|"")$');`,
      `     and exists (select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg(v)
                  where cfg.v ~ '^search_path=(|"")$');`],
  ]);

  const { criarUsuario } = await import('./helpers/pglite-rls');
  const base = await espacoDeEmpresa(db, 'Sonda S3');
  const membro = await criarUsuario(db, { email: 'sonda-s3@f069.local' });
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'proprios', '{lancar,editar_proprio}'::public.permissao_cargo[])
     returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1, $2, 'membro', $3)`, [base.espaco, membro, cg[0].id],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', 'Do membro', date '2026-09-30', false, $3)
     returning id`, [base.espaco, base.conta, membro],
  );
  await baixarDireto(db, { ...base, titulo: t[0].id }, { principal: 400 });

  //  ANCORA DA PREMISSA: o membro ENXERGA a baixa do colega -- e ESTE numero e
  // a explicacao do resultado, nao um detalhe.
  const baixasQueEleVe = await comoUsuario(db, membro, async () => {
    const { rows } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.titulo_baixas where transacao_id = $1', [t[0].id],
    );
    return rows[0].n;
  });
  expect(baixasQueEleVe).toBe(1);

  const erro = await erroDe(() =>
    comoUsuario(db, membro, () =>
      db.query('update public.transacoes set valor = 100 where id = $1', [t[0].id]),
    ),
  );
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('400.00');

  const { rows } = await db.query<{ valor: string }>(
    'select valor::text as valor from public.transacoes where id = $1', [t[0].id],
  );
  expect(rows[0].valor).toBe('1000.00');
  console.log('[S3] como INVOKER a trava AINDA pegou:', erro.message,
    '| baixas que ele enxerga:', baixasQueEleVe);
  await db.close();
});

test('sonda S4: sem a guarda, a baixa com data FUTURA e gravada', async () => {
  const db = await bancoComSonda([[
    '  if v_data > v_hoje then',
    '  if false and v_data > v_hoje then',
  ]]);
  const c = await semearTituloEm(db, await espacoDeEmpresa(db, 'Sonda S4'), 1000);
  const { rows: d } = await db.query<{ amanha: string }>(
    'select (public.hoje_no_espaco($1) + 30)::text as amanha', [c.espaco],
  );
  await comoUsuario(db, c.dono, () =>
    db.query('select public.baixar_titulo($1, 100, $2::date, $3)', [c.titulo, d[0].amanha, c.conta]),
  );
  const { rows } = await db.query<{ d: string }>(
    'select data_baixa::text as d from public.titulo_baixas where transacao_id = $1', [c.titulo],
  );
  expect(rows.map((r) => r.d)).toEqual([d[0].amanha]);
  console.log('[S4] sem a guarda, gravou baixa em', rows[0].d, '(hoje + 30)');
  await db.close();
});

test('sonda S5: sem a guarda, a baixa entra em periodo conciliado FECHADO', async () => {
  const db = await bancoComSonda([[
    `  if exists (select 1 from public.conciliacoes c
              where c.conta_id = p_conta
                and c.data_referencia >= v_data
                and c.fechada_em is not null) then`,
    `  if false and exists (select 1 from public.conciliacoes c
              where c.conta_id = p_conta
                and c.data_referencia >= v_data
                and c.fechada_em is not null) then`,
  ]]);
  const c = await semearTituloEm(db, await espacoDeEmpresa(db, 'Sonda S5'), 1000);
  const { rows: d } = await db.query<{ ontem: string }>(
    'select (public.hoje_no_espaco($1) - 1)::text as ontem', [c.espaco],
  );
  await db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em, fechada_por)
     values ($1, $2, $3::date, 0, 0, now(), $4)`,
    [c.espaco, c.conta, d[0].ontem, c.dono],
  );
  await comoUsuario(db, c.dono, () =>
    db.query('select public.baixar_titulo($1, 100, $2::date, $3)', [c.titulo, d[0].ontem, c.conta]),
  );
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.titulo_baixas where transacao_id = $1', [c.titulo],
  );
  expect(rows[0].n).toBe(1);
  console.log('[S5] sem a guarda, a baixa entrou dentro do fechamento assinado');
  await db.close();
});

test('sonda S7/S8: sem as guardas, a transferencia passa no futuro e no periodo fechado', async () => {
  const db = await bancoComSonda([
    ['  if p_data > public.hoje_no_espaco(v_espaco_o) then',
      '  if false and p_data > public.hoje_no_espaco(v_espaco_o) then'],
    ['              where c.conta_id in (p_origem, p_destino)',
      '              where c.conta_id in (p_origem, p_origem)'],
  ]);
  const base = await espacoDeEmpresa(db, 'Sonda S78');
  const { rows: caixa } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Caixa', 'carteira', 0) returning id`, [base.espaco],
  );
  const { rows: d } = await db.query<{ amanha: string; ontem: string }>(
    `select (public.hoje_no_espaco($1) + 30)::text as amanha,
            (public.hoje_no_espaco($1) - 1)::text  as ontem`, [base.espaco],
  );
  //  A conciliacao FECHADA e do DESTINO -- a perna que a mutacao apagou.
  await db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em, fechada_por)
     values ($1, $2, $3::date, 0, 0, now(), $4)`,
    [base.espaco, caixa[0].id, d[0].ontem, base.dono],
  );
  await comoUsuario(db, base.dono, async () => {
    await db.query(`select public.transferir_entre_contas($1, $2, 100, $3::date, 'futuro')`,
      [base.conta, caixa[0].id, d[0].amanha]);
    await db.query(`select public.transferir_entre_contas($1, $2, 100, $3::date, 'fechado')`,
      [base.conta, caixa[0].id, d[0].ontem]);
  });
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where transferencia_id is not null',
  );
  expect(rows[0].n).toBe(4); // duas transferencias x duas pernas
  console.log('[S7/S8] sem as guardas, as DUAS transferencias passaram (4 pernas)');
  await db.close();
});

test('sonda S9: somando `t.valor`, a compra ja baixada e cobrada DE NOVO na fatura', async () => {
  const db = await bancoComSonda([[
    `  select coalesce(sum(case when t.tipo = 'saida'
                           then public.saldo_do_titulo(t.id)
                           else -public.saldo_do_titulo(t.id) end), 0)`,
    `  select coalesce(sum(case when t.tipo = 'saida' then t.valor else -t.valor end), 0)`,
  ]]);
  const base = await espacoDeEmpresa(db, 'Sonda S9');
  const { rows: cartao } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 20, 10) returning id`, [base.espaco],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 500, 'saida', 'Compra', date '2026-09-18', false, $3) returning id`,
    [base.espaco, cartao[0].id, base.dono],
  );
  const { rows: hoje } = await db.query<{ d: string }>(
    'select public.hoje_no_espaco($1)::text as d', [base.espaco],
  );
  await comoUsuario(db, base.dono, () =>
    db.query('select public.baixar_titulo($1, 500, $2::date, $3)', [t[0].id, hoje[0].d, base.conta]),
  );
  const total = await comoUsuario(db, base.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-25') as id`, [cartao[0].id],
    );
    const { rows } = await db.query<{ total: string }>(
      'select total::text as total from public.fatura_de_cartao where id = $1', [f[0].id],
    );
    return rows[0].total;
  });
  //  O dano: a compra JA PAGA pelo banco volta inteira para a fatura.
  expect(total).toBe('500.00');
  console.log('[S9] somando t.valor, a fatura cobrou de novo os', total, 'ja baixados');
  await db.close();
});

/**
 * 🔴 DUAS MUTACOES, e a segunda e nova: desde a correcao da corrida, o ramo de
 * recuperacao do id (`v_paga_corrida`) TAMBEM recusa fatura paga -- entao tirar
 * so a guarda de cima ja nao devolve o id calado, o ramo de baixo pega. E as duas
 * redes sao redundantes de proposito. Para provar o dano do item 68 e preciso
 * derrubar as DUAS; a S12 derruba so a de baixo, no cenario da corrida.
 */
test('sonda S10: sem as guardas, o ciclo JA PAGO devolve o id calado', async () => {
  const db = await bancoComSonda([
    ['  if v_paga is not null then',
      '  if false and v_paga is not null then'],
    ['    if v_paga_corrida is not null then',
      '    if false and v_paga_corrida is not null then'],
  ]);
  const base = await espacoDeEmpresa(db, 'Sonda S10');
  const { rows: cartao } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 20, 10) returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 300, 'saida', date '2026-09-18', true, $3)`,
    [base.espaco, cartao[0].id, base.dono],
  );
  const { rows: hoje } = await db.query<{ d: string }>(
    'select public.hoje_no_espaco($1)::text as d', [base.espaco],
  );
  const id = await comoUsuario(db, base.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-25') as id`, [cartao[0].id],
    );
    await db.query('select public.pagar_fatura_de_cartao($1, $2, $3::date)',
      [rows[0].id, base.conta, hoje[0].d]);
    //  O dano: sucesso indistinguivel de "gerei e atualizei".
    const { rows: outra } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-25') as id`, [cartao[0].id],
    );
    return outra[0].id;
  });
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  console.log('[S10] sem a guarda, gerar sobre ciclo PAGO devolveu o id', id, 'sem erro nenhum');
  await db.close();
});

/**
 * 🔴 A CORRIDA, no mesmo cenario do teste `a corrida com o pagamento recusa no
 * ramo de recuperacao do id` de `migration-0069-fatura-cartao.spec.ts`. Aqui a
 * recusa do ramo de recuperacao e ANULADA: a fatura fica paga entre a leitura e o
 * upsert, e `gerar` devolve o id SEM ERRO -- o comportamento antigo.
 * A guarda de cima (S10) nao pega este caso: a leitura dela e anterior ao carimbo.
 */
test('sonda S12: sem a releitura no ramo de recuperacao, a corrida devolve o id da fatura PAGA', async () => {
  const db = await bancoComSonda([[
    '    if v_paga_corrida is not null then',
    '    if false and v_paga_corrida is not null then',
  ]]);
  const base = await espacoDeEmpresa(db, 'Sonda S12');
  const { rows: cartao } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 20, 10) returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 300, 'saida', date '2026-09-18', false, $3)`,
    [base.espaco, cartao[0].id, base.dono],
  );
  const gerar = () => comoUsuario(db, base.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-25') as id`, [cartao[0].id],
    );
    return rows[0].id;
  });
  const primeira = await gerar();
  await simularPagamentoNaCorrida(db);
  const id = await gerar();
  //  O dano: sucesso, com o MESMO id, sobre uma fatura que ja esta paga.
  expect(id).toBe(primeira);
  const { rows } = await db.query<{ paga: boolean }>(
    'select paga_em is not null as paga from public.fatura_de_cartao where id = $1', [id],
  );
  expect(rows[0].paga).toBe(true);
  console.log('[S12] sem a releitura, a corrida devolveu o id', id, 'de fatura PAGA, sem erro');
  await db.close();
});

test('sonda S11: sem a guarda, o fechamento que mudou gera fatura SOBREPOSTA', async () => {
  const db = await bancoComSonda([[
    '  if v_sobreposta is not null then',
    '  if false and v_sobreposta is not null then',
  ]]);
  const base = await espacoDeEmpresa(db, 'Sonda S11');
  const { rows: cartao } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 10, 25) returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 300, 'saida', date '2026-09-05', false, $3)`,
    [base.espaco, cartao[0].id, base.dono],
  );
  //  A fatura do tempo em que o cartao fechava dia 20: 20/08 cai DENTRO da
  // janela nova `(10/08, 10/09]`.
  await db.query(
    `insert into public.fatura_de_cartao (espaco_id, conta_id, fechamento, vencimento, total)
     values ($1, $2, date '2026-08-20', date '2026-09-10', 300)`,
    [base.espaco, cartao[0].id],
  );
  await comoUsuario(db, base.dono, () =>
    db.query(`select public.gerar_fatura_de_cartao($1, date '2026-09-15')`, [cartao[0].id]),
  );
  const { rows } = await db.query<{ fechamento: string; total: string }>(
    `select fechamento::text as fechamento, total::text as total
       from public.fatura_de_cartao where conta_id = $1 order by fechamento`,
    [cartao[0].id],
  );
  //  O dano: DUAS faturas cobrindo a mesma compra.
  expect(rows).toHaveLength(2);
  console.log('[S11] sem a guarda, nasceram duas faturas sobrepostas:', JSON.stringify(rows));
  await db.close();
});

test('sonda 74: sem o bloco do Realtime, `titulo_baixas` fica fora da publicacao', async () => {
  const db = await bancoComSonda([[
    `    execute 'alter publication supabase_realtime add table public.titulo_baixas';`,
    '    perform 1;',
  ]]);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_catalog.pg_publication_tables t
      where t.pubname = 'supabase_realtime' and t.schemaname = 'public'
        and t.tablename = 'titulo_baixas'`,
  );
  expect(rows[0].n).toBe(0);
  console.log('[74] sem o bloco, titulo_baixas fora da publicacao (n =', rows[0].n, ')');
  await db.close();
});
