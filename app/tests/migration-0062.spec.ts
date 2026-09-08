import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * `parametros_fiscais`, `simples_faixas` e `fatura_tributos` (migration 0062,
 * fase Fiscal — setor 11 do mapa, microprocessos `11.1` a `11.3`), mais as TRES
 * colunas de politica em `clientes`, a RLS das tres tabelas novas e as QUATRO
 * policies de escrita republicadas (duas da 0052 em `clientes`, duas da 0055 em
 * `cliente_documentos`).
 *
 * TODAS AS DATAS DESTE ARQUIVO SAO RELATIVAS AO RELOGIO DO BANCO. A UNICA data
 * literal da fase e o `vigencia_inicio` do seed de `simples_faixas`
 * (DATE '2018-01-01', a entrada em vigor da LC 155/2016), e ela mora na
 * migration, nunca aqui.
 *
 * TRINTA E OITO casos ao todo (com o 26 partido). ESTE PASSE (T3 do plano)
 * escreve os SETE que dependem so da ESTRUTURA — 1, 18, 19, 24, 26-c, 30 e 36 —
 * e as FABRICAS que os casos das T4 a T6 (as funcoes e as RPCs) vao usar.
 *
 * ATENCAO — O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do
 * dono em 03/09, mantido nesta fase):
 *
 *  · `supabase/migrations/rollback/0062_down.sql` — nenhum arquivo de rollback
 *    tem teste neste repo;
 *  · o `ALTER DEFAULT PRIVILEGES` — esta fase NAO o toca (4.12), e
 *    `pg_default_acl` nao sobrevive ao PGlite de qualquer forma;
 *  · a CONTA de nenhum tributo — ela nasce na T4, com as funcoes.
 *
 * Nao suponha cobertura que nao existe.
 */

// ── o cenario base das fases anteriores ─────────────────────────────────────

export type Cenario = {
  /** Papel `dono`: escopo `tudo` por natureza. */
  dono: string;
  /** Escopo `setor` (setor A), COM `gerir_clientes` e `faturar`. */
  operador: string;
  /** Escopo `setor` (setor A), SEM nenhum dos dois verbos da fase. */
  operadorSemVerbo: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  cliente2: string;
  conta: string;
};

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

/**
 * CPF e CNPJ com DIGITO VERIFICADOR VALIDO — o gatilho `cliente_documento_valido`
 * da 0055 normaliza e CONFERE o DV, recusando com 22023. Um documento inventado
 * faz a fabrica estourar e o erro aparece longe, no caso que a usa.
 *
 * `CNPJ_ALFANUMERICO` e o exemplo da IN RFB 2.229/2024 (`12.ABC.345/01DE-35`):
 * doze posicoes ALFANUMERICAS maiusculas + dois digitos. Ele existe aqui porque
 * e a fixture do caso 35 — e porque uma regua de PF x PJ escrita como "conte os
 * digitos" o classificaria como pessoa FISICA, em silencio.
 */
export const CPF_VALIDO = '12345678909';
export const CNPJ_VALIDO = '11222333000181';
export const CNPJ_ALFANUMERICO = '12ABC34501DE35';

export async function novoEspacoComDono(
  db: PGlite,
  nome: string,
): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@fis062.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [rows[0].id, dono],
  );
  return { espaco: rows[0].id, dono };
}

/**
 * O cenario base: DOIS setores, DOIS clientes, um operador COM `gerir_clientes`
 * e um SEM — os dois de escopo `setor`, que e o recorte para o qual o verbo foi
 * criado e o unico em que a assimetria "escreve sem ler" (4.5) aparece.
 */
export async function montarCenario(db: PGlite): Promise<Cenario> {
  const sufixo = `${Date.now()}-${Math.random()}`;
  const operador = await criarUsuario(db, { email: `op-${sufixo}@fis062.local` });
  const operadorSemVerbo = await criarUsuario(db, { email: `sem-${sufixo}@fis062.local` });

  const { espaco, dono } = await novoEspacoComDono(db, 'Acme 062');

  const setor = async (nome: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`,
      [espaco, nome],
    );
    return rows[0].id;
  };
  const setorA = await setor('Servicos');
  const setorB = await setor('Consultoria');

  const cargo = async (nome: string, escopo: string, permissoes: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
      [espaco, nome, escopo, `{${permissoes}}`],
    );
    return rows[0].id;
  };
  const cargoComVerbo = await cargo(
    'Operador comercial',
    'setor',
    `${VERBOS_BASE},faturar,gerir_clientes`,
  );
  const cargoSemVerbo = await cargo('Operador base', 'setor', `${VERBOS_BASE},faturar`);

  const vincular = (uid: string, cargoId: string, setorId: string) =>
    db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
       values ($1, $2, 'membro', $3, $4)`,
      [espaco, uid, cargoId, setorId],
    );
  await vincular(operador, cargoComVerbo, setorA);
  await vincular(operadorSemVerbo, cargoSemVerbo, setorA);

  const cliente = await novoCliente(db, espaco, 'Padaria Central');
  const cliente2 = await novoCliente(db, espaco, 'Mercearia do Bairro');

  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );

  return {
    dono,
    operador,
    operadorSemVerbo,
    espaco,
    setorA,
    setorB,
    cliente,
    cliente2,
    conta: cta[0].id,
  };
}

export async function novoCliente(db: PGlite, espaco: string, nome: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, $2) returning id`,
    [espaco, nome],
  );
  return rows[0].id;
}

// ── as fabricas de documento (a regua de PF x PJ) ───────────────────────────

/**
 * Cliente COM linha em `cliente_documentos`, ou SEM nenhuma — e a fabrica que o
 * resto da suite mais usa, porque `cliente_documentos.tipo` e a UNICA regua de
 * pessoa fisica x juridica (4.5). Grava pelo papel privilegiado; o gatilho da
 * 0055 normaliza e valida o DV.
 */
export async function clienteComDocumento(
  db: PGlite,
  espaco: string,
  nome: string,
  doc: { tipo: 'cpf' | 'cnpj'; documento?: string } | null,
): Promise<string> {
  const cliente = await novoCliente(db, espaco, nome);
  if (doc === null) return cliente;
  const documento =
    doc.documento ?? (doc.tipo === 'cpf' ? CPF_VALIDO : CNPJ_VALIDO);
  await db.query(
    `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
     values ($1, $2, $3, $4)`,
    [espaco, cliente, documento, doc.tipo],
  );
  return cliente;
}

// ── a fabrica de parametros fiscais ─────────────────────────────────────────

export type OpcoesParametro = {
  /** Expressao SQL do `vigencia_inicio`. Padrao: o dia 1 do mes corrente. */
  vigenciaExpr?: string;
  regime?: 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  issAliquota?: number | null;
  issMunicipioIbge?: string | null;
  issMunicipioNome?: string | null;
  issItemLc116?: string | null;
  issRegraRetencao?: 'nunca' | 'sempre' | 'pelo_cliente';
  pisAliquota?: number | null;
  cofinsAliquota?: number | null;
  cbsAliquota?: number | null;
  ibsAliquota?: number | null;
  cbsIbsEfeito?: 'informativo' | 'devido';
  irrfAliquota?: number | null;
  csrfAliquota?: number | null;
  retencaoValorMinimo?: number;
  irrfRegraMinimo?: 'dispensa' | 'acumula';
  simplesAnexo?: string | null;
  simplesRbt12?: number | null;
  simplesFolha12?: number | null;
  criadoPor?: string | null;
};

/**
 * Uma linha de `parametros_fiscais` por INSERT DIRETO, no papel privilegiado —
 * a tabela e SELADA (`insert/update/delete` revogados de `authenticated`) e a
 * RPC `definir_parametros_fiscais` so nasce na T4.
 */
export async function semearParametros(
  db: PGlite,
  espaco: string,
  o: OpcoesParametro = {},
): Promise<string> {
  const regime = o.regime ?? 'lucro_presumido';
  const simples = regime === 'simples_nacional';
  const { rows } = await db.query<{ id: string }>(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime,
        iss_municipio_ibge, iss_municipio_nome, iss_item_lc116, iss_aliquota,
        iss_regra_retencao, pis_aliquota, cofins_aliquota,
        cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
        irrf_aliquota, csrf_aliquota, retencao_valor_minimo, irrf_regra_minimo,
        simples_anexo, simples_rbt12, simples_folha12, criado_por)
     values ($1, (${o.vigenciaExpr ?? `date_trunc('month', current_date)`})::date,
             $2::public.regime_tributario,
             $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
             $17, $18, $19, $20)
     returning id`,
    [
      espaco,
      regime,
      o.issMunicipioIbge ?? (simples ? null : '3550308'),
      o.issMunicipioNome ?? (simples ? null : 'Sao Paulo'),
      o.issItemLc116 ?? (simples ? null : '1.06'),
      o.issAliquota ?? (simples ? null : 0.03),
      o.issRegraRetencao ?? 'nunca',
      o.pisAliquota ?? (simples ? null : 0.0065),
      o.cofinsAliquota ?? (simples ? null : 0.03),
      o.cbsAliquota ?? 0.009,
      o.ibsAliquota ?? 0.001,
      o.cbsIbsEfeito ?? 'informativo',
      o.irrfAliquota ?? (simples ? null : 0.015),
      o.csrfAliquota ?? (simples ? null : 0.0465),
      o.retencaoValorMinimo ?? 10,
      o.irrfRegraMinimo ?? 'acumula',
      o.simplesAnexo ?? (simples ? 'III' : null),
      o.simplesRbt12 ?? (simples ? 600000 : null),
      o.simplesFolha12 ?? (simples ? 180000 : null),
      o.criadoPor ?? null,
    ],
  );
  return rows[0].id;
}

// ── a fabrica de fatura (as tabelas de faturamento sao SELADAS) ─────────────

export type ItemSemeado = { setor?: string | null; valor?: number };

/**
 * Uma fatura emitida e os itens dela, por INSERT DIRETO no papel privilegiado.
 * `emitir_fatura` so passa a apurar tributo na T5.
 */
export async function semearFatura(
  db: PGlite,
  c: Cenario,
  o: {
    numero: number;
    emitidaPor?: string;
    cliente?: string;
    itens: ItemSemeado[];
    /** Expressao SQL do vencimento dos itens. Padrao: `current_date + 10`. */
    vencimentoExpr?: string;
  },
): Promise<string> {
  const total = o.itens.reduce((s, i) => s + (i.valor ?? 1000), 0);
  const venc = o.vencimentoExpr ?? `current_date + 10`;
  const { rows } = await db.query<{ id: string }>(
    `insert into public.faturas
       (espaco_id, cliente_id, numero, primeiro_vencimento, total, emitida_por)
     values ($1, $2, $3, (${venc})::date, $4, $5)
     returning id`,
    [c.espaco, o.cliente ?? c.cliente, o.numero, total, o.emitidaPor ?? c.dono],
  );
  const fatura = rows[0].id;
  let n = 0;
  for (const item of o.itens) {
    n += 1;
    await db.query(
      `insert into public.fatura_itens
         (espaco_id, fatura_id, setor_id, vencimento, descricao, valor, valor_integral)
       values ($1, $2, $3, (${venc})::date, $4, $5, $5)`,
      [c.espaco, fatura, item.setor ?? null, `Linha ${n}`, item.valor ?? 1000],
    );
  }
  return fatura;
}

/**
 * A MESMA fatura com itens de DOIS setores no MESMO vencimento — a fabrica dos
 * casos 26 e 31, e a razao de `fatura_tributos.setor_id` existir: sem ela, as
 * duas retencoes daquele vencimento colidiriam no indice unico do retido.
 */
export async function faturaDoisSetoresMesmoVencimento(
  db: PGlite,
  c: Cenario,
  o: { numero: number; valor?: number } = { numero: 1 },
): Promise<string> {
  return semearFatura(db, c, {
    numero: o.numero,
    itens: [
      { setor: c.setorA, valor: o.valor ?? 150 },
      { setor: c.setorB, valor: o.valor ?? 150 },
    ],
  });
}

/** Uma linha de `fatura_tributos` por INSERT DIRETO — a tabela e SELADA. */
export async function semearTributo(
  db: PGlite,
  c: Cenario,
  o: {
    fatura: string;
    parametro: string;
    tributo: string;
    natureza: 'incidente' | 'retido';
    geracao?: number;
    vencimentoExpr?: string | null;
    setor?: string | null;
    base?: number;
    aliquota?: number;
    valor?: number;
    recolhimento?: string;
    regime?: string;
  },
): Promise<string> {
  const retido = o.natureza === 'retido';
  const venc = retido ? (o.vencimentoExpr ?? `current_date + 10`) : null;
  const { rows } = await db.query<{ id: string }>(
    `insert into public.fatura_tributos
       (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
        base, aliquota, valor, recolhimento, fato_gerador, fato_gerador_regra,
        parametro_id, regime, parametro_vigencia_inicio, explicacao)
     values ($1, $2, $3, $4::public.tributo_fiscal, $5,
             ${venc === null ? 'null' : `(${venc})::date`}, $6,
             $7, $8, $9, $10, current_date, $11, $12,
             $13::public.regime_tributario,
             (select vigencia_inicio from public.parametros_fiscais where id = $12),
             $14)
     returning id`,
    [
      c.espaco,
      o.fatura,
      o.geracao ?? 1,
      o.tributo,
      o.natureza,
      o.setor ?? null,
      o.base ?? 10000,
      o.aliquota ?? 0.015,
      o.valor ?? 150,
      o.recolhimento ?? 'devido',
      retido ? 'credito_ou_pagamento' : 'emissao',
      o.parametro,
      o.regime ?? 'lucro_presumido',
      `${o.tributo.toUpperCase()} de teste`,
    ],
  );
  return rows[0].id;
}

// ── utilitarios ─────────────────────────────────────────────────────────────

/** O texto literal da 0062, para o caso 24 (reaplicacao). */
export function sqlDa0062(): string {
  return readFileSync(join(pastaDasMigrations(), '0062_fiscal.sql'), 'utf8');
}

// ── caso 1 ──────────────────────────────────────────────────────────────────

test('caso 1: os DOIS enums novos nascem e sao USADOS na mesma transacao, sem 55P04', async () => {
  //  O `bancoComMigrationsReais()` aplica 0060 -> 0061 -> 0062 EM ORDEM e
  // repropaga qualquer falha com o nome do arquivo. Chegar aqui vivo ja e
  // metade da prova; a outra metade sao as ancoras positivas abaixo.
  //  SE ESTE CASO FALHAR COM 55P04, os dois enums descem para a 0061 (4.0) --
  // e isso e DIVERGENCIA REGISTRADA no relatorio, nunca improviso.
  const db = await bancoComMigrationsReais();

  const { rows: enums } = await db.query<{ tipo: string; n: number }>(
    `select t.typname as tipo, count(*)::int as n
       from pg_type t join pg_enum e on e.enumtypid = t.oid
      where t.typname in ('regime_tributario', 'tributo_fiscal')
      group by t.typname order by t.typname`,
  );
  expect(enums).toEqual([
    { tipo: 'regime_tributario', n: 3 },
    { tipo: 'tributo_fiscal', n: 10 },
  ]);

  //  O USO na MESMA transacao, que e o que o 55P04 proibiria: a constraint
  // `parametros_fiscais_simples_completo` CASTA o literal 'simples_nacional'
  // para o enum criado dez linhas acima, e o `create table` nao teria compilado
  // se o Postgres tivesse recusado.
  const { rows: con } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_constraint
      where conname in ('parametros_fiscais_simples_completo',
                        'parametros_fiscais_retencao_so_fora_do_simples')`,
  );
  expect(con[0].n).toBe(2);

  //  E as colunas de enum existem MESMO, com o tipo certo -- um `text` teria
  // passado nas duas asserções acima.
  const { rows: cols } = await db.query<{ udt_name: string }>(
    `select udt_name from information_schema.columns
      where table_schema = 'public' and table_name = 'parametros_fiscais'
        and column_name = 'regime'`,
  );
  expect(cols[0].udt_name).toBe('regime_tributario');

  const { rows: trib } = await db.query<{ udt_name: string }>(
    `select udt_name from information_schema.columns
      where table_schema = 'public' and table_name = 'fatura_tributos'
        and column_name = 'tributo'`,
  );
  expect(trib[0].udt_name).toBe('tributo_fiscal');
});

// ── caso 18 ─────────────────────────────────────────────────────────────────

test('caso 18: as tres tabelas da fase sao SELADAS -- insert direto levanta 42501, e o select do mesmo usuario funciona', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco);
  const fatura = await semearFatura(db, c, { numero: 1, itens: [{ setor: c.setorA }] });
  await semearTributo(db, c, { fatura, parametro, tributo: 'pis', natureza: 'incidente' });

  //  ANCORA POSITIVA, e ela vem PRIMEIRO: o `grant select` existe e o dono
  // (escopo `tudo`) LE as tres. Sem ela, "42501 no insert" nao distingue tabela
  // selada de tabela inexistente.
  await comoUsuario(db, c.dono, async () => {
    const { rows: p } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.parametros_fiscais where espaco_id = $1`,
      [c.espaco],
    );
    expect(p[0].n).toBe(1);
    const { rows: t } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
      [fatura],
    );
    expect(t[0].n).toBe(1);
    const { rows: f } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.simples_faixas`,
    );
    expect(f[0].n).toBeGreaterThanOrEqual(18);
  });

  //  A PERNA NEGATIVA. E o GRANT que decide: `insert/update/delete` foram
  // REVOGADOS de `authenticated`, entao o Postgres recusa ANTES de olhar
  // policy -- aqui e 42501 e NAO "zero linhas afetadas".
  const eP = await erroDe(() =>
    comoUsuario(db, c.dono, () =>
      db.query(
        `insert into public.parametros_fiscais (espaco_id, vigencia_inicio, regime,
           pis_aliquota, cofins_aliquota)
         values ($1, current_date, 'lucro_presumido', 0.0065, 0.03)`,
        [c.espaco],
      ),
    ),
  );
  expect(eP.code).toBe('42501');

  const eT = await erroDe(() =>
    comoUsuario(db, c.dono, () =>
      db.query(
        `insert into public.fatura_tributos
           (espaco_id, fatura_id, tributo, natureza, base, aliquota, valor,
            recolhimento, fato_gerador, fato_gerador_regra, parametro_id, regime,
            parametro_vigencia_inicio, explicacao)
         values ($1, $2, 'pis', 'incidente', 1, 0.01, 1, 'devido', current_date,
                 'emissao', $3, 'lucro_presumido', current_date, 'x')`,
        [c.espaco, fatura, parametro],
      ),
    ),
  );
  expect(eT.code).toBe('42501');

  const eS = await erroDe(() =>
    comoUsuario(db, c.dono, () =>
      db.query(
        `insert into public.simples_faixas
           (anexo, vigencia_inicio, faixa, receita_ate, aliquota_nominal, parcela_deduzir)
         values ('III', current_date, 1, 180000, 0.06, 0)`,
      ),
    ),
  );
  expect(eS.code).toBe('42501');

  //  `update` e `delete` tambem sao 42501 nas tres, e NAO zero linhas: a regra
  // generica do CLAUDE.md vale onde `authenticated` TEM o privilegio.
  const colunaInocua: Record<string, string> = {
    parametros_fiscais: 'observacao',
    fatura_tributos: 'explicacao',
    simples_faixas: 'anexo',
  };
  for (const tabela of ['parametros_fiscais', 'fatura_tributos', 'simples_faixas']) {
    const col = colunaInocua[tabela];
    const eU = await erroDe(() =>
      comoUsuario(db, c.dono, () =>
        db.query(`update public.${tabela} set ${col} = ${col}`),
      ),
    );
    expect(eU.code).toBe('42501');
    const eD = await erroDe(() =>
      comoUsuario(db, c.dono, () => db.query(`delete from public.${tabela}`)),
    );
    expect(eD.code).toBe('42501');
  }

  // A RELEITURA: nada saiu do lugar.
  const { rows: sobrou } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
    [fatura],
  );
  expect(sobrou[0].n).toBe(1);
});

// ── caso 19 ─────────────────────────────────────────────────────────────────

test('caso 19: on delete RESTRICT -- a linha de parametro nao some enquanto houver fatura apurada por ela', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const fatura = await semearFatura(db, c, { numero: 1, itens: [{ setor: c.setorA }] });

  const usado = await semearParametros(db, c.espaco);
  await semearTributo(db, c, { fatura, parametro: usado, tributo: 'pis', natureza: 'incidente' });

  //  ANCORA POSITIVA: uma linha de parametro SEM fatura apurada por ela SAI
  // normalmente. Sem esta metade, o caso nao distingue "restrict funcionou" de
  // "nada apaga nesta tabela".
  const solto = await semearParametros(db, c.espaco, {
    vigenciaExpr: `date_trunc('month', current_date) + interval '1 month'`,
  });
  const saiu = await db.query(`delete from public.parametros_fiscais where id = $1`, [solto]);
  expect(saiu.affectedRows).toBe(1);

  //  A PERNA NEGATIVA. 23503 em producao (17.6) e 23001 no PGlite (18.3) -- os
  // DOIS sao aceitos, e isto esta no CLAUDE.md porque ja mordeu.
  const erro = await erroDe(() =>
    db.query(`delete from public.parametros_fiscais where id = $1`, [usado]),
  );
  expect(['23503', '23001']).toContain(erro.code);

  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.parametros_fiscais where id = $1`,
    [usado],
  );
  expect(rows[0].n).toBe(1);
});

// ── caso 24 ─────────────────────────────────────────────────────────────────

test('caso 24: a 0062 reaplica sem 42710, sem faixa duplicada, e a concessao retroativa nao duplica verbo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const faixasAntes = await db.query<{ n: number }>(
    `select count(*)::int as n from public.simples_faixas`,
  );
  expect(faixasAntes.rows[0].n).toBeGreaterThanOrEqual(18);

  //  UM CARGO ADMIN QUE JA EXISTE E NAO TEM OS DOIS VERBOS -- e exatamente o
  // estado da producao no instante anterior a esta migration. No PGlite a 0062
  // roda num banco SEM cargo nenhum, entao a concessao retroativa (Bloco L2)
  // afeta ZERO linhas na primeira passada: sem este cargo, o bloco ficaria sem
  // prova nenhuma e o `editar_alheio` se repetiria em silencio.
  const { rows: adm } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Admin legado', 'tudo',
             '{lancar,anexar_nota,editar_proprio,faturar}'::public.permissao_cargo[], 1, true)
     returning id`,
    [c.espaco],
  );
  const admin = adm[0].id;
  const verbosDe = async (id: string) => {
    const { rows } = await db.query<{ v: string[]; n: number }>(
      `select permissoes::text[] as v, array_length(permissoes, 1) as n
         from public.cargos where id = $1`,
      [id],
    );
    return rows[0];
  };
  const antes = await verbosDe(admin);
  expect(antes.v).not.toContain('parametrizar_fiscal');
  expect(antes.v).not.toContain('gerir_clientes');

  // SEGUNDA PASSADA da 0062, o arquivo inteiro.
  await db.exec(sqlDa0062());

  //  ANCORA POSITIVA -- o Bloco L2 PEGOU: o Admin que ja existia ganhou os
  // DOIS verbos, e cada um UMA vez.
  const depois = await verbosDe(admin);
  expect(depois.v).toContain('parametrizar_fiscal');
  expect(depois.v).toContain('gerir_clientes');
  expect(depois.n).toBe(antes.n + 2);

  // TERCEIRA PASSADA: nada mais entra, e o array nao cresce.
  await db.exec(sqlDa0062());
  const final = await verbosDe(admin);
  expect(final.n).toBe(depois.n);
  expect(final.v.filter((p) => p === 'parametrizar_fiscal')).toHaveLength(1);
  expect(final.v.filter((p) => p === 'gerir_clientes')).toHaveLength(1);

  // E o seed de `simples_faixas` nao duplicou faixa nenhuma.
  const faixasDepois = await db.query<{ n: number }>(
    `select count(*)::int as n from public.simples_faixas`,
  );
  expect(faixasDepois.rows[0].n).toBe(faixasAntes.rows[0].n);
  const { rows: dup } = await db.query<{ n: number }>(
    `select count(*)::int as n from (
       select anexo, vigencia_inicio, faixa from public.simples_faixas
        group by 1, 2, 3 having count(*) > 1) x`,
  );
  expect(dup[0].n).toBe(0);

  //  E as tres tabelas continuam de pe com UMA policy cada -- o `drop policy if
  // exists` + `create policy` das duas passadas nao multiplicou nada.
  const { rows: pol } = await db.query<{ tablename: string; n: number }>(
    `select tablename, count(*)::int as n from pg_policies
      where schemaname = 'public'
        and tablename in ('parametros_fiscais', 'fatura_tributos', 'simples_faixas')
      group by tablename order by tablename`,
  );
  expect(pol).toEqual([
    { tablename: 'fatura_tributos', n: 1 },
    { tablename: 'parametros_fiscais', n: 1 },
    { tablename: 'simples_faixas', n: 1 },
  ]);
});

// ── caso 26-c ───────────────────────────────────────────────────────────────

test('caso 26-c: o nulls not distinct do indice do retido -- duas retencoes SEM setor do mesmo vencimento colidem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco);
  const fatura = await semearFatura(db, c, {
    numero: 1,
    itens: [{ setor: c.setorA, valor: 150 }, { setor: c.setorB, valor: 150 }],
  });

  //  ANCORA POSITIVA, e ela vem PRIMEIRO: com `setor_id` DIFERENTES as duas
  // linhas passam. E o que o indice compra -- sem esta metade, a asserção nao
  // distingue "colidiu" de "a tabela recusou tudo".
  const a = await semearTributo(db, c, {
    fatura, parametro, tributo: 'irrf', natureza: 'retido', setor: c.setorA, valor: 2.25,
  });
  const b = await semearTributo(db, c, {
    fatura, parametro, tributo: 'irrf', natureza: 'retido', setor: c.setorB, valor: 2.25,
  });
  expect(a).not.toBe(b);

  // A PERNA NEGATIVA: `setor_id` NULO nas duas, mesmo (fatura, geracao,
  // tributo, vencimento). Em indice unico COMUM o nulo nunca colide, e a fatura
  // nasceria com retencao EM DOBRO sem erro nenhum.
  const semSetor = await semearTributo(db, c, {
    fatura, parametro, tributo: 'csrf', natureza: 'retido', setor: null, valor: 13.95,
  });
  expect(semSetor).toBeTruthy();
  const colisao = await erroDe(() =>
    semearTributo(db, c, {
      fatura, parametro, tributo: 'csrf', natureza: 'retido', setor: null, valor: 13.95,
    }),
  );
  expect(colisao.code).toBe('23505');

  //  E o INCIDENTE tem chave PROPRIA (sem vencimento e sem setor): duas linhas
  // do mesmo tributo na mesma geracao tambem colidem, pelo OUTRO indice.
  await semearTributo(db, c, { fatura, parametro, tributo: 'pis', natureza: 'incidente' });
  const colisaoInc = await erroDe(() =>
    semearTributo(db, c, { fatura, parametro, tributo: 'pis', natureza: 'incidente' }),
  );
  expect(colisaoInc.code).toBe('23505');

  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
    [fatura],
  );
  expect(rows[0].n).toBe(4);

  //  E `fk_tributo_setor` ANULA SO `setor_id` -- a cobertura do achado
  // Critical da revisao. Numa FK COMPOSTA, `on delete set null` SEM a lista de
  // colunas anula TODAS as referenciadoras, inclusive `espaco_id`, que e
  // `not null`: apagar um setor morreria com 23502 num caminho que a migration
  // documenta como funcionando, e so em producao. Aqui a linha do setor B vira
  // "sem setor" -- estado LEGITIMO, o mesmo do item avulso -- e a apuracao FICA.
  const apagouSetor = await db.query(`delete from public.setores where id = $1`, [c.setorB]);
  expect(apagouSetor.affectedRows).toBe(1);
  const { rows: orfa } = await db.query<{ espaco_id: string; setor_id: string | null }>(
    `select espaco_id, setor_id from public.fatura_tributos where id = $1`,
    [b],
  );
  expect(orfa[0].setor_id).toBeNull();
  expect(orfa[0].espaco_id).toBe(c.espaco);
  // ANCORA POSITIVA: a linha do setor A continua com o setor dela.
  const { rows: viva } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.fatura_tributos where id = $1`,
    [a],
  );
  expect(viva[0].setor_id).toBe(c.setorA);
});

// ── caso 30 ─────────────────────────────────────────────────────────────────

test('caso 30: gerir_clientes abre a ESCRITA de clientes -- e nao abre o delete', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const alvo = await novoCliente(db, c.espaco, 'Cliente de politica fiscal');

  const leituraDe = (uid: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ retencao_federal: string | null }>(
        `select retencao_federal from public.clientes where id = $1`,
        [alvo],
      );
      return { n: rows.length, retencao_federal: rows[0]?.retencao_federal ?? null };
    });

  //  ANCORA: os DOIS operadores LEEM a carteira -- `clientes_select` nao foi
  // tocada, e continua sendo de todo membro do espaco.
  expect((await leituraDe(c.operador)).n).toBe(1);
  expect((await leituraDe(c.operadorSemVerbo)).n).toBe(1);
  expect((await leituraDe(c.operador)).retencao_federal).toBeNull();

  // (a) COM o verbo: 1 linha afetada, e a releitura prova que o valor mudou.
  const comVerbo = await comoUsuario(db, c.operador, () =>
    db.query(`update public.clientes set retencao_federal = 'nunca' where id = $1`, [alvo]),
  );
  expect(comVerbo.affectedRows).toBe(1);
  expect((await leituraDe(c.dono)).retencao_federal).toBe('nunca');

  //  (b) SEM o verbo: ZERO linhas e SUCESSO -- RLS FILTRA no `update`, nao
  // levanta 42501 (o grant de coluna existe para `authenticated`).
  const semVerbo = await comoUsuario(db, c.operadorSemVerbo, () =>
    db.query(`update public.clientes set retencao_federal = 'sempre' where id = $1`, [alvo]),
  );
  expect(semVerbo.affectedRows).toBe(0);
  expect((await leituraDe(c.dono)).retencao_federal).toBe('nunca');

  //  (c) COM o verbo, `delete`: ZERO linhas e SUCESSO. `clientes_delete` NAO
  // foi republicada -- apagar continua sendo ato do dono, e o rotulo do verbo
  // diz "cadastrar e editar".
  const apagar = await comoUsuario(db, c.operador, () =>
    db.query(`delete from public.clientes where id = $1`, [alvo]),
  );
  expect(apagar.affectedRows).toBe(0);
  const { rows: vivo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.clientes where id = $1`,
    [alvo],
  );
  expect(vivo[0].n).toBe(1);

  // A ANCORA OPOSTA: o DONO apaga o mesmo cliente, e ai sao 1 linha e zero na
  // releitura.
  const apagarDono = await comoUsuario(db, c.dono, () =>
    db.query(`delete from public.clientes where id = $1`, [alvo]),
  );
  expect(apagarDono.affectedRows).toBe(1);
  const { rows: morto } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.clientes where id = $1`,
    [alvo],
  );
  expect(morto[0].n).toBe(0);

  //  E o `insert` tambem abriu -- criar cliente JA COM os dados fiscais e a
  // operacao em que faltar coluna na lista de grant daria 42501 intermitente.
  const criado = await comoUsuario(db, c.operador, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.clientes (espaco_id, nome, municipio_ibge, retencao_federal, iss_retido)
       values ($1, 'Novo tomador', '3550308', 'automatico', 'nunca') returning id`,
      [c.espaco],
    );
    return rows[0].id;
  });
  const { rows: novo } = await db.query<{ municipio_ibge: string; iss_retido: string }>(
    `select municipio_ibge, iss_retido from public.clientes where id = $1`,
    [criado],
  );
  expect(novo[0].municipio_ibge).toBe('3550308');
  expect(novo[0].iss_retido).toBe('nunca');
});

// ── caso 36 ─────────────────────────────────────────────────────────────────

test('caso 36: gerir_clientes abre a ESCRITA de cliente_documentos e NAO abre a LEITURA -- a divida 78 continua fechada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const alvo = await novoCliente(db, c.espaco, 'Tomador sem documento');

  const lerPeloDono = async () => {
    return comoUsuario(db, c.dono, async () => {
      const { rows } = await db.query<{ documento: string; tipo: string }>(
        `select documento, tipo from public.cliente_documentos where cliente_id = $1`,
        [alvo],
      );
      return rows[0] ?? null;
    });
  };

  // (a) o operador COM o verbo GRAVA, e o dono rele o documento NORMALIZADO.
  const gravou = await comoUsuario(db, c.operador, () =>
    db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, '11.222.333/0001-81', 'cnpj')`,
      [c.espaco, alvo],
    ),
  );
  expect(gravou.affectedRows).toBe(1);
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  (b) O MESMO operador faz `select` na linha -> ZERO linhas.
  // `cliente_documentos_select` NAO foi tocada e continua exigindo escopo
  // `tudo`. E a UNICA perna que prova que o CNPJ nao vazou: sem ela, as outras
  // cinco passariam num mundo em que ele vazou.
  const { rows: cego } = await comoUsuario(db, c.operador, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.cliente_documentos where cliente_id = $1`,
      [alvo],
    ),
  );
  expect(cego[0].n).toBe(0);

  //  (c) mas ele LE `clientes.tem_documento` -> true. E assim que a tela sabe
  // que existe documento sem saber QUAL.
  const { rows: marca } = await comoUsuario(db, c.operador, () =>
    db.query<{ tem_documento: boolean }>(
      `select tem_documento from public.clientes where id = $1`,
      [alvo],
    ),
  );
  expect(marca[0].tem_documento).toBe(true);

  //  (d) o operador SEM o verbo tenta `update` -> ZERO linhas e SUCESSO. O
  // grant de TABELA CHEIA da 0055:915 existe, logo RLS FILTRA e NAO e 42501 --
  // e o oposto exato das tres tabelas seladas desta fase.
  const semVerbo = await comoUsuario(db, c.operadorSemVerbo, () =>
    db.query(
      `update public.cliente_documentos set documento = $1, tipo = 'cpf' where cliente_id = $2`,
      [CPF_VALIDO, alvo],
    ),
  );
  expect(semVerbo.affectedRows).toBe(0);
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  E A MEDICAO QUE DIVERGE DA SPEC, e ela e o achado desta tarefa: o
  // operador COM o verbo tambem recebe ZERO LINHAS no mesmo `update`. NAO e
  // falta de alcada -- `cliente_documentos_update` passa para ele. E que um
  // `update` COM `where` (ou com `returning`, ou que leia qualquer coluna)
  // exige direito de SELECT, e o Postgres aplica as POLICIES DE SELECT na
  // escolha das linhas. `cliente_documentos_select` exige escopo `tudo`, que
  // ele nao tem -- entao a linha que existe fica INVISIVEL para o comando.
  //  CONSEQUENCIA, e ela e de DOMINIO e nao de teste: pela via do PostgREST a
  // escrita cega SO CONSEGUE CRIAR documento onde ainda nao ha nenhum. Ela NAO
  // substitui um documento existente -- nem por `update`, nem por `upsert`. O
  // conserto e a RPC `security definer` de gravacao (divida 229/231), e nao
  // afrouxar `cliente_documentos_select`, que reabriria a divida 78.
  const comVerboUpdate = await comoUsuario(db, c.operador, () =>
    db.query(
      `update public.cliente_documentos set documento = $1, tipo = 'cpf' where cliente_id = $2`,
      [CPF_VALIDO, alvo],
    ),
  );
  expect(comVerboUpdate.affectedRows).toBe(0);
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  (e) o operador COM o verbo tenta `delete` -> ZERO linhas e SUCESSO.
  // `cliente_documentos_delete` NAO foi republicada. Apagar o documento
  // voltaria a bloquear a emissao para aquele cliente.
  const apagar = await comoUsuario(db, c.operador, () =>
    db.query(`delete from public.cliente_documentos where cliente_id = $1`, [alvo]),
  );
  expect(apagar.affectedRows).toBe(0);
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  (f) O `RETURNING` DA ESCRITA CEGA -- e ela decide a forma de
  // `salvarDocumento` na T7. O `RETURNING` de um insert/update E SUBMETIDO AS
  // POLICIES DE SELECT: o valor NAO chega a quem escreve as cegas. As DUAS
  // formas de a policy recortar sao aceitas (erro levantado OU zero linhas),
  // porque isso pode divergir entre PGlite 18.3 e producao 17.6.
  const upsert = (comReturning: boolean, documento: string, cliente: string) =>
    comoUsuario(db, c.operador, () =>
      db.query<{ documento: string }>(
        `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
         values ($1, $2, $3, 'cpf')
         on conflict (espaco_id, cliente_id)
           do update set documento = excluded.documento, tipo = excluded.tipo
         ${comReturning ? 'returning documento, tipo' : ''}`,
        [c.espaco, cliente, documento],
      ),
    );

  //  A TOLERANCIA DAS DUAS FORMAS VALE SO AQUI, na perna COM `returning`:
  // producao (17.6) e PGlite (18.3) podem recortar de jeitos diferentes. Mas
  // "levantou" nao basta como asserção -- SE levantar, o codigo TEM de ser
  // 42501; qualquer outro erro (coluna renomeada, alvo de `on conflict` que
  // sumiu) deixaria esta perna verde sobre um comando quebrado.
  let vazou: unknown = null;
  let codigo: string | null = null;
  try {
    const r = await upsert(true, CPF_VALIDO, alvo);
    vazou = r.rows[0] ?? null;
  } catch (erro) {
    codigo = (erro as { code?: string }).code ?? '';
  }
  if (codigo !== null) expect(codigo).toBe('42501');
  expect(codigo === '42501' || vazou === null).toBe(true);

  //  E O MESMO `upsert` SEM `returning` TAMBEM E RECUSADO, sobre uma linha que
  // JA EXISTE -- a segunda metade do mesmo achado, e AQUI A MEDICAO E
  // CONCLUSIVA: nada de tolerar "qualquer erro". `on conflict do update` exige
  // que a linha em conflito seja VISIVEL sob a policy de `select`, e ela nao e.
  // O erro e 42501 ("new row violates row-level security policy") e ele aparece
  // COM OU SEM `returning`: tirar o `returning` de `salvarDocumento` (4.5)
  // resolve o caso de CRIAR, e nao o de SUBSTITUIR.
  const semReturning = await erroDe(() => upsert(false, CPF_VALIDO, alvo));
  expect(semReturning.code).toBe('42501');
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  E O `on conflict` E RECUSADO ATE ONDE NAO HA CONFLITO NENHUM -- a
  // terceira metade do achado, e a mais importante para a T7. Um `insert ...
  // on conflict` exige direito de SELECT sobre a tabela, e o Postgres entao
  // avalia a POLICY DE SELECT como um WITH CHECK sobre a LINHA NOVA: quem nao
  // pode LER a linha que acabou de escrever leva 42501. Como `upsert` do
  // PostgREST e exatamente `insert ... on conflict`, ELE E INUTILIZAVEL PARA A
  // ESCRITA CEGA -- com ou sem `returning`, com ou sem linha previa. Medicao
  // conclusiva tambem aqui: o codigo e afirmado.
  const semConflito = await novoCliente(db, c.espaco, 'Tomador novo, sem documento');
  const recusaSemConflito = await erroDe(() => upsert(false, '123.456.789-09', semConflito));
  expect(recusaSemConflito.code).toBe('42501');

  //  A ANCORA POSITIVA, e sem ela as pernas acima provariam so que "a escrita
  // esta quebrada": o MESMO operador cego GRAVA um documento NOVO por um
  // `insert` SIMPLES -- sem `on conflict` e sem `returning` --, e o dono rele o
  // valor NORMALIZADO pelo gatilho. E o unico caminho que resta pela via do
  // PostgREST, e e o que o negocio precisa: desbloquear a emissao sem chamar o
  // socio.
  const novo = semConflito;
  const gravouCego = await comoUsuario(db, c.operador, () =>
    db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, '123.456.789-09', 'cpf')`,
      [c.espaco, novo],
    ),
  );
  expect(gravouCego.affectedRows).toBe(1);
  const { rows: doNovo } = await db.query<{ documento: string; tipo: string }>(
    `select documento, tipo from public.cliente_documentos where cliente_id = $1`,
    [novo],
  );
  expect(doNovo[0]).toEqual({ documento: CPF_VALIDO, tipo: 'cpf' });

  //  E ele CONTINUA sem ler a linha que acabou de gravar -- a divida 78 fica
  // fechada dos dois lados.
  const { rows: aindaCego } = await comoUsuario(db, c.operador, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.cliente_documentos where cliente_id = $1`,
      [novo],
    ),
  );
  expect(aindaCego[0].n).toBe(0);
});
