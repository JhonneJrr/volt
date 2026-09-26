import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { cenarioDeConciliacao, concederVerbo } from './helpers/financeiro-fabricas';

/**
 * O BLOCO 6 da 0068 -- a PORTA DE ESCRITA de `public.conciliacoes` (12.4).
 *
 * `conciliacoes` e SELADA (0068, bloco 4): `abrir_conciliacao` e
 * `fechar_conciliacao` sao o unico caminho ate ela, e e nelas que a alcada e
 * cobrada. As duas exigem o verbo `conciliar_banco` E escopo `tudo` -- a
 * segunda exigencia nao e burocracia: `saldo_efetivado_da_conta` copia o
 * predicado de `transacoes_select`, entao para quem tem escopo de SETOR ela
 * devolve saldo RECORTADO, e fechar caixa contra saldo parcial assina uma
 * DIFERENCA FALSA no historico auditado.
 *
 * 🔴 O ARQUIVO SE CHAMA `migration-0068-...` e nao `-0067-`: a 0067 foi
 * aplicada em producao em 17/09 e e imutavel desde entao (regra do projeto
 * desde a 0052). Todo o bloco 6 mora na 0068, como a tabela da T7.
 */

test('12.4: quem NAO tem conciliar_banco e recusado ao abrir', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);

  await comoUsuario(db, c.operador, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.abrir_conciliacao($1, date '2026-09-16', 250)`, [c.conta]),
    );
    expect(erro.code).toBe('42501');
    // 🔴 O CODIGO SOZINHO NAO DISTINGUE A GARANTIA DA VIZINHA: `42501` e tambem
    // o que a SELAGEM da tabela devolve (T7). A mensagem e o que prova que quem
    // recusou foi a ALCADA da RPC, e nao o `revoke`.
    expect(erro.message).toContain('sem permissao para conciliar banco');
    // E NAO foi a guarda de ESCOPO: ela devolve 55000, nao 42501. O operador
    // falha nas DUAS, e este teste e sobre a primeira.
    expect(erro.message).not.toMatch(/empresa inteira/i);
  });

  // ANCORA POSITIVA: o dono (escopo tudo, todos os verbos) CONSEGUE.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 250) as id`, [c.conta],
    );
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

test('12.4: o saldo do sistema sai de saldo_efetivado_da_conta, e a diferenca amarra', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);   // conta nasce com saldo_inicial 100
  // Uma entrada efetivada de 50 leva a conta a 150.
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 50, 'entrada', date '2026-09-10', true, $3)`,
    [c.espaco, c.conta, c.dono],
  );

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: a funcao de saldo enxerga os 150 antes de qualquer RPC.
    // 🔴 `::text` de proposito: `returns numeric` chega como STRING no driver, e
    // comparar contra numero mentiria sobre a escala (a mesma disciplina de
    // `saldoDe()` nas fabricas).
    const { rows: s } = await db.query<{ saldo: string }>(
      `select public.saldo_efetivado_da_conta($1, date '2026-09-16')::text as saldo`, [c.conta],
    );
    expect(s[0].saldo).toBe('150.00');

    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 170) as id`, [c.conta],
    );
    const { rows: fe } = await db.query<{ r: { diferenca: number; fechada_em: string } }>(
      `select public.fechar_conciliacao($1) as r`, [ab[0].id],
    );
    // 170 no banco, 150 no sistema: faltam 20 para fechar.
    // 🔴 `numeric` DENTRO de `jsonb` volta NUMERO, nao string -- o inverso de
    // `returns numeric` (a leitura de `saldo` acima, que volta '150.00').
    expect(fe[0].r.diferenca).toBe(20);
    // 🔴 `not.toBeNull()` PASSA COM `undefined`: se a chave sumisse do jsonb,
    // aquele expect ficaria verde sobre o nada. A assercao e sobre o FORMATO.
    expect(typeof fe[0].r.fechada_em).toBe('string');
    expect(fe[0].r.fechada_em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  // RELEITURA: o fechamento GRAVOU o saldo recalculado e carimbou quem conferiu
  // -- os dois campos na MESMA instrucao, que e o que a constraint de direcao
  // fraca (bloco 4) nao consegue exigir sozinha.
  const { rows } = await db.query<{
    saldo_do_sistema: string; saldo_do_banco: string;
    fechada_em: string | null; fechada_por: string | null;
  }>(
    `select saldo_do_sistema::text as saldo_do_sistema, saldo_do_banco::text as saldo_do_banco,
            fechada_em::text as fechada_em, fechada_por::text as fechada_por
       from public.conciliacoes where conta_id = $1`, [c.conta],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].saldo_do_sistema).toBe('150.00');
  expect(rows[0].saldo_do_banco).toBe('170.00');
  expect(rows[0].fechada_em).not.toBeNull();
  expect(rows[0].fechada_por).toBe(c.dono);
  await db.close();
});

/**
 * 🔴 O `espaco_id` da conciliacao SAI DA CONTA, nunca de parametro. A FK
 * composta `fk_conciliacao_conta` (bloco 4) impede a linha torta de existir,
 * mas ela recusaria com 23503/23001 -- erro de FK na cara do usuario, que o
 * proprio comentario do bloco chama de DEFEITO. A porta e a guarda de dominio;
 * a FK e a rede.
 */
test('12.4: o espaco_id da conciliacao vem DA CONTA, e nao ha parametro para ele', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);

  const id = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 400) as id`, [c.conta],
    );
    return rows[0].id;
  });

  const { rows } = await db.query<{ esp_conc: string; esp_conta: string }>(
    `select cc.espaco_id as esp_conc, ct.espaco_id as esp_conta
       from public.conciliacoes cc join public.contas ct on ct.id = cc.conta_id
      where cc.id = $1`, [id],
  );
  expect(rows[0].esp_conc).toBe(rows[0].esp_conta);
  expect(rows[0].esp_conc).toBe(c.espaco);

  // 🔴 A PROVA DE QUE NAO HA COMO PASSAR O ESPACO: a assinatura tem TRES
  // argumentos e nenhum deles e o espaco. Sem esta leitura, a igualdade acima
  // passaria tambem numa versao que aceitasse `p_espaco` e por acaso recebesse
  // o certo neste teste.
  const { rows: assinatura } = await db.query<{ args: string }>(
    `select pg_get_function_arguments(p.oid) as args
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'abrir_conciliacao'`,
  );
  expect(assinatura).toEqual([{ args: 'p_conta uuid, p_data date, p_saldo_banco numeric' }]);
  await db.close();
});

test('12.4: fechar_conciliacao EXIGE escopo tudo, igual a abertura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);
  // O operador ganha `conciliar_banco` mas segue com escopo de SETOR: e o
  // recorte, nao o verbo, que o impede de assinar um fechamento.
  //  `ver_contas` VEM JUNTO desde a 0071: `conciliar_banco` e acao do modulo
  // Contas, e o gatilho de coerencia (BLOCO F) recusa com 22023 o cargo que tem
  // a acao sem o `ver` dela. Ele NAO enfraquece o caso -- o que barra o operador
  // aqui e o ESCOPO `setor`, e esse continua o mesmo.
  await concederVerbo(db, c.cargo, 'ver_contas');
  await concederVerbo(db, c.cargo, 'conciliar_banco');

  // ANCORA POSITIVA: o dono abre sem obstaculo.
  const aberta = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 100) as id`, [c.conta],
    );
    return rows[0].id;
  });

  // 🔴 E o operador de setor NAO fecha -- nem a conciliacao que outra pessoa
  // abriu. `saldo_efetivado_da_conta` copia o predicado da policy: para ele o
  // saldo vem RECORTADO, e `fechar_conciliacao` GRAVA esse numero.
  await comoUsuario(db, c.operador, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.fechar_conciliacao($1)`, [aberta]),
    );
    expect(erro.code).toBe('55000');
    expect(erro.message).toMatch(/empresa inteira/i);
    // DISTINGUE DA VIZINHA: com o verbo na mao, quem recusou foi o ESCOPO.
    expect(erro.message).not.toContain('sem permissao para conciliar banco');
  });

  // RELEITURA: a conciliacao continua ABERTA -- nada foi assinado.
  const { rows } = await db.query<{ fechada_em: string | null; fechada_por: string | null }>(
    'select fechada_em, fechada_por from public.conciliacoes where id = $1', [aberta],
  );
  expect(rows[0].fechada_em).toBeNull();
  expect(rows[0].fechada_por).toBeNull();

  // ANCORA POSITIVA FINAL: o dono, com escopo `tudo`, fecha a MESMA linha.
  await comoUsuario(db, c.dono, async () => {
    const { rows: ok } = await db.query<{ r: { diferenca: number } }>(
      `select public.fechar_conciliacao($1) as r`, [aberta],
    );
    expect(ok[0].r.diferenca).toBe(0);   // 100 no banco, 100 de saldo_inicial
  });
  await db.close();
});

test('12.4: fechar duas vezes e recusado com 55000', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);
  await comoUsuario(db, c.dono, async () => {
    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 100) as id`, [c.conta],
    );
    // ANCORA POSITIVA: o PRIMEIRO fechamento passa.
    const { rows: ok } = await db.query(`select public.fechar_conciliacao($1) as r`, [ab[0].id]);
    expect(ok).toHaveLength(1);

    const erro = await erroDe(() =>
      db.query(`select public.fechar_conciliacao($1)`, [ab[0].id]),
    );
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('esta conciliacao ja foi fechada');
    // DISTINGUE DA VIZINHA: o outro 55000 desta RPC e o de escopo.
    expect(erro.message).not.toMatch(/empresa inteira/i);
  });
  await db.close();
});

/**
 * 🔴 DOUTRINA DO NULO. Comparacao com NULL devolve NULL e `if not NULL` NAO
 * ENTRA NO RAMO -- ja virou fail-open de permissao duas vezes nesta base. Por
 * isso a perna `is null` e EXPLICITA e vem PRIMEIRO, com 22023.
 */
test('12.4: argumento nulo e recusado com 22023 nas DUAS portas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);

  await comoUsuario(db, c.dono, async () => {
    for (const [rotulo, sql, params] of [
      ['conta', `select public.abrir_conciliacao(null::uuid, date '2026-09-16', 250)`, []],
      ['data', `select public.abrir_conciliacao($1, null::date, 250)`, [c.conta]],
      ['saldo', `select public.abrir_conciliacao($1, date '2026-09-16', null::numeric)`, [c.conta]],
    ] as [string, string, string[]][]) {
      const erro = await erroDe(() => db.query(sql, params));
      expect(erro.code, rotulo).toBe('22023');
      expect(erro.message, rotulo).toContain('conciliacao exige conta, data e saldo do banco');
    }

    const erroFechar = await erroDe(() =>
      db.query('select public.fechar_conciliacao(null::uuid)'),
    );
    expect(erroFechar.code).toBe('22023');
    expect(erroFechar.message).toContain('fechamento exige a conciliacao');

    // ANCORA POSITIVA: com os tres argumentos preenchidos, a mesma chamada abre.
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 250) as id`, [c.conta],
    );
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

/**
 * A dupla desta onda funcionando junta: `estornar_baixa` (0067, bloco 3, EM
 * PRODUCAO) recusa estorno quando existe conciliacao FECHADA cobrindo a data
 * (`c.data_referencia >= v_data and c.fechada_em is not null`). Quem ATIVA essa
 * guarda e `fechar_conciliacao` -- ate esta tarefa ela nunca disparava, porque
 * nada conseguia fechar uma conciliacao.
 */
test('12.4: conciliacao FECHADA congela o periodo -- o estorno da 0067 recusa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioDeConciliacao(db);
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', date '2026-09-10', false, $3) returning id`,
    [c.espaco, c.conta, c.dono],
  );

  await comoUsuario(db, c.dono, async () => {
    const { rows: b } = await db.query<{ r: { baixa_id: string } }>(
      `select public.baixar_titulo($1, 400, date '2026-09-10', $2) as r`, [t[0].id, c.conta],
    );
    // ANCORA POSITIVA: sem conciliacao nenhuma, o estorno funciona.
    const { rows: ok } = await db.query(`select public.estornar_baixa($1) as r`, [b[0].r.baixa_id]);
    expect(ok).toHaveLength(1);

    // Baixa de novo, e agora FECHA a conciliacao por cima daquela data.
    const { rows: b2 } = await db.query<{ r: { baixa_id: string } }>(
      `select public.baixar_titulo($1, 400, date '2026-09-10', $2) as r`, [t[0].id, c.conta],
    );
    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 500) as id`, [c.conta],
    );
    // 🔴 ANCORA QUE DISTINGUE: com a conciliacao ainda ABERTA o estorno AINDA
    // passa. E o FECHAMENTO que congela, nao a existencia da linha -- sem esta
    // leitura, o vermelho abaixo poderia vir de qualquer conciliacao.
    const { rows: ok2 } = await db.query(`select public.estornar_baixa($1) as r`,
      [b2[0].r.baixa_id]);
    expect(ok2).toHaveLength(1);

    const { rows: b3 } = await db.query<{ r: { baixa_id: string } }>(
      `select public.baixar_titulo($1, 400, date '2026-09-10', $2) as r`, [t[0].id, c.conta],
    );
    await db.query(`select public.fechar_conciliacao($1)`, [ab[0].id]);

    const erro = await erroDe(() =>
      db.query(`select public.estornar_baixa($1)`, [b3[0].r.baixa_id]),
    );
    expect(erro.code).toBe('55000');
    expect(erro.message).toMatch(/concilia/i);
  });

  // RELEITURA: a baixa recusada CONTINUA la -- o estorno nao rodou pela metade.
  const { rows: n } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.titulo_baixas where transacao_id = $1', [t[0].id],
  );
  expect(n[0].n).toBe(1);
  await db.close();
});

// ── a forma das tres funcoes novas ──────────────────────────────────────────

test('0068: as tres funcoes do bloco 6 tem UMA assinatura, sao `security definer` e carregam o marcador `-- 0068`', async () => {
  const db = await bancoComMigrationsReais();
  //  `create or replace` com lista de tipos diferente cria SOBRECARGA VIVA em
  // vez de substituir -- e a chamada do PostgREST escolheria qualquer uma das
  // duas. Por isso a contagem.
  //  `saldo_efetivado_da_conta` FOI REPUBLICADA PELA 0071 (BLOCO D) e por isso
  // carrega o marcador `-- 0071 `, nao mais o `-- 0068 `. As outras duas nao
  // foram tocadas e continuam na 0068 -- e essa DIFERENCA e o que se afere: as
  // tres `marcada` iguais a `true` dariam verde ate se a republicacao nao
  // tivesse acontecido.
  const { rows } = await db.query<{
    proname: string; n: number; definer: boolean; m68: boolean; m71: boolean;
  }>(
    `select p.proname,
            count(*)::int            as n,
            bool_and(p.prosecdef)    as definer,
            bool_and(p.prosrc like '%-- 0068 %') as m68,
            bool_and(p.prosrc like '%-- 0071 %') as m71
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname in ('abrir_conciliacao', 'fechar_conciliacao',
                          'saldo_efetivado_da_conta')
      group by p.proname
      order by p.proname`,
  );
  expect(rows).toEqual([
    { proname: 'abrir_conciliacao', n: 1, definer: true, m68: true, m71: false },
    { proname: 'fechar_conciliacao', n: 1, definer: true, m68: true, m71: false },
    { proname: 'saldo_efetivado_da_conta', n: 1, definer: true, m68: false, m71: true },
  ]);

  //  ANCORA QUE DISTINGUE, em dois eixos: `saldo_do_titulo` (0067, bloco 2) e
  // INVOKER de proposito e carrega o marcador da 0067, nao o da 0068. Sem esta
  // leitura, `definer: true` poderia estar medindo "tudo neste banco e definer"
  // e `marcada: true` poderia estar medindo um `like` que casa com qualquer
  // corpo.
  const { rows: vizinha } = await db.query<{ definer: boolean; m68: boolean; m67: boolean }>(
    `select p.prosecdef as definer,
            p.prosrc like '%-- 0068 %' as m68,
            p.prosrc like '%-- 0067 %' as m67
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'saldo_do_titulo'`,
  );
  expect(vizinha).toEqual([{ definer: false, m68: false, m67: true }]);

  //  ⚠️ ASSERCAO DE FORMA, E SO ISSO -- ELA NAO PROVA A CORRIDA.
  //  `fechar_conciliacao` le a linha com `for update` para que a guarda
  // "ja foi fechada" valha tambem em CONCORRENCIA (dois fechadores simultaneos
  // leem `fechada_em` nulo, os dois passam, e `fechada_por` fica com o ultimo).
  //  O COMPORTAMENTO nao e alcancavel daqui: `bancoComMigrationsReais()` faz
  // `new PGlite(...)` em memoria, UMA conexao por instancia, e duas instancias
  // seriam dois BANCOS distintos -- nao ha duas sessoes sobre a mesma linha.
  // Entao o que da para prender e a PRESENCA do lock, nao o efeito dele: se
  // alguem tirar o `for update` numa edicao futura, isto fica vermelho. E uma
  // rede contra remocao, nao uma prova de exclusao mutua.
  //  🔴 O PADRAO CASA A INSTRUCAO, NAO O COMENTARIO, e isto foi MEDIDO: a
  // primeira versao deste expect era `prosrc ilike '%for update%'` e ficou
  // VERDE com o `for update` REMOVIDO do `select` -- porque casava com as
  // palavras "for update" dentro do COMENTARIO que explica o lock, dez linhas
  // acima. Sexto verde falso da fase, e o unico que se pegou sozinho. O `~`
  // exige `p_conciliacao` seguido do lock, que so a instrucao tem.
  const { rows: trava } = await db.query<{ fechar: boolean; abrir: boolean }>(
    `select
       (select p.prosrc ~ 'p_conciliacao\\s+for update' from pg_proc p
          join pg_namespace ns on ns.oid = p.pronamespace
         where ns.nspname = 'public' and p.proname = 'fechar_conciliacao') as fechar,
       (select p.prosrc ~ 'for update' from pg_proc p
          join pg_namespace ns on ns.oid = p.pronamespace
         where ns.nspname = 'public' and p.proname = 'abrir_conciliacao')  as abrir`,
  );
  // ANCORA QUE DISTINGUE: `abrir_conciliacao` NAO trava linha nenhuma (nao ha
  // linha ainda) -- quem a protege de duas aberturas e o unico parcial
  // `uq_conciliacoes_aberta`. Ela nao cita `for update` nem em comentario, o
  // que torna esta metade uma leitura honesta do corpo inteiro.
  expect(trava).toEqual([{ fechar: true, abrir: false }]);

  //  O PAR `revoke`/`grant` DE CADA FUNCAO, medido no catalogo: sem ele a
  // funcao fica com o `execute` que PUBLIC ganha por padrao -- o que inclui
  // `anon`.
  const { rows: privs } = await db.query<{ f: string; anon: boolean; auth: boolean }>(
    `select f as f,
            has_function_privilege('anon', f, 'execute')          as anon,
            has_function_privilege('authenticated', f, 'execute') as auth
       from unnest(array['public.abrir_conciliacao(uuid,date,numeric)',
                         'public.fechar_conciliacao(uuid)',
                         'public.saldo_efetivado_da_conta(uuid,date)']) as f`,
  );
  expect(privs.map((p) => p.anon)).toEqual([false, false, false]);
  expect(privs.map((p) => p.auth)).toEqual([true, true, true]);
  await db.close();
});
