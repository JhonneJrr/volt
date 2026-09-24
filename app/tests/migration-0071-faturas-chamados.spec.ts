import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import {
  contarComo,
  espacoComTresAtores,
  idsComo,
  semearCategoria,
  semearChamado,
  semearFatura,
} from './helpers/hierarquia-fabricas';

/**
 * As cinco policies do BLOCO B da 0071 (10.1 faturamento, 8.2 suporte,
 * 2.6 orcamento e 1.2 metas), sob RLS de verdade.
 *
 * 🔴 AS CINCO JA RECORTAVAM POR ESCOPO antes desta migration -- elas nao ganham
 * predicado novo, so a perna do verbo. Por isso cada familia tem DUAS provas: a
 * do verbo (`semVer` nao ve) e a do escopo que ja existia (a IDENTIDADE da
 * linha que `comVer` alcanca). Sem a segunda, a 0071 poderia ter apagado uma
 * perna de escopo e a suite ficaria verde.
 *
 * 🔴 CONTAGEM SOZINHA NAO PROVA RECORTE. Onde o cenario semeia mais de uma
 * linha, a assercao e `idsComo(...)`: um `toBe(1)` fica verde se a policy
 * trocar a linha certa pela errada.
 *
 * ⚠️ `chamados.setor_id` e NOT NULL (0064:456), logo NAO EXISTE chamado do nulo
 * estrutural: para o suporte as provas sao a do verbo, a de setor, a de
 * `criado_por` e a de `responsavel_id`, e nao o par (a)/(b) de
 * `espacos_sem_setor()` que as outras familias tem.
 *
 * As fabricas e os semeadores vivem em `helpers/hierarquia-fabricas.ts`, nunca
 * aqui: importar de um `.spec.ts` registraria os `test()` dele de novo na suite
 * que importa.
 */

const CONTA_FATURAS = 'select count(*)::int as n from public.faturas';
const CONTA_ITENS = 'select count(*)::int as n from public.fatura_itens';
const CONTA_CHAMADOS = 'select count(*)::int as n from public.chamados';
const CONTA_ORCAMENTOS = 'select count(*)::int as n from public.orcamentos';
const CONTA_METAS = 'select count(*)::int as n from public.metas';

const IDS_FATURAS = 'select id from public.faturas';
/** O item identificado pelo PAI: e a fatura que o cenario nomeia. */
const IDS_ITENS_POR_FATURA = 'select fatura_id as id from public.fatura_itens';
const IDS_CHAMADOS = 'select id from public.chamados';
const IDS_ORCAMENTOS = 'select id from public.orcamentos';
const IDS_METAS = 'select id from public.metas';

test('10.1: faturas -- o `ver_faturamento` decide, e o escopo `setor` continua recortando', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme faturas', ver: 'ver_faturamento', escopo: 'setor',
  });
  //  O SETOR MORA NO ITEM (N5, 0060:105-107): a perna de setor de
  // `faturas_select` e um `exists` sobre `fatura_itens`.
  const noSetorDele = await semearFatura(db, a, {
    numero: 1, emitidaPor: a.dono, setor: a.setor,
  });
  await semearFatura(db, a, { numero: 2, emitidaPor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: as duas faturas existem e o dono as ve, sem verbo marcado.
  expect(await contarComo(db, a.dono, CONTA_FATURAS)).toBe(2);
  // Escopo `setor` + o verbo: SO a do setor dele -- e a identidade prova qual.
  expect(await idsComo(db, a.comVer, IDS_FATURAS)).toEqual([noSetorDele]);
  // Sem o verbo, nenhuma -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTA_FATURAS)).toBe(0);
  await db.close();
});

test('10.1: fatura_itens -- a perna do verbo entra sem quebrar `fatura_emitida_por_mim`', async () => {
  const db = await bancoComMigrationsReais();
  //  ESCOPO `proprios` DE PROPOSITO, e o item no OUTRO setor: assim a unica
  // perna capaz de alcancar o item e `public.fatura_emitida_por_mim`. Com
  // escopo `tudo` a primeira perna curto-circuitaria e apagar a funcao da
  // policy deixaria este teste VERDE.
  const a = await espacoComTresAtores(db, {
    nome: 'Acme itens', ver: 'ver_faturamento', escopo: 'proprios',
  });
  const dele = await semearFatura(db, a, {
    numero: 1, emitidaPor: a.comVer, setor: a.outroSetor,
  });
  await semearFatura(db, a, { numero: 2, emitidaPor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: as duas linhas existem, e as DUAS tabelas respondem -- se
  // o ciclo faturas <-> fatura_itens tivesse voltado, ISTO explodiria com 42P17
  // em runtime, sem que nenhum `create policy` tivesse reclamado.
  expect(await contarComo(db, a.dono, CONTA_FATURAS)).toBe(2);
  expect(await contarComo(db, a.dono, CONTA_ITENS)).toBe(2);
  // A fatura que ELE emitiu, e o item dela -- pela funcao, nao pelo setor.
  expect(await idsComo(db, a.comVer, IDS_FATURAS)).toEqual([dele]);
  expect(await idsComo(db, a.comVer, IDS_ITENS_POR_FATURA)).toEqual([dele]);
  // E sem o verbo, zero nas duas.
  expect(await contarComo(db, a.semVer, CONTA_FATURAS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_ITENS)).toBe(0);
  await db.close();
});

test('10.1: nulo estrutural -- item sem setor aparece na empresa SEM setores e some na que TEM', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) A EMPRESA QUE AINDA NAO CRIOU SETOR NENHUM -- o caso 3 de 0032:163-177.
  // E o UNICO cenario em que as pernas `espacos_sem_setor()` das duas policies
  // podem decidir a linha: com setores no espaco a funcao devolve vazio.
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme faturas sem setores', ver: 'ver_faturamento', escopo: 'setor',
    semSetores: true,
  });
  const faturaSem = await semearFatura(db, sem, {
    numero: 1, emitidaPor: sem.dono, setor: null,
  });

  // ANCORA POSITIVA: a fatura e o item existem e o dono os ve.
  expect(await contarComo(db, sem.dono, CONTA_FATURAS)).toBe(1);
  expect(await contarComo(db, sem.dono, CONTA_ITENS)).toBe(1);
  // O de escopo `setor` (e sem setor_id) alcanca as duas pelo NULO ESTRUTURAL.
  expect(await idsComo(db, sem.comVer, IDS_FATURAS)).toEqual([faturaSem]);
  expect(await idsComo(db, sem.comVer, IDS_ITENS_POR_FATURA)).toEqual([faturaSem]);
  // E o verbo continua sendo a porta: quem nao o tem fica fora do mesmo jeito.
  expect(await contarComo(db, sem.semVer, CONTA_FATURAS)).toBe(0);
  expect(await contarComo(db, sem.semVer, CONTA_ITENS)).toBe(0);

  //  (b) A MESMA linha de setor nulo numa empresa que JA TEM setores nao libera
  // nada: ali o nulo e de item sem centro (caso 2), e continua dependendo de
  // setor ou autoria. E a metade que impede a perna de virar um buraco.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme faturas com setores', ver: 'ver_faturamento', escopo: 'setor',
  });
  const noSetor = await semearFatura(db, com, {
    numero: 1, emitidaPor: com.dono, setor: com.setor,
  });
  await semearFatura(db, com, { numero: 2, emitidaPor: com.dono, setor: null });

  // ANCORA POSITIVA: as duas existem e o dono as ve.
  expect(await contarComo(db, com.dono, CONTA_FATURAS)).toBe(2);
  expect(await contarComo(db, com.dono, CONTA_ITENS)).toBe(2);
  // E o de escopo `setor` alcanca SO a do setor dele -- a de setor nulo, nao.
  expect(await idsComo(db, com.comVer, IDS_FATURAS)).toEqual([noSetor]);
  expect(await idsComo(db, com.comVer, IDS_ITENS_POR_FATURA)).toEqual([noSetor]);
  await db.close();
});

test('10.2: fatura_creditos continua delegando a fatura, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme credito', ver: 'ver_faturamento' });
  const fatura = await semearFatura(db, a, {
    numero: 1, emitidaPor: a.dono, setor: a.setor,
  });
  //  `efeito` e NOT NULL e tem check de dominio (0060): 'sem_titulo' e o caso
  // em que a nota de credito nao mexeu em nenhuma transacao.
  await db.query(
    `insert into public.fatura_creditos (espaco_id, fatura_id, numero, valor, motivo, efeito)
     values ($1, $2, 1, 100, 'Devolucao parcial', 'sem_titulo')`,
    [a.espaco, fatura],
  );

  const CONTA_CREDITOS = 'select count(*)::int as n from public.fatura_creditos';
  // ANCORA POSITIVA: o credito existe e sobe pela fatura.
  expect(await contarComo(db, a.dono, CONTA_CREDITOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_CREDITOS)).toBe(1);
  // E some junto com ela -- sem que a 0071 tenha tocado nesta policy.
  expect(await contarComo(db, a.semVer, CONTA_CREDITOS)).toBe(0);
  await db.close();
});

test('8.2: chamados -- o `ver_suporte` decide, e a perna `criado_por` continua', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme suporte', ver: 'ver_suporte', escopo: 'proprios',
  });
  //  OS DOIS NO OUTRO SETOR: assim a unica perna capaz de alcancar o primeiro e
  // `criado_por`, e nao a de setor.
  const dele = await semearChamado(db, a, {
    numero: 1, autor: a.comVer, setor: a.outroSetor,
  });
  await semearChamado(db, a, { numero: 2, autor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: os dois chamados existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_CHAMADOS)).toBe(2);
  // Escopo `proprios` + o verbo: so o que ELE abriu.
  expect(await idsComo(db, a.comVer, IDS_CHAMADOS)).toEqual([dele]);
  // Sem o verbo, nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CHAMADOS)).toBe(0);
  await db.close();
});

test('8.2: chamados -- a perna `responsavel_id` alcanca quem responde sem ter aberto', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme suporte responsavel', ver: 'ver_suporte', escopo: 'proprios',
  });
  //  AUTOR = DONO nos dois, e os dois no OUTRO setor: sobra so `responsavel_id`.
  const dele = await semearChamado(db, a, {
    numero: 1, autor: a.dono, setor: a.outroSetor, responsavel: a.comVer,
  });
  await semearChamado(db, a, {
    numero: 2, autor: a.dono, setor: a.outroSetor, responsavel: a.dono,
  });

  // ANCORA POSITIVA: os dois existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_CHAMADOS)).toBe(2);
  // So aquele por que ele responde.
  expect(await idsComo(db, a.comVer, IDS_CHAMADOS)).toEqual([dele]);
  // Sem o verbo, nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CHAMADOS)).toBe(0);
  await db.close();
});

test('8.2: chamados -- a perna de setor continua valendo debaixo do verbo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme suporte setor', ver: 'ver_suporte', escopo: 'setor',
  });
  //  AUTOR = DONO nos dois e `responsavel_id` nulo: sobra so a perna de setor.
  const noSetorDele = await semearChamado(db, a, {
    numero: 1, autor: a.dono, setor: a.setor,
  });
  await semearChamado(db, a, { numero: 2, autor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: os dois existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_CHAMADOS)).toBe(2);
  // So o do setor dele -- e a identidade prova qual.
  expect(await idsComo(db, a.comVer, IDS_CHAMADOS)).toEqual([noSetorDele]);
  // Sem o verbo, nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CHAMADOS)).toBe(0);
  await db.close();
});

test('8.2: chamado_interacoes continua delegando ao chamado', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme interacao', ver: 'ver_suporte' });
  const chamado = await semearChamado(db, a, {
    numero: 1, autor: a.dono, setor: a.setor,
  });
  await db.query(
    `insert into public.chamado_interacoes (espaco_id, chamado_id, autor_id, tipo, texto)
     values ($1, $2, $3, 'nota_interna', 'Chamei o tecnico')`,
    [a.espaco, chamado, a.dono],
  );

  const CONTA_INTERACOES = 'select count(*)::int as n from public.chamado_interacoes';
  // ANCORA POSITIVA: a interacao existe e sobe pelo chamado.
  expect(await contarComo(db, a.dono, CONTA_INTERACOES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_INTERACOES)).toBe(1);
  // E some junto com ele -- sem que a 0071 tenha tocado nesta policy.
  expect(await contarComo(db, a.semVer, CONTA_INTERACOES)).toBe(0);
  await db.close();
});

test('1.2/2.6: orcamentos e metas -- o `ver_orcamento` decide as duas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme orcamento', ver: 'ver_orcamento' });
  const categoria = await semearCategoria(db, a);
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, setor_id, mes_referencia, limite)
     values ($1, $2, $3, '2026-02', 5000)`,
    [a.espaco, categoria, a.setor],
  );
  await db.query(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, $2, 'Reserva', 10000)`,
    [a.espaco, a.setor],
  );

  // ANCORA POSITIVA: as duas linhas existem e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_ORCAMENTOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_METAS)).toBe(1);
  // Com o verbo (escopo `tudo`), tambem.
  expect(await contarComo(db, a.comVer, CONTA_ORCAMENTOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_METAS)).toBe(1);
  // Sem o verbo, zero nas duas.
  expect(await contarComo(db, a.semVer, CONTA_ORCAMENTOS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_METAS)).toBe(0);
  await db.close();
});

test('2.6: nulo estrutural -- orcamento sem setor aparece na empresa SEM setores e some na que TEM', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) A empresa que ainda nao criou setor nenhum (caso 3, 0032:163-177).
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme orcamento sem setores', ver: 'ver_orcamento', escopo: 'setor',
    semSetores: true,
  });
  const catSem = await semearCategoria(db, sem);
  const { rows: oSem } = await db.query<{ id: string }>(
    `insert into public.orcamentos (espaco_id, categoria_id, setor_id, mes_referencia, limite)
     values ($1, $2, null, '2026-02', 5000) returning id`,
    [sem.espaco, catSem],
  );

  // ANCORA POSITIVA: o orcamento existe e o dono o ve.
  expect(await contarComo(db, sem.dono, CONTA_ORCAMENTOS)).toBe(1);
  // O de escopo `setor` (e sem setor_id) alcanca pelo NULO ESTRUTURAL.
  expect(await idsComo(db, sem.comVer, IDS_ORCAMENTOS)).toEqual([oSem[0].id]);
  // E o verbo continua sendo a porta.
  expect(await contarComo(db, sem.semVer, CONTA_ORCAMENTOS)).toBe(0);

  //  (b) Numa empresa que JA TEM setores, a linha de setor nulo nao libera nada.
  //  DUAS CATEGORIAS, e nao uma: a unique de `orcamentos` e sobre
  // (espaco, categoria, mes, setor) e nao e ela que este teste prova.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme orcamento com setores', ver: 'ver_orcamento', escopo: 'setor',
  });
  const catA = await semearCategoria(db, com, 'Servicos');
  const catB = await semearCategoria(db, com, 'Insumos');
  const { rows: oSetor } = await db.query<{ id: string }>(
    `insert into public.orcamentos (espaco_id, categoria_id, setor_id, mes_referencia, limite)
     values ($1, $2, $3, '2026-02', 5000) returning id`,
    [com.espaco, catA, com.setor],
  );
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, setor_id, mes_referencia, limite)
     values ($1, $2, null, '2026-02', 7000)`,
    [com.espaco, catB],
  );

  // ANCORA POSITIVA: os dois existem e o dono os ve.
  expect(await contarComo(db, com.dono, CONTA_ORCAMENTOS)).toBe(2);
  // E o de escopo `setor` alcanca SO o do setor dele.
  expect(await idsComo(db, com.comVer, IDS_ORCAMENTOS)).toEqual([oSetor[0].id]);
  await db.close();
});

test('1.2: nulo estrutural -- meta sem setor aparece na empresa SEM setores e some na que TEM', async () => {
  const db = await bancoComMigrationsReais();

  //  (a) A empresa que ainda nao criou setor nenhum (caso 3, 0032:163-177).
  const sem = await espacoComTresAtores(db, {
    nome: 'Acme meta sem setores', ver: 'ver_orcamento', escopo: 'setor',
    semSetores: true,
  });
  const { rows: mSem } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, null, 'Reserva', 10000) returning id`,
    [sem.espaco],
  );

  // ANCORA POSITIVA: a meta existe e o dono a ve.
  expect(await contarComo(db, sem.dono, CONTA_METAS)).toBe(1);
  // O de escopo `setor` (e sem setor_id) alcanca pelo NULO ESTRUTURAL.
  expect(await idsComo(db, sem.comVer, IDS_METAS)).toEqual([mSem[0].id]);
  // E o verbo continua sendo a porta.
  expect(await contarComo(db, sem.semVer, CONTA_METAS)).toBe(0);

  //  (b) Numa empresa que JA TEM setores, a meta de setor nulo nao libera nada.
  const com = await espacoComTresAtores(db, {
    nome: 'Acme meta com setores', ver: 'ver_orcamento', escopo: 'setor',
  });
  const { rows: mSetor } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, $2, 'Do setor', 10000) returning id`,
    [com.espaco, com.setor],
  );
  await db.query(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, null, 'Sem centro', 20000)`,
    [com.espaco],
  );

  // ANCORA POSITIVA: as duas existem e o dono as ve.
  expect(await contarComo(db, com.dono, CONTA_METAS)).toBe(2);
  // E o de escopo `setor` alcanca SO a do setor dele.
  expect(await idsComo(db, com.comVer, IDS_METAS)).toEqual([mSetor[0].id]);
  await db.close();
});

test('1.2: aportes continuam delegando a meta, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme aporte', ver: 'ver_orcamento' });
  const { rows: m } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, $2, 'Reserva', 10000) returning id`,
    [a.espaco, a.setor],
  );
  await db.query(
    `insert into public.aportes (espaco_id, meta_id, valor, data)
     values ($1, $2, 500, date '2026-02-10')`,
    [a.espaco, m[0].id],
  );

  const CONTA_APORTES = 'select count(*)::int as n from public.aportes';
  // ANCORA POSITIVA: o aporte existe e sobe pela meta.
  expect(await contarComo(db, a.dono, CONTA_APORTES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_APORTES)).toBe(1);
  // E some junto com ela -- sem que a 0071 tenha tocado nesta policy.
  expect(await contarComo(db, a.semVer, CONTA_APORTES)).toBe(0);
  await db.close();
});

test('3.5: `ver_faturamento` nao abre Suporte, e `ver_suporte` nao abre Faturamento', async () => {
  const db = await bancoComMigrationsReais();

  const fat = await espacoComTresAtores(db, {
    nome: 'Acme cruzado faturamento', ver: 'ver_faturamento',
  });
  await semearFatura(db, fat, { numero: 1, emitidaPor: fat.dono, setor: fat.setor });
  await semearChamado(db, fat, { numero: 1, autor: fat.dono, setor: fat.setor });

  // ANCORA POSITIVA: o verbo que ele TEM funciona.
  expect(await contarComo(db, fat.comVer, CONTA_FATURAS)).toBe(1);
  // E o que ele nao tem nao vaza.
  expect(await contarComo(db, fat.comVer, CONTA_CHAMADOS)).toBe(0);

  const sup = await espacoComTresAtores(db, {
    nome: 'Acme cruzado suporte', ver: 'ver_suporte',
  });
  await semearFatura(db, sup, { numero: 1, emitidaPor: sup.dono, setor: sup.setor });
  await semearChamado(db, sup, { numero: 1, autor: sup.dono, setor: sup.setor });

  // ANCORA POSITIVA: o verbo que ele TEM funciona -- e o outro lado tambem.
  expect(await contarComo(db, sup.comVer, CONTA_CHAMADOS)).toBe(1);
  expect(await contarComo(db, sup.comVer, CONTA_FATURAS)).toBe(0);
  await db.close();
});

// ─── A ONDA DE CONSERTO (24/09) -- a apuracao que ficou plana ────────────────

/**
 * Uma linha de `parametros_fiscais` de Lucro Presumido, o minimo que os checks
 * da 0062 aceitam (`parametros_fiscais_presumido_completo` exige as aliquotas de
 * PIS e COFINS). Ela existe porque `fatura_tributos.parametro_id` e NOT NULL com
 * FK composta para esta tabela (0062:648) -- sem ela o insert do tributo morre
 * com 23503 antes de qualquer policy rodar.
 *
 * 🔴 ESCRITA COMO SUPERUSUARIO, e nao por RPC: a tabela e SELADA para
 * `authenticated`. Semear NAO e o que se prova aqui.
 */
async function semearParametroFiscal(
  db: Awaited<ReturnType<typeof bancoComMigrationsReais>>,
  espaco: string,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime, iss_municipio_ibge, iss_municipio_nome,
        iss_item_lc116, iss_aliquota, pis_aliquota, cofins_aliquota)
     values ($1, date_trunc('month', current_date)::date, 'lucro_presumido',
             '3550308', 'Sao Paulo', '1.06', 0.03, 0.0065, 0.03)
     returning id`,
    [espaco],
  );
  return rows[0].id;
}

test('11.2: fatura_tributos -- escopo `tudo` SEM `ver_faturamento` nao le mais a apuracao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme tributo', ver: 'ver_faturamento' });
  const fatura = await semearFatura(db, a, { numero: 1, emitidaPor: a.dono, setor: a.setor });
  //  `fatura_tributos` (0062) -- NOT NULL medidas: espaco_id, fatura_id, tributo,
  // base, aliquota e valor. Semeada como SUPERUSUARIO: o que se prova e a
  // LEITURA, e a tabela e escrita por RPC de emissao.
  const parametro = await semearParametroFiscal(db, a.espaco);
  await db.query(
    `insert into public.fatura_tributos
       (espaco_id, fatura_id, tributo, natureza, base, aliquota, valor, recolhimento,
        fato_gerador, fato_gerador_regra, parametro_id, regime,
        parametro_vigencia_inicio, explicacao)
     values ($1, $2, 'iss', 'incidente', 500, 0.05, 25, 'devido', current_date,
             'emissao', $3, 'lucro_presumido',
             (select vigencia_inicio from public.parametros_fiscais where id = $3),
             'ISS sobre o servico prestado')`,
    [a.espaco, fatura, parametro],
  );

  const CONTA_TRIBUTOS = 'select count(*)::int as n from public.fatura_tributos';
  // ANCORA POSITIVA: a apuracao existe e o dono a le, com base, aliquota e valor.
  const doDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ valor: string }>(
      `select valor::text as valor from public.fatura_tributos`,
    );
    return rows.map((r) => Number(r.valor));
  });
  expect(doDono).toEqual([25]);
  // Quem tem `ver_faturamento` com escopo `tudo` continua lendo.
  expect(await contarComo(db, a.comVer, CONTA_TRIBUTOS)).toBe(1);
  //  E quem NAO tem o verbo nao le -- ERA ESTE O BURACO: a policy espelhava as
  // quatro pernas de escopo de `faturas` sem a perna do verbo, e a PRIMEIRA
  // delas (`espacos_escopo_tudo()`) liberava sozinha.
  expect(await contarComo(db, a.semVer, CONTA_TRIBUTOS)).toBe(0);
  await db.close();
});

test('11.2: fatura_tributos -- com o verbo, as pernas de escopo continuam recortando', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme tributo setor', ver: 'ver_faturamento', escopo: 'setor',
  });
  const doSetorDele = await semearFatura(db, a, {
    numero: 1, emitidaPor: a.dono, setor: a.setor,
  });
  const doOutro = await semearFatura(db, a, {
    numero: 2, emitidaPor: a.dono, setor: a.outroSetor,
  });
  const parametro = await semearParametroFiscal(db, a.espaco);
  for (const fatura of [doSetorDele, doOutro]) {
    await db.query(
      `insert into public.fatura_tributos
         (espaco_id, fatura_id, tributo, natureza, base, aliquota, valor, recolhimento,
          fato_gerador, fato_gerador_regra, parametro_id, regime,
          parametro_vigencia_inicio, explicacao)
       values ($1, $2, 'iss', 'incidente', 500, 0.05, 25, 'devido', current_date,
               'emissao', $3, 'lucro_presumido',
               (select vigencia_inicio from public.parametros_fiscais where id = $3),
               'ISS sobre o servico prestado')`,
      [a.espaco, fatura, parametro],
    );
  }

  const CONTA_TRIBUTOS = 'select count(*)::int as n from public.fatura_tributos';
  const IDS_POR_FATURA = 'select fatura_id as id from public.fatura_tributos';
  // ANCORA POSITIVA: as DUAS apuracoes existem e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_TRIBUTOS)).toBe(2);
  //  E a perna de setor (pelos ITENS da fatura) sobreviveu a onda: o de escopo
  // `setor` alcanca so a apuracao da fatura com item no setor dele. Sem este
  // caso, acrescentar o verbo e apagar uma perna de escopo ficaria verde.
  expect(await idsComo(db, a.comVer, IDS_POR_FATURA)).toEqual([doSetorDele]);
  await db.close();
});
