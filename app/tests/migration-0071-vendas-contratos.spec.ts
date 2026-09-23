import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';
import { cargoCom, contarComo, espacoComTresAtores } from './helpers/hierarquia-fabricas';
import type { TresAtores } from './helpers/hierarquia-fabricas';

const CONTA_PEDIDOS = 'select count(*)::int as n from public.pedidos';
const CONTA_CONTRATOS = 'select count(*)::int as n from public.contratos';
const CONTA_OPORTUNIDADES = 'select count(*)::int as n from public.oportunidades';

type Pg = import('@electric-sql/pglite').PGlite;

/**
 * Uma oportunidade, com autor escolhido. `estagio` fica no default `'lead'`
 * (enum `public.estagio_oportunidade`, 0052:53-54) -- nenhum teste desta fase
 * depende do estagio.
 *
 * 🔴 `responsavel` E OPCIONAL E EXISTE POR UMA PERNA DE POLICY. O `using` de
 * `oportunidades_select` tem TRES pernas de alcance (escopo `tudo`, `criado_por`
 * e `responsavel_id`), e sem este parametro a terceira nunca e exercitada:
 * todo cenario semearia `responsavel_id` nulo, e apagar a perna
 * `responsavel_id = auth.uid()` da policy deixaria a suite inteira VERDE.
 * Nulo quando nao informado -- e a coluna e nulavel (0052:135).
 */
async function semearOportunidade(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; titulo: string; responsavel?: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, criado_por, responsavel_id)
     values ($1, $2, $3, $4, $5) returning id`,
    [a.espaco, a.cliente, opcoes.titulo, opcoes.autor, opcoes.responsavel ?? null],
  );
  return rows[0].id;
}

/**
 * Um pedido rascunho, gravado como SUPERUSUARIO, com autor e setor escolhidos.
 * `cliente_id`, `oportunidade_id` e `conta_id` sao NOT NULL (0054) -- por isso a
 * oportunidade entra como parametro, e nao nasce aqui: assim a contagem de
 * `public.oportunidades` continua deterministica em cada teste.
 */
async function semearPedido(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; setor: string | null; oportunidade: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.pedidos
       (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, criado_por, status, condicao_dias)
     values ($1, $2, $3, $4, $5, $6, 'rascunho', array[30]) returning id`,
    [a.espaco, a.cliente, opcoes.oportunidade, a.conta, opcoes.setor, opcoes.autor],
  );
  return rows[0].id;
}

/** Um contrato rascunho, com autor e setor escolhidos. */
async function semearContrato(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; setor: string | null },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos (espaco_id, cliente_id, setor_id, criado_por, titulo, valor_periodo)
     values ($1, $2, $3, $4, 'Contrato de teste', 1000) returning id`,
    [a.espaco, a.cliente, opcoes.setor, opcoes.autor],
  );
  return rows[0].id;
}

test('5.1: pedidos -- tres atores, com o `ver_vendas` decidindo a linha', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme vendas', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });

  // ANCORA POSITIVA: o dono ve, sem ter verbo nenhum marcado.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(1);
  // Quem tem `ver_vendas` com escopo `tudo` tambem ve.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  // E quem NAO tem o verbo nao ve -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTA_PEDIDOS)).toBe(0);
  await db.close();
});

test('5.1: pedidos -- escopo `setor` ve o do proprio setor e nao o do outro', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme vendas setor', ver: 'ver_vendas', escopo: 'setor',
  });
  //  UMA OPORTUNIDADE POR PEDIDO, e nao e estilo: `uq_pedidos_oportunidade_viva`
  // (0054:249-253) so admite UM pedido vivo por oportunidade -- dois pedidos
  // sobre a mesma oportunidade colidem com 23505 antes de qualquer policy rodar.
  const op1 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 1' });
  const op2 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 2' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op1 });
  await semearPedido(db, a, { autor: a.dono, setor: a.outroSetor, oportunidade: op2 });

  // ANCORA POSITIVA: os DOIS pedidos existem -- o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // O de escopo `setor` ve so o do setor dele.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  await db.close();
});

test('5.1: pedidos -- escopo `proprios` ve so o que ele mesmo criou', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme vendas proprios', ver: 'ver_vendas', escopo: 'proprios',
  });
  //  UMA OPORTUNIDADE POR PEDIDO -- `uq_pedidos_oportunidade_viva` (0054:249-253).
  const op1 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 1' });
  const op2 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 2' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op1 });
  await semearPedido(db, a, { autor: a.comVer, setor: a.setor, oportunidade: op2 });

  // ANCORA POSITIVA: os DOIS existem.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // E ele so alcanca o proprio.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  await db.close();
});

test('5.1: pedido_itens e pedido_parcelas seguem o pai, sem perna propria de verbo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme itens', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  const pedido = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await db.query(
    `insert into public.pedido_itens (espaco_id, pedido_id, descricao, quantidade, valor_unitario)
     values ($1, $2, 'Servico', 1, 100)`,
    [a.espaco, pedido],
  );

  const CONTA_ITENS = 'select count(*)::int as n from public.pedido_itens';
  // ANCORA POSITIVA: o item existe e o dono o alcanca pelo pai.
  expect(await contarComo(db, a.dono, CONTA_ITENS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ITENS)).toBe(1);
  // E some junto com o pai para quem nao tem `ver_vendas`.
  expect(await contarComo(db, a.semVer, CONTA_ITENS)).toBe(0);
  await db.close();
});

test('6.1: contratos -- a divida 157 fecha: escopo `setor` ve so o do proprio setor', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme contratos', ver: 'ver_contratos', escopo: 'setor',
  });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  await semearContrato(db, a, { autor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: os dois contratos existem, e o dono os ve com valores.
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(2);
  // A divida 157, fechada: o de escopo `setor` para de ver a empresa inteira.
  expect(await contarComo(db, a.comVer, CONTA_CONTRATOS)).toBe(1);
  // E quem nao tem `ver_contratos` nao ve nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('6.5/6.6: aditivos, cobrancas e assinaturas seguem o contrato, por delegacao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme aditivos', ver: 'ver_contratos' });
  const contrato = await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  //  As colunas NOT NULL de `contrato_aditivos` (0058): espaco_id, contrato_id,
  // numero, tipo, valor_anterior, valor_novo e vigencia. E o check
  // `contrato_aditivos_reajuste_tem_percentual` exige `percentual` quando o
  // tipo e 'reajuste' -- por isso ele vai aqui, e nao e enfeite.
  await db.query(
    `insert into public.contrato_aditivos
       (espaco_id, contrato_id, numero, tipo, percentual, valor_anterior, valor_novo, vigencia)
     values ($1, $2, 1, 'reajuste', 10.00, 1000, 1100, date '2026-01-01')`,
    [a.espaco, contrato],
  );
  //  `contrato_cobrancas` (0058:135-175), NOT NULL medidas: espaco_id,
  // contrato_id, numero, competencia, vencimento, valor. Os checks nomeados:
  // `contrato_cobrancas_competencia_dia_1` (a competencia cai no dia 1) e
  // `contrato_cobrancas_vencimento_no_mes` (vencimento entre a competencia e
  // competencia + 27). Por isso as duas datas sao 2026-01-01 e 2026-01-10.
  await db.query(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor)
     values ($1, $2, 1, date '2026-01-01', date '2026-01-10', 1000)`,
    [a.espaco, contrato],
  );
  //  `contrato_assinaturas` (0057:380-402), NOT NULL medidas: espaco_id,
  // contrato_id, parte, nome_signatario, via, assinado_em. `parte` e
  // 'empresa'|'cliente'; `via` e um dos cinco do check; e o
  // `contrato_assinaturas_nome_nao_vazio` exige nome com conteudo.
  await db.query(
    `insert into public.contrato_assinaturas
       (espaco_id, contrato_id, parte, nome_signatario, via, assinado_em)
     values ($1, $2, 'empresa', 'Maria Torres', 'presencial', timestamptz '2026-01-05 10:00:00+00')`,
    [a.espaco, contrato],
  );

  const CONTA_ADITIVOS = 'select count(*)::int as n from public.contrato_aditivos';
  const CONTA_COBRANCAS = 'select count(*)::int as n from public.contrato_cobrancas';
  const CONTA_ASSINATURAS = 'select count(*)::int as n from public.contrato_assinaturas';
  // ANCORA POSITIVA: as TRES filhas existem e o dono as alcanca.
  expect(await contarComo(db, a.dono, CONTA_ADITIVOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_COBRANCAS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_ASSINATURAS)).toBe(1);
  // Quem tem `ver_contratos` alcanca as tres pelo pai.
  expect(await contarComo(db, a.comVer, CONTA_ADITIVOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_COBRANCAS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ASSINATURAS)).toBe(1);
  // E as tres somem junto com o contrato para quem nao tem o verbo.
  expect(await contarComo(db, a.semVer, CONTA_ADITIVOS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_COBRANCAS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_ASSINATURAS)).toBe(0);
  await db.close();
});

test('4.2: oportunidades -- a coluna `criado_por` existe, tem default auth.uid() e aceita autor', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme funil', ver: 'ver_comercial' });
  // 🔴 ESTE TESTE NAO PROVA O BACKFILL, E O NOME DIZ ISSO. Semear a linha ANTES
  // de a coluna existir e impossivel no arnes (a migration ja rodou quando o
  // teste comeca), e um teste que rodasse ele mesmo o `update` estaria aferindo
  // o proprio update: apagar o backfill do BLOCO A o deixaria verde. A prova do
  // backfill e a assercao G7 da propria migration (Task 7, BLOCO G), que aborta
  // a transacao se sobrar oportunidade com responsavel e sem autor.
  await db.query(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, responsavel_id, criado_por)
     values ($1, $2, 'Renovacao 2027', $3, $3)`,
    [a.espaco, a.cliente, a.comVer],
  );

  const { rows } = await db.query<{ criado_por: string | null; tem_default: string | null }>(
    `select o.criado_por,
            (select d.adsrc from (
               select pg_get_expr(ad.adbin, ad.adrelid) as adsrc
                 from pg_attrdef ad
                 join pg_attribute at on at.attrelid = ad.adrelid and at.attnum = ad.adnum
                 join pg_class c on c.oid = ad.adrelid
                where c.relname = 'oportunidades' and at.attname = 'criado_por'
             ) d) as tem_default
       from public.oportunidades o`,
  );
  // ANCORA POSITIVA: a coluna existe, esta preenchida e o default e `auth.uid()`.
  expect(rows).toHaveLength(1);
  expect(rows[0].criado_por).toBe(a.comVer);
  expect(rows[0].tem_default).toContain('uid');
  await db.close();
});

test('4.2: oportunidades -- escopo `proprios` alcanca a que ele criou, e so ela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme funil proprios', ver: 'ver_comercial', escopo: 'proprios',
  });
  await semearOportunidade(db, a, { autor: a.comVer, titulo: 'Dele' });
  await semearOportunidade(db, a, { autor: a.dono, titulo: 'Do dono' });

  // ANCORA POSITIVA: as duas existem.
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(2);
  // Ele alcanca so a propria...
  expect(await contarComo(db, a.comVer, CONTA_OPORTUNIDADES)).toBe(1);
  // ...e quem nao tem `ver_comercial` nao alcanca nenhuma.
  expect(await contarComo(db, a.semVer, CONTA_OPORTUNIDADES)).toBe(0);
  await db.close();
});

test('4.2: oportunidades -- a perna `responsavel_id` alcanca o que ele NAO criou', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme funil responsavel', ver: 'ver_comercial', escopo: 'proprios',
  });
  // 🔴 A LINHA E DO DONO E O RESPONSAVEL E OUTRO. Com escopo `proprios`, a unica
  // perna que pode alcanca-la e `responsavel_id = auth.uid()` -- `criado_por` e
  // do dono e `espacos_escopo_tudo()` nao o inclui. Apagar essa perna da policy
  // derruba ESTE caso e nenhum outro.
  await semearOportunidade(db, a, {
    autor: a.dono, titulo: 'Repasse', responsavel: a.comVer,
  });

  // ANCORA POSITIVA: o dono ve a linha dele.
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(1);
  // O responsavel alcanca, mesmo sem ter criado...
  expect(await contarComo(db, a.comVer, CONTA_OPORTUNIDADES)).toBe(1);
  // ...e quem nao tem `ver_comercial` nao alcanca, nem sendo do mesmo espaco.
  expect(await contarComo(db, a.semVer, CONTA_OPORTUNIDADES)).toBe(0);
  await db.close();
});

test('3.5: um cargo com `ver_vendas` NAO ganha contratos de brinde', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cruzado', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });

  // ANCORA POSITIVA: ele ve o pedido -- o verbo que ele TEM funciona.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  // E o verbo que ele NAO tem nao vaza.
  expect(await contarComo(db, a.comVer, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('3.5: dois espacos -- o verbo num nao abre o outro', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B', ver: 'ver_vendas' });
  const opA = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base A' });
  const opB = await semearOportunidade(db, b, { autor: b.dono, titulo: 'Base B' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: opA });
  await semearPedido(db, b, { autor: b.dono, setor: b.setor, oportunidade: opB });

  // ANCORA POSITIVA: cada um ve o pedido da PROPRIA empresa.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  expect(await contarComo(db, b.comVer, CONTA_PEDIDOS)).toBe(1);
  // E o total de pedidos no banco e DOIS -- ninguem ve os dois.
  const { rows } = await db.query<{ n: number }>(CONTA_PEDIDOS);
  expect(Number(rows[0].n)).toBe(2);
  await db.close();
});

test('3.5: um cargo avulso sem verbo nenhum ve zero linhas das tres familias', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme nu', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Qualquer' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });

  const cargo = await cargoCom(db, a.espaco, {
    nome: 'So consultor', escopo: 'proprios',
    verbos: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
  });
  //  `criarUsuario` (helpers/pglite-rls.ts:171) e nao um `insert` cru em
  // `auth.users`: e ele que dispara o gatilho REAL de signup (`handle_new_user`),
  // como em producao. O insert direto pula o gatilho e deixa o ator sem perfil.
  const soConsultor = await criarUsuario(db, { email: 'so-consultor@hierarquia.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [a.espaco, soConsultor, cargo, a.setor],
  );

  // ANCORA POSITIVA: as tres linhas existem, e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(1);
  // E o cargo "so consultor" nao alcanca nenhuma.
  expect(await contarComo(db, soConsultor, CONTA_PEDIDOS)).toBe(0);
  expect(await contarComo(db, soConsultor, CONTA_CONTRATOS)).toBe(0);
  expect(await contarComo(db, soConsultor, CONTA_OPORTUNIDADES)).toBe(0);
  await db.close();
});
