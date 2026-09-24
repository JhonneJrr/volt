import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';
import {
  cargoCom,
  contarComo,
  espacoComTresAtores,
  idsComo,
  semearContrato,
  semearOportunidade,
  semearPedido,
} from './helpers/hierarquia-fabricas';

const CONTA_PEDIDOS = 'select count(*)::int as n from public.pedidos';
const CONTA_CONTRATOS = 'select count(*)::int as n from public.contratos';
const CONTA_OPORTUNIDADES = 'select count(*)::int as n from public.oportunidades';
const IDS_PEDIDOS = 'select id from public.pedidos';
const IDS_CONTRATOS = 'select id from public.contratos';
const IDS_OPORTUNIDADES = 'select id from public.oportunidades';

/**
 * As tres familias do BLOCO A da 0071, sob RLS de verdade.
 *
 * 🔴 CONTAGEM SOZINHA NAO PROVA RECORTE. Onde o cenario semeia mais de uma
 * linha, a assercao e `idsComo(...)` -- a IDENTIDADE da linha alcancada. Um
 * `toBe(1)` fica verde se a policy trocar a linha certa pela errada, e e esse
 * o falso verde que o `idsComo` fecha.
 *
 * As fabricas e os semeadores vivem em `helpers/hierarquia-fabricas.ts`, nunca
 * aqui: importar de um `.spec.ts` registraria os `test()` dele de novo na suite
 * que importa, e cinco specs desta fase usam os mesmos semeadores.
 */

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
  const noSetorDele = await semearPedido(db, a, {
    autor: a.dono, setor: a.setor, oportunidade: op1,
  });
  await semearPedido(db, a, { autor: a.dono, setor: a.outroSetor, oportunidade: op2 });

  // ANCORA POSITIVA: os DOIS pedidos existem -- o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // O de escopo `setor` ve so o do setor dele -- e E ele, nao o outro.
  expect(await idsComo(db, a.comVer, IDS_PEDIDOS)).toEqual([noSetorDele]);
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
  const dele = await semearPedido(db, a, {
    autor: a.comVer, setor: a.setor, oportunidade: op2,
  });

  // ANCORA POSITIVA: os DOIS existem.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // E ele so alcanca o proprio -- o id prova qual.
  expect(await idsComo(db, a.comVer, IDS_PEDIDOS)).toEqual([dele]);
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
  //  `pedido_parcelas` (0054:291-311), NOT NULL medidas: espaco_id, pedido_id,
  // numero, dias, vencimento e valor. Semeada como SUPERUSUARIO porque a tabela
  // e SELADA -- "SEM POLICY DE ESCRITA: so aprovar_pedido e cancelar_pedido
  // escrevem aqui" (0054:314). O que se prova e a LEITURA dela.
  await db.query(
    `insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
     values ($1, $2, 1, 30, date '2026-02-01', 100)`,
    [a.espaco, pedido],
  );

  const CONTA_ITENS = 'select count(*)::int as n from public.pedido_itens';
  const CONTA_PARCELAS = 'select count(*)::int as n from public.pedido_parcelas';
  // ANCORA POSITIVA: item e parcela existem, e o dono os alcanca pelo pai.
  expect(await contarComo(db, a.dono, CONTA_ITENS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_PARCELAS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ITENS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_PARCELAS)).toBe(1);
  // E os dois somem junto com o pai para quem nao tem `ver_vendas`.
  expect(await contarComo(db, a.semVer, CONTA_ITENS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_PARCELAS)).toBe(0);
  await db.close();
});

test('5.1: nulo estrutural -- pedido sem setor aparece na empresa SEM setores e some na que TEM', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) A EMPRESA QUE AINDA NAO CRIOU SETOR NENHUM -- o caso 3 de 0032:163-177.
  // E o UNICO cenario em que a perna `setor_id is null and espaco_id in
  // (espacos_sem_setor())` pode decidir a linha: com setores no espaco a funcao
  // devolve vazio e a perna nunca alcanca nada. Sem este caso, apagar a perna
  // das policies deixaria a suite inteira VERDE.
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme sem setores', ver: 'ver_vendas', escopo: 'setor', semSetores: true,
  });
  const opSem = await semearOportunidade(db, sem, { autor: sem.dono, titulo: 'Base' });
  const pedidoSem = await semearPedido(db, sem, {
    autor: sem.dono, setor: null, oportunidade: opSem,
  });

  // ANCORA POSITIVA: o pedido existe e o dono o ve.
  expect(await contarComo(db, sem.dono, CONTA_PEDIDOS)).toBe(1);
  // O de escopo `setor` (e sem setor_id) alcanca pelo NULO ESTRUTURAL.
  expect(await idsComo(db, sem.comVer, IDS_PEDIDOS)).toEqual([pedidoSem]);
  // E o verbo continua sendo a porta: quem nao o tem fica fora do mesmo jeito.
  expect(await contarComo(db, sem.semVer, CONTA_PEDIDOS)).toBe(0);

  //  (b) A MESMA linha de setor nulo numa empresa que JA TEM setores nao libera
  // nada: ali o nulo e de AUTOR SEM SETOR (caso 2), e continua dependendo de
  // autoria. E a metade que impede a perna de virar um buraco.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme com setores', ver: 'ver_vendas', escopo: 'setor',
  });
  const opA = await semearOportunidade(db, com, { autor: com.dono, titulo: 'A' });
  const opB = await semearOportunidade(db, com, { autor: com.dono, titulo: 'B' });
  const noSetor = await semearPedido(db, com, {
    autor: com.dono, setor: com.setor, oportunidade: opA,
  });
  await semearPedido(db, com, { autor: com.dono, setor: null, oportunidade: opB });

  // ANCORA POSITIVA: os dois existem e o dono os ve.
  expect(await contarComo(db, com.dono, CONTA_PEDIDOS)).toBe(2);
  // E o de escopo `setor` alcanca SO o do setor dele -- o de setor nulo, nao.
  expect(await idsComo(db, com.comVer, IDS_PEDIDOS)).toEqual([noSetor]);
  await db.close();
});

test('6.1: contratos -- a divida 157 fecha: escopo `setor` ve so o do proprio setor', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme contratos', ver: 'ver_contratos', escopo: 'setor',
  });
  const noSetorDele = await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  await semearContrato(db, a, { autor: a.dono, setor: a.outroSetor, titulo: 'Do outro setor' });

  // ANCORA POSITIVA: os dois contratos existem, e o dono os ve com valores.
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(2);
  // A divida 157, fechada: o de escopo `setor` para de ver a empresa inteira --
  // e o id prova que o que sobrou e o do setor dele.
  expect(await idsComo(db, a.comVer, IDS_CONTRATOS)).toEqual([noSetorDele]);
  // E quem nao tem `ver_contratos` nao ve nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('6.1: contratos -- a perna `criado_por` alcanca o contrato que ele mesmo criou', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme contratos autoria', ver: 'ver_contratos', escopo: 'proprios',
  });
  //  O CONTRATO DELE MORA NO **OUTRO** SETOR, de proposito: assim nem a perna de
  // setor nem a do escopo `tudo` podem alcanca-lo. A unica que pode e
  // `criado_por = auth.uid()` -- apagar essa perna derruba ESTE caso.
  const dele = await semearContrato(db, a, {
    autor: a.comVer, setor: a.outroSetor, titulo: 'Meu contrato',
  });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor, titulo: 'Do dono' });

  //  UM COLEGA COM O MESMO VERBO E O MESMO ESCOPO, e nenhuma autoria. E ele que
  // isola a AUTORIA como causa: se o verbo bastasse, ele veria os dois.
  const cargoColega = await cargoCom(db, a.espaco, {
    nome: 'Colega proprios', escopo: 'proprios', verbos: ['lancar', 'ver_contratos'],
  });
  const colega = await criarUsuario(db, { email: 'colega-autoria@hierarquia.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [a.espaco, colega, cargoColega, a.setor],
  );

  // ANCORA POSITIVA: os dois contratos existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(2);
  // O autor alcanca o SEU, e o id prova que e o dele.
  expect(await idsComo(db, a.comVer, IDS_CONTRATOS)).toEqual([dele]);
  // E o colega, com o mesmo verbo e o mesmo escopo, nao alcanca nenhum.
  expect(await contarComo(db, colega, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('6.1: nulo estrutural -- contrato sem setor aparece na empresa SEM setores e some na que TEM', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) A empresa sem setor nenhum: o contrato de setor nulo do dono continua
  // a vista de quem tem o verbo, mesmo com escopo `setor`.
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme contratos sem setores', ver: 'ver_contratos', escopo: 'setor', semSetores: true,
  });
  const contratoSem = await semearContrato(db, sem, { autor: sem.dono, setor: null });

  // ANCORA POSITIVA: o contrato existe e o dono o ve.
  expect(await contarComo(db, sem.dono, CONTA_CONTRATOS)).toBe(1);
  expect(await idsComo(db, sem.comVer, IDS_CONTRATOS)).toEqual([contratoSem]);
  // O verbo continua sendo a porta.
  expect(await contarComo(db, sem.semVer, CONTA_CONTRATOS)).toBe(0);

  //  (b) Com setores no espaco, o mesmo nulo nao libera nada.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme contratos com setores', ver: 'ver_contratos', escopo: 'setor',
  });
  const noSetor = await semearContrato(db, com, { autor: com.dono, setor: com.setor });
  await semearContrato(db, com, { autor: com.dono, setor: null, titulo: 'Sem setor' });

  // ANCORA POSITIVA: os dois existem e o dono os ve.
  expect(await contarComo(db, com.dono, CONTA_CONTRATOS)).toBe(2);
  expect(await idsComo(db, com.comVer, IDS_CONTRATOS)).toEqual([noSetor]);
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
  // backfill e a assercao A4 da propria migration (e a G7 da Task 7), que aborta
  // a transacao se alguma oportunidade com responsavel tiver outro autor.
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
  //  `auth.uid` INTEIRO, e nao so `uid`: `gen_random_uuid()` -- o default de
  // metade das colunas do banco -- tambem contem "uid", e a assercao fraca
  // passaria com o default errado.
  expect(rows[0].tem_default).toContain('auth.uid');
  await db.close();
});

test('4.2: oportunidades -- escopo `proprios` alcanca a que ele criou, e so ela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme funil proprios', ver: 'ver_comercial', escopo: 'proprios',
  });
  const dele = await semearOportunidade(db, a, { autor: a.comVer, titulo: 'Dele' });
  await semearOportunidade(db, a, { autor: a.dono, titulo: 'Do dono' });

  // ANCORA POSITIVA: as duas existem.
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(2);
  // Ele alcanca so a propria -- e o id prova qual.
  expect(await idsComo(db, a.comVer, IDS_OPORTUNIDADES)).toEqual([dele]);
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

test('4.2: nulo estrutural -- a empresa SEM setores mantem o funil a vista; a que TEM, nao', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) `oportunidades` NAO TEM `setor_id`, entao a perna adaptada e so
  // `espaco_id in (select espacos_sem_setor())`. Numa empresa que ainda nao
  // criou setor nenhum, o funil inteiro continua a vista de quem tem o verbo.
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme funil sem setores', ver: 'ver_comercial', escopo: 'setor', semSetores: true,
  });
  const doDono = await semearOportunidade(db, sem, { autor: sem.dono, titulo: 'Do dono' });

  // ANCORA POSITIVA: a oportunidade existe e o dono a ve.
  expect(await contarComo(db, sem.dono, CONTA_OPORTUNIDADES)).toBe(1);
  expect(await idsComo(db, sem.comVer, IDS_OPORTUNIDADES)).toEqual([doDono]);
  // E o verbo continua sendo a porta.
  expect(await contarComo(db, sem.semVer, CONTA_OPORTUNIDADES)).toBe(0);

  //  (b) Assim que a empresa tem setores, a perna fecha: escopo `setor` sem
  // autoria nao alcanca o funil de terceiro.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme funil com setores', ver: 'ver_comercial', escopo: 'setor',
  });
  await semearOportunidade(db, com, { autor: com.dono, titulo: 'Do dono' });

  // ANCORA POSITIVA: ela existe e o dono a ve.
  expect(await contarComo(db, com.dono, CONTA_OPORTUNIDADES)).toBe(1);
  expect(await contarComo(db, com.comVer, CONTA_OPORTUNIDADES)).toBe(0);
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
  const pedidoA = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: opA });
  const pedidoB = await semearPedido(db, b, { autor: b.dono, setor: b.setor, oportunidade: opB });

  // ANCORA POSITIVA: cada um ve o pedido da PROPRIA empresa, e o id diz qual.
  expect(await idsComo(db, a.comVer, IDS_PEDIDOS)).toEqual([pedidoA]);
  expect(await idsComo(db, b.comVer, IDS_PEDIDOS)).toEqual([pedidoB]);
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

// ─── A ONDA DE CONSERTO (24/09) -- o que o inventario da spec nao cobria ─────

test('5.6: pedido_comissoes -- sem `ver_vendas` nao ha comissao, nem a PROPRIA', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme comissao', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  const pedido = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  //  `pedido_comissoes` e SELADA para `authenticated` (0055) -- so o gatilho do
  // Bloco E da 0055 escreve. Semeada como SUPERUSUARIO, como as outras seladas
  // desta fase: o que se prova e a LEITURA.
  //  O BENEFICIARIO E O `semVer`, de proposito: e ele que exerce a MUDANCA DE
  // COMPORTAMENTO desta onda -- ate aqui `beneficiario_id = auth.uid()` liberava
  // a linha SOZINHA, sem verbo nenhum.
  await db.query(
    `insert into public.pedido_comissoes
       (espaco_id, pedido_id, beneficiario_id, base, percentual, valor, desconto_pct)
     values ($1, $2, $3, 1000, 5, 50, 0)`,
    [a.espaco, pedido, a.semVer],
  );

  const CONTA_COMISSOES = 'select count(*)::int as n from public.pedido_comissoes';
  // ANCORA POSITIVA: a comissao existe e o dono a ve, com base, percentual e valor.
  const doDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ valor: string }>(
      `select valor::text as valor from public.pedido_comissoes`,
    );
    return rows.map((r) => r.valor);
  });
  expect(doDono).toHaveLength(1);
  // Quem tem `ver_vendas` com escopo `tudo` alcanca a comissao de terceiro.
  expect(await contarComo(db, a.comVer, CONTA_COMISSOES)).toBe(1);
  // 🔴 MUDANCA DE COMPORTAMENTO DECLARADA: o BENEFICIARIO sem `ver_vendas` para
  // de ler a PROPRIA comissao. E a regua D1 ("sem o verbo, sem linha"), e o
  // BLOCO E a torna inofensiva no deploy -- todo cargo legado nasce com os oito.
  expect(await contarComo(db, a.semVer, CONTA_COMISSOES)).toBe(0);
  await db.close();
});

test('5.6: pedido_comissoes -- com `ver_vendas`, o escopo continua recortando', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme comissao escopo', ver: 'ver_vendas', escopo: 'proprios',
  });
  const op1 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 1' });
  const op2 = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base 2' });
  const p1 = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op1 });
  const p2 = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op2 });
  await db.query(
    `insert into public.pedido_comissoes
       (espaco_id, pedido_id, beneficiario_id, base, percentual, valor, desconto_pct)
     values ($1, $2, $3, 1000, 5, 50, 0), ($1, $4, $5, 2000, 5, 100, 0)`,
    [a.espaco, p1, a.comVer, p2, a.dono],
  );

  const CONTA_COMISSOES = 'select count(*)::int as n from public.pedido_comissoes';
  const IDS_POR_PEDIDO = 'select pedido_id as id from public.pedido_comissoes';
  // ANCORA POSITIVA: as DUAS comissoes existem e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_COMISSOES)).toBe(2);
  //  E o `comVer`, com o verbo mas SEM escopo `tudo`, alcanca so a DELE -- a
  // perna `beneficiario_id = auth.uid()` sobreviveu a onda, e o id prova qual.
  expect(await idsComo(db, a.comVer, IDS_POR_PEDIDO)).toEqual([p1]);
  await db.close();
});

test('7.4: fechamentos, consumos e eventos de horas seguem o CONTRATO, por delegacao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme fechamento', ver: 'ver_contratos' });
  const contrato = await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  //  `contrato_fechamentos_horas` (0064:1813-1834) -- NOT NULL medidas:
  // espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao,
  // franquia_horas (> 0), consumido_horas, saldo_teto_percentual (0064:2770) e
  // valor_hora_excedente. O check
  // `fechamentos_saldo_tem_validade` exige `saldo_expira_apos` quando ha saldo:
  // aqui o saldo e zero, entao a data fica nula.
  const { rows: fech } = await db.query<{ id: string }>(
    `insert into public.contrato_fechamentos_horas
       (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao,
        franquia_horas, consumido_horas, saldo_gerado_horas, saldo_teto_percentual,
        excedente_horas, valor_hora_excedente, valor_excedente)
     values ($1, $2, date '2026-01-01', date '2026-01-31', 'fechado',
             10, 12, 0, 0, 2, 150, 300) returning id`,
    [a.espaco, contrato],
  );
  //  UM SEGUNDO FECHAMENTO so para servir de ORIGEM ao consumo de saldo: a PK de
  // `contrato_saldo_consumos` e (consumidor, origem), e os dois sao fechamentos
  // do MESMO contrato.
  const { rows: origem } = await db.query<{ id: string }>(
    `insert into public.contrato_fechamentos_horas
       (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao,
        franquia_horas, consumido_horas, saldo_gerado_horas, saldo_expira_apos,
        saldo_teto_percentual, saldo_validade_periodos,
        excedente_horas, valor_hora_excedente, valor_excedente)
     values ($1, $2, date '2025-12-01', date '2025-12-31', 'fechado',
             10, 6, 4, date '2026-06-30', 50, 3, 0, 150, 0) returning id`,
    [a.espaco, contrato],
  );
  await db.query(
    `insert into public.contrato_saldo_consumos
       (espaco_id, fechamento_consumidor_id, fechamento_origem_id, horas)
     values ($1, $2, $3, 2)`,
    [a.espaco, fech[0].id, origem[0].id],
  );
  await db.query(
    `insert into public.contrato_fechamento_eventos
       (espaco_id, fechamento_id, evento, foto)
     values ($1, $2, 'fechado', '{}'::jsonb)`,
    [a.espaco, fech[0].id],
  );

  const CONTA_FECH = 'select count(*)::int as n from public.contrato_fechamentos_horas';
  const CONTA_CONSUMOS = 'select count(*)::int as n from public.contrato_saldo_consumos';
  const CONTA_EVENTOS = 'select count(*)::int as n from public.contrato_fechamento_eventos';
  // ANCORA POSITIVA: as tres familias existem e o dono as alcanca -- inclusive o
  // `valor_excedente`, que e DINHEIRO POR CONTRATO e era o que vazava.
  const dinheiroDoDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ valor_excedente: string }>(
      `select valor_excedente::text as valor_excedente
         from public.contrato_fechamentos_horas order by periodo_inicio`,
    );
    return rows.map((r) => Number(r.valor_excedente));
  });
  expect(dinheiroDoDono).toEqual([0, 300]);
  expect(await contarComo(db, a.dono, CONTA_CONSUMOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_EVENTOS)).toBe(1);
  // Quem tem `ver_contratos` alcanca as tres PELO PAI.
  expect(await contarComo(db, a.comVer, CONTA_FECH)).toBe(2);
  expect(await contarComo(db, a.comVer, CONTA_CONSUMOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_EVENTOS)).toBe(1);
  // E as tres somem junto com o contrato para quem nao tem o verbo -- era este o
  // buraco: as tres nasceram PLANAS, com o comentario da 0064 prometendo o
  // contrario.
  expect(await contarComo(db, a.semVer, CONTA_FECH)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_CONSUMOS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_EVENTOS)).toBe(0);
  await db.close();
});

test('7.4: o fechamento do contrato de OUTRO setor some para escopo `setor`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme fechamento setor', ver: 'ver_contratos', escopo: 'setor',
  });
  const doSetorDele = await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  const doOutro = await semearContrato(db, a, {
    autor: a.dono, setor: a.outroSetor, titulo: 'Do outro setor',
  });
  for (const contrato of [doSetorDele, doOutro]) {
    await db.query(
      `insert into public.contrato_fechamentos_horas
         (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao,
          franquia_horas, consumido_horas, saldo_teto_percentual, valor_hora_excedente)
       values ($1, $2, date '2026-01-01', date '2026-01-31', 'fechado', 10, 8, 0, 150)`,
      [a.espaco, contrato],
    );
  }

  const CONTA_FECH = 'select count(*)::int as n from public.contrato_fechamentos_horas';
  const IDS_POR_CONTRATO = 'select contrato_id as id from public.contrato_fechamentos_horas';
  // ANCORA POSITIVA: os DOIS fechamentos existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_FECH)).toBe(2);
  //  E a DELEGACAO herda o ESCOPO junto com o verbo: o de escopo `setor` alcanca
  // so o fechamento do contrato do setor dele -- e o id prova qual. Uma policy
  // que so tivesse ganhado a perna do verbo (sem delegar) devolveria os dois.
  expect(await idsComo(db, a.comVer, IDS_POR_CONTRATO)).toEqual([doSetorDele]);
  await db.close();
});
