import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';
import { cargoCom, espacoComTresAtores, membroCom } from './helpers/hierarquia-fabricas';

/**
 * BLOCOS E, F e G da 0071, e o `0071_down` provado sobe-desce-sobe.
 *
 * O que esta fase acrescenta ao banco, e que so este arquivo prova:
 *   BLOCO E  a concessao em massa dos oito `ver_<modulo>` a TODO cargo (D5);
 *   BLOCO F  o gatilho de coerencia (`acao sem o ver do modulo` = 22023);
 *   BLOCO G  as assercoes -- que abortam a transacao, e por isso nao tem teste
 *            proprio aqui: se elas falhassem, NENHUM teste desta suite subiria.
 */

const OITO = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

function lerDown(): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', '0071_down.sql'), 'utf8');
}

function lerUp(): string {
  return readFileSync(join(pastaDasMigrations(), '0071_ver_por_modulo.sql'), 'utf8');
}

/**
 * Os cargos LEGADOS -- o mundo que a 0071 encontra quando e aplicada.
 *
 * 🔴 NOMES FIXOS, E NENHUM `random`: o teste do rollback compara os arrays de
 * `cargos` entre DOIS bancos diferentes, e a chave da comparacao e o `nome`
 * (uuid aleatorio nunca bateria). Os dois bancos chamam esta mesma funcao.
 *
 * 🔴 CADA UM CARREGA UMA ACAO SEM O `ver` DELA. E o cargo que o gatilho do
 * BLOCO F recusa -- e e exatamente por isso que ele prova a ordem E-antes-de-F:
 * com o gatilho criado primeiro, a concessao em massa esbarraria nele e a
 * migration inteira abortaria com 22023.
 */
async function semearCargosLegados(db: PGlite): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Empresa legada', false) returning id`,
  );
  const espaco = rows[0].id;
  const legados: { nome: string; verbos: string[] }[] = [
    { nome: 'Faturista legado', verbos: ['lancar', 'faturar', 'creditar_fatura'] },
    { nome: 'Conciliador legado', verbos: ['lancar', 'conciliar_banco', 'baixar_titulo'] },
    { nome: 'Chefe legado', verbos: ['lancar', 'gerir_cargos', 'gerir_categorias'] },
    { nome: 'Suporte legado', verbos: ['lancar', 'atender_chamados', 'gerir_suporte'] },
  ];
  for (const cargo of legados) {
    await cargoCom(db, espaco, { nome: cargo.nome, escopo: 'tudo', verbos: cargo.verbos });
  }
  return espaco;
}

test('D5: TODO cargo existente sai da 0071 com os oito verbos', async () => {
  // 🔴 O BANCO PARA NA 0070 E OS CARGOS LEGADOS SAO SEMEADOS ANTES DA 0071.
  // Semear DEPOIS de tudo aplicado nao provaria D5: o cargo novo passaria pelo
  // gatilho e nasceria coerente por construcao. O que D5 promete e sobre quem
  // JA ESTAVA LA -- e um banco em branco (nenhuma migration semeia cargo) daria
  // "0 de 0 completos", verde por vacuidade.
  const db = await bancoComMigrationsReais(70);
  await semearCargosLegados(db);

  const { rows: antes } = await db.query<{ n: number; comVer: number; consultor: number; chefe: number }>(
    `select count(*)::int as n,
            count(*) filter (where permissoes && $1::text[]::public.permissao_cargo[])::int as "comVer",
            count(*) filter (where permissoes @> array['usar_consultor']::public.permissao_cargo[])::int as consultor,
            count(*) filter (where permissoes @> array['gerir_cargos']::public.permissao_cargo[]
                               and not (permissoes @> array['gerir_pessoas']::public.permissao_cargo[]))::int as chefe
       from public.cargos`,
    [OITO],
  );
  // ANCORA POSITIVA: ha cargos legados no banco, NENHUM deles tem `ver_` nem
  // `usar_consultor`, e UM deles e o caso que o gatilho recusaria (`gerir_cargos`
  // sem `gerir_pessoas`). Sem esta foto do ANTES, os `expect` do DEPOIS ficariam
  // verdes com a concessao apagada num banco que ja nascesse completo.
  expect(antes[0].n).toBe(4);
  expect(antes[0].comVer).toBe(0);
  expect(antes[0].consultor).toBe(0);
  expect(antes[0].chefe).toBe(1);

  await db.exec(lerUp());

  const { rows } = await db.query<{ n: number; completos: number }>(
    `select count(*)::int as n,
            count(*) filter (where permissoes @> $1::text[]::public.permissao_cargo[])::int as completos
       from public.cargos`,
    [OITO],
  );
  expect(rows[0].n).toBe(4);
  // E TODOS tem os oito -- inclusive os que tinham acao sem o `ver` dela.
  expect(rows[0].completos).toBe(rows[0].n);

  // E os verbos de ACAO continuam la: a concessao ACRESCENTA, nunca troca.
  const { rows: fat } = await db.query<{ tem: boolean }>(
    `select permissoes @> array['faturar','creditar_fatura']::public.permissao_cargo[] as tem
       from public.cargos where nome = 'Faturista legado'`,
  );
  expect(fat[0].tem).toBe(true);

  // D7 + D5: `usar_consultor` tambem vai para TODO cargo -- sem ele, todo cargo
  // legado perderia a aba Consultor no instante da aplicacao.
  const { rows: consultor } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos
      where not (permissoes @> array['usar_consultor']::public.permissao_cargo[])`,
  );
  expect(consultor[0].n).toBe(0);

  // E A IMPLICACAO DE EQUIPE, backfillada ANTES do gatilho: o `Chefe legado`
  // entrou com `gerir_cargos` e SEM `gerir_pessoas` -- exatamente o cargo que o
  // gatilho recusaria -- e sai da migration com os dois. Sem este backfill ele
  // sobreviveria a 0071 e ficaria impossivel de salvar na tela (22023).
  const { rows: chefe } = await db.query<{ tem: boolean }>(
    `select permissoes @> array['gerir_cargos','gerir_pessoas']::public.permissao_cargo[] as tem
       from public.cargos where nome = 'Chefe legado'`,
  );
  expect(chefe[0].tem).toBe(true);
  await db.close();
});

test('3.1: o gatilho recusa com 22023 uma acao sem o `ver` do modulo dela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme coerencia', ver: 'ver_faturamento' });

  // ANCORA POSITIVA: com o `ver` junto, o cargo nasce sem erro nenhum.
  const ok = await cargoCom(db, a.espaco, {
    nome: 'Faturista', escopo: 'tudo', verbos: ['lancar', 'ver_faturamento', 'faturar'],
  });
  expect(ok).toBeTruthy();

  // E sem o `ver`, 22023 -- o caso 3 da spec 7.
  const erro = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Faturista torto', escopo: 'tudo', verbos: ['lancar', 'faturar'],
    }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Faturamento');
  await db.close();
});

test('3.1: o gatilho tambem pega o UPDATE que tira o `ver` e deixa a acao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme update torto', ver: 'ver_vendas' });
  const cargo = await cargoCom(db, a.espaco, {
    nome: 'Vendedor', escopo: 'tudo', verbos: ['lancar', 'ver_vendas', 'aprovar_desconto'],
  });

  // ANCORA POSITIVA: um update COERENTE passa.
  const r = await db.query(
    `update public.cargos
        set permissoes = array['lancar','ver_vendas']::public.permissao_cargo[]
      where id = $1`,
    [cargo],
  );
  expect(r.affectedRows).toBe(1);

  // E o incoerente e recusado.
  const erro = await erroDe(() =>
    db.query(
      `update public.cargos
          set permissoes = array['lancar','aprovar_desconto']::public.permissao_cargo[]
        where id = $1`,
      [cargo],
    ),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Vendas');

  // E a linha NAO mudou -- o gatilho e porta, nao aviso.
  const { rows } = await db.query<{ tem: boolean }>(
    `select permissoes @> array['ver_vendas']::public.permissao_cargo[] as tem
       from public.cargos where id = $1`,
    [cargo],
  );
  expect(rows[0].tem).toBe(true);
  await db.close();
});

test('3.1: em Equipe, `gerir_categorias` passa sozinha e `gerir_cargos` exige `gerir_pessoas`', async () => {
  // 🔴 A REGRA VIROU EM 23/09, por decisao do dono. Ate 22/09 as DUAS acoes de
  // Equipe eram excecao; agora so `gerir_categorias` e -- `gerir_cargos` entrou
  // na tabela do gatilho, e o BLOCO E backfilla `gerir_pessoas` para os legados
  // antes de o gatilho existir.
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme categorias', ver: 'ver_faturamento' });

  // ANCORA POSITIVA: o gatilho esta VIVO -- ele recusa o caso de outro modulo.
  // Sem esta ancora, o `expect` de `gerir_categorias` passaria com o gatilho
  // apagado.
  const erro = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Faturista torto 2', escopo: 'tudo', verbos: ['lancar', 'creditar_fatura'],
    }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Faturamento');

  // `gerir_categorias` CONTINUA passando sozinha: categorias sao base (spec 4.2),
  // e quem cria categoria do setor nao precisa ver a aba Equipe.
  const soCategorias = await cargoCom(db, a.espaco, {
    nome: 'Categorizador', escopo: 'setor', verbos: ['lancar', 'gerir_categorias'],
  });
  expect(soCategorias).toBeTruthy();

  // ANCORA POSITIVA do par: COM `gerir_pessoas`, o cargo com `gerir_cargos` salva.
  const chefeInteiro = await cargoCom(db, a.espaco, {
    nome: 'Chefe de Equipe', escopo: 'setor', verbos: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  });
  expect(chefeInteiro).toBeTruthy();

  // E SEM ele, 22023 nomeando Equipe.
  const erroChefe = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Chefe sem Equipe', escopo: 'setor', verbos: ['lancar', 'gerir_cargos'],
    }),
  );
  expect(erroChefe.code).toBe('22023');
  expect(erroChefe.message).toContain('Equipe');
  expect(erroChefe.message).toContain('gerir_pessoas');
  await db.close();
});

test('7.6: o cargo NOVO do default da 0030 continua valido sob o gatilho', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cargo novo', ver: 'ver_contas' });
  // Sem coluna `permissoes` no insert: cai no default `{lancar,anexar_nota,
  // editar_proprio}` (0030:80-87) -- os tres do modulo BASE.
  const { rows } = await db.query<{ id: string; permissoes: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1, 'Assistente')
     returning id, array_to_string(permissoes, ',') as permissoes`,
    [a.espaco],
  );
  // ANCORA POSITIVA: nasceu, e com os tres verbos do default.
  expect(rows[0].id).toBeTruthy();
  expect(rows[0].permissoes.split(',').sort()).toEqual([
    'anexar_nota', 'editar_proprio', 'lancar',
  ]);
  await db.close();
});

test('7.4: o dono ve tudo sem nenhum verbo marcado', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme dono', ver: 'ver_contas' });
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.espaco_membros
      where espaco_id = $1 and usuario_id = $2 and cargo_id is null and papel = 'dono'`,
    [a.espaco, a.dono],
  );
  // ANCORA POSITIVA: o dono realmente nao tem cargo nenhum.
  expect(rows[0].n).toBe(1);

  // 🔴 A CONSULTA RODA DENTRO DE `comoUsuario(db, a.dono, ...)`, e isso nao e
  // detalhe: `espacos_onde_posso` resolve por `auth.uid()`, e fora de uma sessao
  // o `auth.uid()` e NULL -- a funcao devolveria conjunto vazio para todo mundo.
  // Um `expect(typeof tem).toBe('boolean')` passaria com `false` nos oito e nao
  // aferiria NADA (o molde do verde falso: apague a perna do dono em 0032:95-110
  // e o teste continua verde).
  const vereditos = await comoUsuario(db, a.dono, async () => {
    const saida: boolean[] = [];
    for (const verbo of OITO) {
      const { rows: r } = await db.query<{ tem: boolean }>(
        `select exists (select 1 from public.espacos_onde_posso($1::public.permissao_cargo) e
                         where e = $2) as tem`,
        [verbo, a.espaco],
      );
      saida.push(r[0].tem);
    }
    return saida;
  });
  // E `espacos_onde_posso` o inclui nos OITO, sem ele ter verbo nenhum.
  expect(vereditos).toHaveLength(8);
  vereditos.forEach((tem, i) => {
    expect(tem, `o dono nao passou em ${OITO[i]}`).toBe(true);
  });
  await db.close();
});

test('12.4: conciliar com `ver_contas` grava o saldo REAL -- e sem o verbo o cargo nem existe', async () => {
  // 🔴 O PORQUE DESTE TESTE: a perna de filtro que o BLOCO D pos em
  // `saldo_efetivado_da_conta` alcanca DOIS caminhos de ESCRITA --
  // `abrir_conciliacao` (0068:313) e `fechar_conciliacao` (0068:393). Um cargo
  // com `conciliar_banco` e SEM `ver_contas` gravaria `saldo_do_sistema = 0`
  // sem erro nenhum, assinando uma diferenca falsa no historico auditado. O que
  // fecha esse buraco e ESTA tarefa: o gatilho do BLOCO F torna esse cargo
  // impossivel de existir, e a concessao do BLOCO E garante que nenhum legado
  // fique nesse estado.
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme conciliacao', ver: 'ver_contas' });
  await db.query(`update public.contas set saldo_inicial = 250 where id = $1`, [a.conta]);

  // O conciliador e um MEMBRO, nunca o dono: e o dono que passaria por qualquer
  // guarda sem provar nada (`espacos_onde_posso` curto-circuita para ele).
  const conciliador = await membroCom(db, a, {
    nome: 'Conciliador', escopo: 'tudo', verbos: ['lancar', 'ver_contas', 'conciliar_banco'],
  });

  // ANCORA POSITIVA: o saldo REAL da conta, medido pelo dono.
  const saldoDoDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ saldo: string }>(
      `select public.saldo_efetivado_da_conta($1, date '2026-12-31')::text as saldo`,
      [a.conta],
    );
    return Number(rows[0].saldo);
  });
  expect(saldoDoDono).toBe(250);

  const conciliacao = await comoUsuario(db, conciliador, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-12-31', 250) as id`,
      [a.conta],
    );
    return rows[0].id;
  });
  const naAbertura = await db.query<{ saldo: string }>(
    `select saldo_do_sistema::text as saldo from public.conciliacoes where id = $1`,
    [conciliacao],
  );
  expect(Number(naAbertura.rows[0].saldo)).toBe(saldoDoDono);

  // E o FECHAMENTO recalcula e grava -- o caminho mais grave dos dois.
  await comoUsuario(db, conciliador, () =>
    db.query(`select public.fechar_conciliacao($1)`, [conciliacao]),
  );
  const noFechamento = await db.query<{ saldo: string; fechada: string | null }>(
    `select saldo_do_sistema::text as saldo, fechada_em::text as fechada
       from public.conciliacoes where id = $1`,
    [conciliacao],
  );
  expect(Number(noFechamento.rows[0].saldo)).toBe(saldoDoDono);
  expect(noFechamento.rows[0].fechada).not.toBeNull();

  // E o cargo torto -- `conciliar_banco` sem `ver_contas` -- nao chega a nascer.
  const erro = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Conciliador torto', escopo: 'tudo', verbos: ['lancar', 'conciliar_banco'],
    }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Contas');
  await db.close();
});

// ── A IDA E VOLTA DO `0071_down` ────────────────────────────────────────────
//
// 🔴 O QUE SE PROVA AQUI E O CATALOGO, nao o dado: sobe (todas as migrations,
// 0071 inclusive), DESCE (a 0071_down) e confere que o banco ficou EXATAMENTE
// como a 0070 o deixa; depois SOBE DE NOVO e confere que voltou ao estado da
// primeira subida, hash a hash.
//
// 🔴 A FOTO DE REFERENCIA E UM SEGUNDO BANCO, PARADO NA 0070. Aferir so
// "a policy ficou diferente da 0071" nao prova restauracao nenhuma: uma policy
// escrita errada no `0071_down` tambem seria diferente, e o teste passaria
// verde com o banco em terceiro estado. `bancoComMigrationsReais(ate)` ja aceita
// a epoca (`helpers/pglite-rls.ts`, o parametro `ate` corta a lista no numero
// dado, INCLUSIVE) -- NENHUMA mudanca no helper e necessaria.

//  AS SETE DA ONDA DE 24/09 ENTRAM NESTA LISTA (`pedido_comissoes_select`, as
// tres filhas de fechamento de horas, `fatura_tributos_select`,
// `cliente_documentos_select` e `cliente_contatos_select`): sem o nome aqui, o
// `0071_down` poderia esquecer de restaurar qualquer uma delas e a comparacao
// de catalogo continuaria verde -- ela so mede o que esta nomeado.
const POLICIES = [
  'pedidos_select', 'pedido_comissoes_select',
  'contratos_select', 'contrato_aditivos_select',
  'contrato_cobrancas_select', 'contrato_assinaturas_select',
  'contrato_fechamentos_horas_select', 'contrato_saldo_consumos_select',
  'contrato_fechamento_eventos_select', 'oportunidades_select',
  'faturas_select', 'fatura_itens_select', 'fatura_tributos_select',
  'chamados_select', 'orcamentos_select', 'metas_select',
  'contas_select', 'fornecedores_select', 'clientes_select',
  'cliente_documentos_select', 'cliente_contatos_select',
];

const FUNCOES = [
  'saldo_efetivado_da_conta', 'posicao_de_caixa', 'titulos_por_faixa',
  'projecao_de_caixa', 'previa_de_vencimentos', 'consumo_de_horas', 'horas_a_faturar',
  'comissoes_do_espaco', 'periodos_a_fechar',
];

async function fotoDoCatalogo(db: PGlite) {
  //  `qual` E `with_check` juntos: uma policy de SELECT so tem `qual`, mas
  // fotografar os dois e o que impede um `with_check` de aparecer (ou sumir) sem
  // ninguem notar. Os dois entram no MESMO md5, entao a diferenca de qualquer um
  // muda o hash.
  const { rows: policies } = await db.query<{ policyname: string; hash: string }>(
    `select p.policyname,
            md5(coalesce(p.qual, '') || '|' || coalesce(p.with_check, '')) as hash
       from pg_policies p
      where p.schemaname = 'public' and p.policyname = any ($1::text[])
      order by p.policyname`,
    [POLICIES],
  );
  const { rows: funcoes } = await db.query<{ proname: string; hash: string }>(
    `select p.proname, md5(p.prosrc) as hash
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FUNCOES],
  );
  //  AS TRES VIEWS DE ESCOLHA, nomeadas: a de contratos nasceu na Task 11b
  // (23/09) e o `0071_down` tem de derruba-la junto das outras duas. Contar por
  // `like '%_para_escolha'` deixaria uma view NOVA entrar na conta sozinha.
  const { rows: views } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v'
        and c.relname in ('contas_para_escolha', 'clientes_para_escolha',
                          'contratos_para_escolha')`,
  );
  const { rows: gatilho } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_trigger g join pg_class c on c.oid = g.tgrelid
      where c.relname = 'cargos' and not g.tgisinternal
        and g.tgname = 'trg_cargos_coerencia_de_modulo'`,
  );
  const { rows: coluna } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'oportunidades'
        and a.attname = 'criado_por' and a.attnum > 0 and not a.attisdropped`,
  );
  const { rows: cargos } = await db.query<{ comVer: number }>(
    `select count(*) filter (where permissoes && $1::text[]::public.permissao_cargo[])::int as "comVer"
       from public.cargos`,
    [OITO],
  );
  //  OS ARRAYS DE `cargos`, cargo a cargo. A chave e `nome`, nunca o `id`: os
  // ids sao uuid aleatorio e nunca bateriam entre dois bancos. Os verbos vao
  // ORDENADOS porque `permissoes || array[...]` anexa no fim e a ordem nao e
  // contrato -- o conjunto e.
  //
  // 🔴 DOIS VERBOS FICAM DE FORA DA COMPARACAO, E A EXCLUSAO E DECLARADA, nao
  // conveniencia: `usar_consultor` e `gerir_pessoas`. A subida concede o primeiro
  // a TODO cargo e o segundo a todo cargo com `gerir_cargos`, e o `0071_down`
  // NAO os remove -- QUAL cargo ja os tinha antes nao e recuperavel depois do
  // fato, e tirar de todos seria RETIRAR ALCADA de quem sempre a teve. O limite
  // esta escrito no cabecalho do `0071_down.sql` (item 4). TODO O RESTO do array
  // continua comparado EXATAMENTE, verbo a verbo -- inclusive os oito `ver_`,
  // que o rollback remove e cuja permanencia seria pega aqui.
  const { rows: verbos } = await db.query<{ linha: string }>(
    `select c.nome || ':' || array_to_string(array(
              select v from unnest(c.permissoes) as v
               where v::text not in ('usar_consultor', 'gerir_pessoas')
               order by v
            ), ',') as linha
       from public.cargos c
      order by 1`,
  );
  return {
    policies: policies.map((r) => `${r.policyname}:${r.hash}`),
    funcoes: funcoes.map((r) => `${r.proname}:${r.hash}`),
    views: views[0].n,
    gatilhos: gatilho[0].n,
    coluna: coluna[0].n,
    cargosComVer: cargos[0].comVer,
    cargosVerbos: verbos.map((r) => r.linha),
  };
}

test('0071_down: sobe, desce e o catalogo volta IGUAL ao estado da 0070', async () => {
  // A FOTO DE REFERENCIA: um banco parado na 0070, que e o estado exato que o
  // rollback promete devolver. Os MESMOS cargos legados dos dois lados -- sem
  // eles a comparacao de `cargos` seria entre duas listas vazias, verde por
  // vacuidade.
  const antes0070 = await bancoComMigrationsReais(70);
  await semearCargosLegados(antes0070);
  const foto0070 = await fotoDoCatalogo(antes0070);
  await antes0070.close();

  const db = await bancoComMigrationsReais(70);
  await semearCargosLegados(db);
  await db.exec(lerUp());

  const comA0071 = await fotoDoCatalogo(db);
  // ANCORA POSITIVA: o estado de partida e MESMO o da 0071, e ele DIFERE da
  // foto da 0070 -- se as duas fossem iguais, a migration nao teria feito nada
  // e o resto deste teste passaria por vacuidade.
  expect(comA0071.policies).toHaveLength(POLICIES.length);
  expect(comA0071.funcoes).toHaveLength(FUNCOES.length);
  expect(comA0071.views).toBe(3);
  expect(comA0071.gatilhos).toBe(1);
  expect(comA0071.coluna).toBe(1);
  expect(comA0071.cargosComVer).toBeGreaterThan(0);
  expect(comA0071.policies).not.toEqual(foto0070.policies);
  expect(comA0071.funcoes).not.toEqual(foto0070.funcoes);
  expect(foto0070.views).toBe(0);
  expect(foto0070.gatilhos).toBe(0);
  expect(foto0070.coluna).toBe(0);
  expect(foto0070.cargosComVer).toBe(0);

  // ── A DESCIDA ────────────────────────────────────────────────────────────
  await db.exec(lerDown());
  const depois = await fotoDoCatalogo(db);

  // 🔴 IGUALDADE, e nao "ficou diferente da 0071". Os hashes de `qual`/`with_check`
  // das catorze policies e o `md5(prosrc)` das sete funcoes tem de bater LETRA
  // POR LETRA com o banco parado na 0070. Uma policy restaurada com o texto
  // errado tambem ficaria "diferente da 0071", e a assercao fraca a deixaria
  // passar -- com o banco num TERCEIRO estado que ninguem escreveu.
  expect(depois.policies).toEqual(foto0070.policies);
  expect(depois.funcoes).toEqual(foto0070.funcoes);
  // As tres views sumiram, o gatilho sumiu e a coluna sumiu.
  expect(depois.views).toBe(0);
  expect(depois.gatilhos).toBe(0);
  expect(depois.coluna).toBe(0);
  // E NENHUM cargo carrega mais um `ver_` -- os arrays foram limpos.
  expect(depois.cargosComVer).toBe(0);
  // Os arrays de `cargos` voltaram aos MESMOS conjuntos da 0070, cargo a cargo.
  expect(depois.cargosVerbos).toEqual(foto0070.cargosVerbos);

  // E o marcador `-- 0071 ` saiu das sete, junto com a guarda que ele anuncia --
  // redundante com a igualdade de `md5(prosrc)` acima, e deliberadamente: e esta
  // assercao que NOMEIA o defeito quando a de igualdade falha (um diff de md5
  // diz "mudou", nunca "o que").
  const { rows: marcadores } = await db.query<{
    proname: string; m71: boolean; onde: boolean; m68: boolean;
  }>(
    `select p.proname,
            p.prosrc like '%-- 0071 %'        as m71,
            p.prosrc like '%espacos_onde_posso%' as onde,
            p.prosrc like '%-- 0068 %'        as m68
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FUNCOES],
  );
  // ANCORA POSITIVA: as sete continuam existindo -- um `drop` no lugar do
  // `create or replace` deixaria as duas negativas abaixo verdes por ausencia.
  expect(marcadores).toHaveLength(FUNCOES.length);
  expect(marcadores.filter((r) => r.m71).map((r) => r.proname)).toEqual([]);
  // E NENHUMA consulta mais `espacos_onde_posso`: o texto de origem das SETE
  // (0068:179-1798 e 0064:1759-2702) nao o nomeia uma unica vez -- medido.
  expect(marcadores.filter((r) => r.onde).map((r) => r.proname)).toEqual([]);
  // AS QUATRO DA 0068 VOLTAM COM O MARCADOR DE ORIGEM. As TRES da 0064 nao
  // entram nesta lista porque NUNCA tiveram marcador: foi o BLOCO D da 0071 que
  // criou um nelas (o cabecalho do bloco diz isso por extenso). A ancora
  // positiva delas e a igualdade de `md5(prosrc)` logo acima.
  expect(marcadores.filter((r) => r.m68).map((r) => r.proname).sort()).toEqual([
    'posicao_de_caixa', 'projecao_de_caixa', 'saldo_efetivado_da_conta', 'titulos_por_faixa',
  ]);

  // ── A SUBIDA DE NOVO ─────────────────────────────────────────────────────
  //  Aplicar a 0071 sobre o banco descido tem de devolver o MESMO catalogo, e
  // as assercoes do BLOCO G rodam de novo -- elas abortariam aqui se algo
  // tivesse ficado pelo caminho.
  await db.exec(lerUp());
  const denovo = await fotoDoCatalogo(db);
  expect(denovo.policies).toEqual(comA0071.policies);
  expect(denovo.funcoes).toEqual(comA0071.funcoes);
  expect(denovo.views).toBe(3);
  expect(denovo.gatilhos).toBe(1);
  expect(denovo.coluna).toBe(1);
  expect(denovo.cargosComVer).toBe(comA0071.cargosComVer);
  expect(denovo.cargosVerbos).toEqual(comA0071.cargosVerbos);
  await db.close();
});
