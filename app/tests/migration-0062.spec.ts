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
  migrationsReais,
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

//  `ver_comercial` ENTROU NA 0071 (fase Hierarquia, 22/09, BLOCO C): sem o verbo
// de leitura do modulo, o cargo nao recebe a linha de `clientes` -- e o cargo
// deste arnes OPERA a carteira (`gerir_clientes`, politica fiscal do tomador,
// documento do cliente). Os DOIS cargos o recebem: o `operadorSemVerbo` e o par
// sem `gerir_clientes`, e nao o par sem carteira; sem isto a ancora "os DOIS
// operadores LEEM a carteira" do caso 30 mediria a ausencia do verbo novo, e nao
// a escrita que este arnes existe para provar.
//
// 🔴 ELE SO EXISTE A PARTIR DA 0070. Os casos que montam o cenario numa EPOCA
// anterior (`bancoComMigrationsReais(62)`) pedem `verComercial: false`: o valor
// nao esta no enum ainda e o `insert` do cargo morreria com 22P02, MUITO antes
// de chegar ao que aquele caso mede.
//  `ver_faturamento` ENTROU JUNTO, e por outro motivo: os DOIS cargos deste
// arnes tem `faturar`, e o gatilho de coerencia da 0071 (BLOCO F) recusa com
// 22023 um cargo com acao de modulo e sem o `ver` dele. Cargo assim deixou de
// existir no produto -- semear um seria provar a RPC num estado inalcancavel.
const VERBOS_COMERCIAL = `${VERBOS_BASE},ver_comercial,ver_faturamento`;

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
export async function montarCenario(
  db: PGlite,
  opcoes: { verComercial?: boolean } = {},
): Promise<Cenario> {
  const base = opcoes.verComercial === false ? VERBOS_BASE : VERBOS_COMERCIAL;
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
    `${base},faturar,gerir_clientes`,
  );
  const cargoSemVerbo = await cargo('Operador base', 'setor', `${base},faturar`);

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
      //  `??` NAO EXPRESSA "NULO DE PROPOSITO": `null ?? 0.0465` devolve 0.0465,
      // e o tipo da opcao ja promete `number | null`. O `in` distingue a chave
      // AUSENTE (o padrao) da chave passada como NULA -- e e uma linha de
      // parametro SEM `csrf_aliquota` que da a fatura de UMA retencao so, que e
      // o que torna a ancora do dano do caso 15 legivel ("1 transacao, nao 2").
      'irrfAliquota' in o ? o.irrfAliquota : simples ? null : 0.015,
      'csrfAliquota' in o ? o.csrfAliquota : simples ? null : 0.0465,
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
  //  EPOCA 62 (fase Suporte, T2): este caso REAPLICA a 0062/0060 sobre o banco.
  // Com a 0063 no disco a assercao 3 da 0062 (15 verbos) aborta, e com a 0064 o
  // `create or replace` de sete tipos criaria sobrecarga ao lado da
  // `emitir_fatura` de nove. A garantia de HOJE e da migration-0064.
  const db = await bancoComMigrationsReais(62);
  //  SEM `ver_comercial`: na epoca 62 o valor ainda nao esta no enum (ele entra
  // na 0070), e o `insert` do cargo morreria com 22P02 antes de este caso medir
  // qualquer coisa. Este caso nao le `clientes`.
  const c = await montarCenario(db, { verComercial: false });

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

// ── as fabricas que so a T4 usa ─────────────────────────────────────────────

/**
 * Um usuario NAO-DONO com um cargo proprio no espaco do cenario. As fabricas de
 * `montarCenario` fixam os dois operadores da fase; esta existe para os casos
 * que precisam de um TERCEIRO recorte -- o contador com `parametrizar_fiscal`
 * (casos 17 e 20), que nenhuma outra tarefa usa.
 */
export async function usuarioComCargo(
  db: PGlite,
  c: Cenario,
  nome: string,
  escopo: 'setor' | 'tudo',
  permissoes: string,
  setor: string | null = null,
): Promise<string> {
  const uid = await criarUsuario(db, { email: `cargo-${randomUUID().slice(0, 8)}@fis062.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
    [c.espaco, nome, escopo, `{${permissoes}}`],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [c.espaco, uid, rows[0].id, setor],
  );
  return uid;
}

/** Uma linha de `tributos` da `previa_fiscal`, TODA em texto. */
export type LinhaTributo = {
  tributo: string;
  natureza: string;
  vencimento: string | null;
  setor_id: string | null;
  base: string;
  aliquota: string;
  valor: string;
  recolhimento: string;
  fato_gerador: string;
  fato_gerador_regra: string;
  parametro_id: string | null;
  regime: string;
  parametro_vigencia_inicio: string;
  explicacao: string;
};

export type Previa = {
  cab: {
    regime: string;
    parametro_id: string | null;
    simulado: string;
    tomador_ausente: string;
    bruto: string;
    liquido_previsto: string;
    chaves: string;
  };
  tributos: LinhaTributo[];
};

type ArgsPrevia = {
  espaco: string;
  /** `undefined` = `p_parametros` NULO (usar a vigencia gravada). */
  parametros?: unknown;
  basePorTitulo?: unknown;
  total: string;
  cliente?: string | null;
  dataExpr?: string;
};

function sqlPrevia(a: ArgsPrevia): { chamada: string; params: unknown[] } {
  return {
    chamada:
      `public.previa_fiscal($1, $2::jsonb, $3::jsonb, $4::numeric, $5, ` +
      `(${a.dataExpr ?? 'current_date'})::date)`,
    params: [
      a.espaco,
      a.parametros === undefined ? null : JSON.stringify(a.parametros),
      a.basePorTitulo === undefined ? null : JSON.stringify(a.basePorTitulo),
      a.total,
      a.cliente ?? null,
    ],
  };
}

/**
 * Chama `previa_fiscal` e devolve TUDO EM TEXTO -- o `->>` do jsonb entrega o
 * `numeric` com as casas que o servidor produziu. Ler `valor` como numero de JS
 * perderia exatamente o que o caso 9 existe para provar (duas casas, half up).
 */
export async function previaFiscal(db: PGlite, uid: string, a: ArgsPrevia): Promise<Previa> {
  const { chamada, params } = sqlPrevia(a);
  return comoUsuario(db, uid, async () => {
    const { rows: cab } = await db.query<Previa['cab']>(
      `select p.previa ->> 'regime'            as regime,
              p.previa ->> 'parametro_id'      as parametro_id,
              p.previa ->> 'simulado'          as simulado,
              p.previa ->> 'tomador_ausente'   as tomador_ausente,
              p.previa ->> 'bruto'             as bruto,
              p.previa ->> 'liquido_previsto'  as liquido_previsto,
              (select string_agg(k, ',' order by k)
                 from jsonb_object_keys(p.previa) k) as chaves
         from (select ${chamada} as previa) p`,
      params,
    );
    const { rows: trib } = await db.query<LinhaTributo>(
      `select t.el ->> 'tributo'      as tributo,
              t.el ->> 'natureza'     as natureza,
              t.el ->> 'vencimento'   as vencimento,
              t.el ->> 'setor_id'     as setor_id,
              t.el ->> 'base'         as base,
              t.el ->> 'aliquota'     as aliquota,
              t.el ->> 'valor'        as valor,
              t.el ->> 'recolhimento' as recolhimento,
              t.el ->> 'fato_gerador' as fato_gerador,
              t.el ->> 'fato_gerador_regra'        as fato_gerador_regra,
              t.el ->> 'parametro_id'              as parametro_id,
              t.el ->> 'regime'                    as regime,
              t.el ->> 'parametro_vigencia_inicio' as parametro_vigencia_inicio,
              t.el ->> 'explicacao'                as explicacao
         from jsonb_array_elements(${chamada} -> 'tributos') as t(el)`,
      params,
    );
    return { cab: cab[0], tributos: trib };
  });
}

/** A previa como ERRO -- para as guardas. */
export function previaFiscalErro(db: PGlite, uid: string, a: ArgsPrevia): Promise<unknown> {
  const { chamada, params } = sqlPrevia(a);
  return comoUsuario(db, uid, () => db.query(`select ${chamada}`, params));
}

const acha = (t: LinhaTributo[], tributo: string): LinhaTributo | undefined =>
  t.find((l) => l.tributo === tributo);

// ── caso 9 ──────────────────────────────────────────────────────────────────

test('caso 9: arredondamento HALF UP em numeric -- o X,XX5 sobe, e o valor tem 2 casas exatas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  //  A UNICA superficie de calculo que existe nesta tarefa e `previa_fiscal`, e
  // o parametro vai SIMULADO -- assim o caso nao depende de nenhuma linha
  // gravada e prova a conta, nao a gravacao.
  //  OS DOIS NUMEROS SAO ESCOLHIDOS PARA DISCORDAR DO BANKER'S ROUNDING:
  //   12,50 * 1% = 0,125  -> half up 0,13   (banker's daria 0,12)
  //   12,50 * 5% = 0,625  -> half up 0,63   (banker's daria 0,62)
  // O `round()` de `numeric` no Postgres e half up; o de `float8` NAO e. Um
  // `::float8` no meio da conta faria as duas asserções abaixo virarem vermelho.
  const p = await previaFiscal(db, c.dono, {
    espaco: c.espaco,
    parametros: { regime: 'lucro_presumido', pis_aliquota: 0.01, cofins_aliquota: 0.05 },
    total: '12.50',
  });

  expect(acha(p.tributos, 'pis')?.valor).toBe('0.13');
  expect(acha(p.tributos, 'cofins')?.valor).toBe('0.63');
  //  ANCORA POSITIVA: a base e a aliquota chegaram inteiras -- sem elas, "0.13"
  // poderia ser o resultado de uma conta que nao aconteceu.
  expect(acha(p.tributos, 'pis')?.base).toBe('12.50');
  expect(acha(p.tributos, 'pis')?.aliquota).toBe('0.010000');
  expect(p.cab.bruto).toBe('12.50');
});

// ── caso 11 ─────────────────────────────────────────────────────────────────

test('caso 11: vigencia retroativa recusada sobre fatura ja apurada -- com as TRES ancoras positivas', async () => {
  const db = await bancoComMigrationsReais();

  //  AS DATAS SAO DO RELOGIO DO BANCO. Nenhuma data literal nesta fase -- a
  // unica excecao declarada e o seed de `simples_faixas`, que mora na migration.
  const { rows: d } = await db.query<{ hoje: string; amanha: string }>(
    `select to_char(current_date, 'DD/MM/YYYY') as hoje,
            to_char(current_date + 1, 'DD/MM/YYYY') as amanha`,
  );

  const valores = { pis_aliquota: 0.0065, cofins_aliquota: 0.03 };
  const definir = (espaco: string, dono: string, vigenciaExpr: string) =>
    comoUsuario(db, dono, () =>
      db.query<{ id: string }>(
        `select public.definir_parametros_fiscais(
                  $1, (${vigenciaExpr})::date, 'lucro_presumido', $2::jsonb) as id`,
        [espaco, JSON.stringify(valores)],
      ),
    );

  // ── o espaco com fatura VIVA e JA APURADA, emitida HOJE ────────────────────
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco, { vigenciaExpr: `current_date - 30` });
  const fatura = await semearFatura(db, c, { numero: 1, itens: [{ setor: c.setorA }] });
  await semearTributo(db, c, { fatura, parametro, tributo: 'pis', natureza: 'incidente' });

  //  (1) A RETROATIVA DE VERDADE. A mensagem tem de citar AS DUAS datas: a da
  // primeira fatura apurada e o dia seguinte ao da ultima.
  const e1 = await erroDe(() => definir(c.espaco, c.dono, `current_date - 9`));
  expect(e1.code).toBe('22023');
  expect(e1.message).toContain(d[0].hoje);
  expect(e1.message).toContain(d[0].amanha);

  //  (2) O PROPRIO DIA DA EMISSAO TAMBEM E RECUSADO -- e `>= p_vigencia`, nao
  // `>`: uma vigencia que comeca no dia da emissao JA VALERIA para aquela
  // fatura, porque `parametro_fiscal_vigente` usa `vigencia_inicio <= p_data`.
  const e2 = await erroDe(() => definir(c.espaco, c.dono, `current_date`));
  expect(e2.code).toBe('22023');
  expect(e2.message).toContain(d[0].hoje);

  //  ANCORA (a) -- A NAO-RETROATIVA PASSA. Sem esta metade o caso nao distingue
  // "a guarda 7 funciona" de "definir_parametros_fiscais recusa tudo".
  const ok = await definir(c.espaco, c.dono, `current_date + 1`);
  expect(ok.rows[0].id).toBeTruthy();
  const { rows: quantas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.parametros_fiscais where espaco_id = $1`,
    [c.espaco],
  );
  expect(quantas[0].n).toBe(2);

  //  ANCORA (b) -- FATURA ANTERIOR A FASE (sem apuracao) NAO TRAVA NADA. A
  // perna `exists (... fatura_tributos ...)` e o que compra isso.
  const c2 = await montarCenario(db);
  await semearFatura(db, c2, { numero: 1, itens: [{ setor: c2.setorA }] });
  const ok2 = await definir(c2.espaco, c2.dono, `current_date - 9`);
  expect(ok2.rows[0].id).toBeTruthy();

  //  ANCORA (c) -- A FATURA CANCELADA DESTRAVA, e e o que a mensagem promete ao
  // dizer "ou cancele as faturas". A apuracao dela FICA no banco, entao sem a
  // perna `status <> 'cancelada'` o `exists` sozinho continuaria travando.
  const c3 = await montarCenario(db);
  const par3 = await semearParametros(db, c3.espaco, { vigenciaExpr: `current_date - 30` });
  const fat3 = await semearFatura(db, c3, { numero: 1, itens: [{ setor: c3.setorA }] });
  await semearTributo(db, c3, {
    fatura: fat3, parametro: par3, tributo: 'pis', natureza: 'incidente',
  });
  const e3 = await erroDe(() => definir(c3.espaco, c3.dono, `current_date - 9`));
  expect(e3.code).toBe('22023');
  await db.query(`update public.faturas set status = 'cancelada' where id = $1`, [fat3]);
  const ok3 = await definir(c3.espaco, c3.dono, `current_date - 9`);
  expect(ok3.rows[0].id).toBeTruthy();
  const { rows: apuracao } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
    [fat3],
  );
  expect(apuracao[0].n).toBe(1);
});

// ── caso 17 ─────────────────────────────────────────────────────────────────

test('caso 17: RLS de parametros_fiscais -- sem o verbo sao ZERO linhas, com o verbo e a mesma linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco);
  const contador = await usuarioComCargo(
    db, c, 'Contador', 'setor', `${VERBOS_BASE},parametrizar_fiscal`, c.setorA,
  );

  const leu = (uid: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ id: string }>(
        `select id from public.parametros_fiscais where espaco_id = $1`,
        [c.espaco],
      );
      return rows.map((r) => r.id);
    });

  //  ANCORA POSITIVA PRIMEIRO: o nao-dono COM o verbo le a linha. Sem ela,
  // "zero linhas" nao distingue policy fechada de tabela vazia.
  expect(await leu(contador)).toEqual([parametro]);
  expect(await leu(c.dono)).toEqual([parametro]);

  //  E `select` sob RLS FILTRA: quem nao tem o verbo recebe ZERO LINHAS E
  // SUCESSO, nunca 42501 -- o `grant select` existe para os dois.
  expect(await leu(c.operador)).toEqual([]);
  expect(await leu(c.operadorSemVerbo)).toEqual([]);
});

// ── caso 20 ─────────────────────────────────────────────────────────────────

test('caso 20: posso_no_setor devolvendo NULL nao abre a porta -- 42501, com a ancora positiva', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const valores = { pis_aliquota: 0.0065, cofins_aliquota: 0.03 };

  //  A MEDICAO DO FAIL-OPEN DE 07/09, e ela vem primeiro porque e a premissa do
  // caso: `posso_no_setor` e `language sql` e o corpo e uma cadeia de
  // `x in (select ...)`. Com o argumento nulo e o subselect COM LINHAS o
  // resultado e NULL -- nao `false`. E `if not NULL then raise` NAO ENTRA NO
  // RAMO: sem `coalesce`, a guarda de alcada some e qualquer um passa.
  const { rows: nulo } = await comoUsuario(db, c.dono, () =>
    db.query<{ r: boolean | null }>(
      `select public.posso_no_setor(null::uuid, null::uuid,
                'parametrizar_fiscal'::public.permissao_cargo) as r`,
    ),
  );
  expect(nulo[0].r).toBeNull();
  const { rows: fechado } = await comoUsuario(db, c.dono, () =>
    db.query<{ r: boolean }>(
      `select coalesce(public.posso_no_setor(null::uuid, null::uuid,
                'parametrizar_fiscal'::public.permissao_cargo), false) as r`,
    ),
  );
  expect(fechado[0].r).toBe(false);

  const definir = (uid: string) =>
    comoUsuario(db, uid, () =>
      db.query<{ id: string }>(
        `select public.definir_parametros_fiscais(
                  $1, current_date, 'lucro_presumido', $2::jsonb) as id`,
        [c.espaco, JSON.stringify(valores)],
      ),
    );

  // A GUARDA 3: quem nao tem `parametrizar_fiscal` leva 42501.
  const e1 = await erroDe(() => definir(c.operadorSemVerbo));
  expect(e1.code).toBe('42501');
  const e2 = await erroDe(() => definir(c.operador));
  expect(e2.code).toBe('42501');

  //  ANCORA POSITIVA NO MESMO `it`: o usuario COM o verbo grava a vigencia e a
  // releitura acha a linha. Sem ela, "42501" nao distingue guarda de funcao
  // quebrada.
  const contador = await usuarioComCargo(
    db, c, 'Contador', 'setor', `${VERBOS_BASE},parametrizar_fiscal`, c.setorA,
  );
  const ok = await definir(contador);
  expect(ok.rows[0].id).toBeTruthy();
  const { rows: lida } = await db.query<{ id: string; regime: string }>(
    `select id, regime::text as regime from public.parametros_fiscais where espaco_id = $1`,
    [c.espaco],
  );
  expect(lida).toHaveLength(1);
  expect(lida[0].id).toBe(ok.rows[0].id);
  expect(lida[0].regime).toBe('lucro_presumido');
});

// ── caso 23 ─────────────────────────────────────────────────────────────────

test('caso 23: Fator R decide o anexo -- e o simples_anexo do contador VENCE o Fator R', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const simular = (o: Record<string, unknown>) =>
    previaFiscal(db, c.dono, {
      espaco: c.espaco,
      parametros: {
        regime: 'simples_nacional', simples_rbt12: 600000, simples_folha12: 180000, ...o,
      },
      total: '10000.00',
    });

  //  FOLHA DE 30% DA RECEITA -> Fator R 0,30 >= 0,28 -> ANEXO III.
  // RBT12 600.000 no Anexo III cai na faixa de teto 720.000 (13,5% menos
  // 17.640) -> (81.000 - 17.640) / 600.000 = 0,105600.
  const iii = await simular({});
  expect(iii.tributos).toHaveLength(1);
  expect(iii.tributos[0].tributo).toBe('das');
  expect(iii.tributos[0].aliquota).toBe('0.105600');
  expect(iii.tributos[0].valor).toBe('1056.00');
  expect(iii.tributos[0].explicacao).toContain('Fator R');

  //  FOLHA DE 20% -> Fator R 0,20 < 0,28 -> ANEXO V, que e o ramo mais caro.
  // (117.000 - 9.900) / 600.000 = 0,178500.
  const v = await simular({ simples_folha12: 120000 });
  expect(v.tributos[0].aliquota).toBe('0.178500');
  expect(v.tributos[0].valor).toBe('1785.00');
  expect(v.tributos[0].explicacao).toContain('Fator R');

  //  E O OVERRIDE: `simples_anexo` PREENCHIDO vence o Fator R de 20%. O
  // `coalesce` diz quem manda -- primeiro o contador, depois a conta.
  const forcado = await simular({ simples_folha12: 120000, simples_anexo: 'III' });
  expect(forcado.tributos[0].aliquota).toBe('0.105600');
  expect(forcado.tributos[0].explicacao).not.toContain('Fator R');
  expect(forcado.tributos[0].explicacao).toContain('III');
});

// ── caso 28 ─────────────────────────────────────────────────────────────────

test('caso 28: previa_fiscal SIMULA SEM GRAVAR NADA -- e as duas bordas da guarda 4', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const simulado = { regime: 'lucro_presumido', pis_aliquota: 0.0065, cofins_aliquota: 0.03 };

  const contarTransacoes = async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.transacoes`,
    );
    return rows[0].n;
  };
  const txAntes = await contarTransacoes();

  //  NENHUMA VIGENCIA NO BANCO, e e esse o uso que a previa existe para servir:
  // ver o numero ANTES de gravar a linha que nao se apaga.
  const p = await previaFiscal(db, c.dono, {
    espaco: c.espaco, parametros: simulado, total: '10000.00',
  });
  expect(p.cab.simulado).toBe('true');
  expect(p.cab.parametro_id).toBeNull();
  expect(p.cab.tomador_ausente).toBe('true');
  expect(p.cab.regime).toBe('lucro_presumido');
  expect(p.cab.bruto).toBe('10000.00');
  expect(p.cab.liquido_previsto).toBe('10000.00');
  expect(p.cab.chaves).toBe(
    'bruto,liquido_previsto,parametro_id,regime,simulado,tomador_ausente,tributos',
  );
  expect(acha(p.tributos, 'pis')?.valor).toBe('65.00');
  expect(acha(p.tributos, 'cofins')?.valor).toBe('300.00');
  expect(acha(p.tributos, 'pis')?.parametro_id).toBeNull();

  //  AS ANCORAS DO "SEM GRAVAR": nada nasceu em lugar nenhum. A declaracao
  // `stable` e a promessa; estas tres linhas sao a prova.
  const { rows: pf } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.parametros_fiscais`,
  );
  expect(pf[0].n).toBe(0);
  const { rows: ft } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos`,
  );
  expect(ft[0].n).toBe(0);
  expect(await contarTransacoes()).toBe(txAntes);

  //  SEM ALCADA -> 42501. E `execute` de FUNCAO: LEVANTA, nao filtra -- o
  // oposto do caso 17, e a diferenca e ser funcao e nao tabela.
  const semAlcada = await erroDe(() =>
    previaFiscalErro(db, c.operadorSemVerbo, {
      espaco: c.espaco, parametros: simulado, total: '10000.00',
    }),
  );
  expect(semAlcada.code).toBe('42501');

  //  A GUARDA 4 NAS DUAS BORDAS. `p_total = 0` recusa (a guarda e `<= 0` e a
  // mensagem promete "positivo")...
  const zero = await erroDe(() =>
    previaFiscalErro(db, c.dono, { espaco: c.espaco, parametros: simulado, total: '0' }),
  );
  expect(zero.code).toBe('22023');
  expect(zero.message).toContain('positivo');

  // ... e UM CENTAVO RESPONDE. Sem esta metade, a guarda podia recusar tudo.
  const centavo = await previaFiscal(db, c.dono, {
    espaco: c.espaco, parametros: simulado, total: '0.01',
  });
  expect(centavo.cab.bruto).toBe('0.01');
  expect(centavo.tributos.map((t) => t.tributo).sort()).toEqual(['cofins', 'pis']);
});

// ── caso 37 ─────────────────────────────────────────────────────────────────

test('caso 37: PF x PJ sai de cliente_documentos.tipo -- provado pela previa_fiscal, a porta que nasce primeiro', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco); // Lucro Presumido: IRRF 1,5% e CSRF 4,65%

  const pj = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const pf = await clienteComDocumento(db, c.espaco, 'Tomador PF', {
    tipo: 'cpf', documento: CPF_VALIDO,
  });
  const semDoc = await clienteComDocumento(db, c.espaco, 'Tomador sem documento', null);

  // (a) `tipo = 'cnpj'` -> PESSOA JURIDICA, e a retencao acontece.
  const a = await previaFiscal(db, c.dono, {
    espaco: c.espaco, total: '10000.00', cliente: pj,
  });
  expect(a.cab.simulado).toBe('false');
  expect(a.cab.tomador_ausente).toBe('false');
  expect(acha(a.tributos, 'irrf')?.valor).toBe('150.00');
  expect(acha(a.tributos, 'irrf')?.recolhimento).toBe('devido');
  expect(acha(a.tributos, 'csrf')?.valor).toBe('465.00');
  expect(acha(a.tributos, 'csrf')?.recolhimento).toBe('devido');
  expect(a.cab.liquido_previsto).toBe('9385.00');

  //  (b) `tipo = 'cpf'` -> PESSOA FISICA. AS MESMAS DUAS LINHAS EXISTEM, com
  // `dispensado_regime` e valor > 0 -- a linha existe porque existe NUMERO, e o
  // `recolhimento` diz por que ele nao virou dinheiro.
  const b = await previaFiscal(db, c.dono, {
    espaco: c.espaco, total: '10000.00', cliente: pf,
  });
  expect(acha(b.tributos, 'irrf')?.recolhimento).toBe('dispensado_regime');
  expect(acha(b.tributos, 'csrf')?.recolhimento).toBe('dispensado_regime');
  expect(Number(acha(b.tributos, 'irrf')?.valor)).toBeGreaterThan(0);
  expect(Number(acha(b.tributos, 'csrf')?.valor)).toBeGreaterThan(0);
  expect(acha(b.tributos, 'irrf')?.explicacao).toContain('pessoa física');
  // O LIQUIDO E IGUAL AO BRUTO: `dispensado_regime` nao entra na deducao.
  expect(b.cab.liquido_previsto).toBe(b.cab.bruto);
  expect(b.cab.liquido_previsto).toBe('10000.00');

  //  (c) SEM linha em `cliente_documentos` e `retencao_federal` automatico ->
  // 22023, nomeando o cliente. Nao saber se o tomador e PJ NAO e o mesmo que
  // saber que ele nao e.
  const e = await erroDe(() =>
    previaFiscalErro(db, c.dono, { espaco: c.espaco, total: '10000.00', cliente: semDoc }),
  );
  expect(e.code).toBe('22023');
  expect(e.message).toContain('Tomador sem documento');
});

// ── caso 38 ─────────────────────────────────────────────────────────────────

test('caso 38: as bordas de aliquota_efetiva_simples -- nulo e negativo recusam, ZERO responde', async () => {
  const db = await bancoComMigrationsReais();

  //  CHAMADA DIRETA, PELO PAPEL PRIVILEGIADO: a auxiliar NAO TEM `execute` para
  // `authenticated` (assercao 9), e chama-la `comoUsuario` daria 42501 -- que e
  // o comportamento certo e nao o que este caso mede.
  const aliquota = async (anexo: string | null, rbt12: string | null) => {
    const { rows } = await db.query<{ a: string }>(
      `select public.aliquota_efetiva_simples($1, $2::numeric, current_date)::text as a`,
      [anexo, rbt12],
    );
    return rows[0].a;
  };

  //  A PERNA `is null` EXPLICITA E PRIMEIRO. Sem ela, `null <= receita_ate` e
  // NULL, o `select` acha zero linhas e o `not found` culparia o TETO DO
  // SIMPLES por um campo em branco.
  const nulo = await erroDe(() => aliquota('III', null));
  expect(nulo.code).toBe('22023');
  expect(nulo.message).toContain('RBT12');

  const negativo = await erroDe(() => aliquota('III', '-1'));
  expect(negativo.code).toBe('22023');
  expect(negativo.message).toContain('RBT12');

  //  RBT12 ZERO E EMPRESA NOVA, NAO ERRO: responde a primeira faixa, sem 22012
  // (divisao por zero). Quem a protege e o `if p_rbt12 = 0 then p_rbt12 := 1`.
  const zero = await aliquota('III', '0');
  expect(zero).toBe('0.060000');

  //  A ANCORA POSITIVA que da sentido as tres: RBT12 de R$ 500.000 no MESMO
  // anexo devolve uma aliquota DIFERENTE -- senao a funcao podia estar
  // devolvendo constante. (500.000 * 13,5% - 17.640) / 500.000 = 0,099720.
  const meio = await aliquota('III', '500000');
  expect(meio).toBe('0.099720');
  expect(meio).not.toBe(zero);

  // E o TETO do Simples continua sendo recusa de verdade, com a OUTRA mensagem.
  const teto = await erroDe(() => aliquota('III', '9000000'));
  expect(teto.code).toBe('22023');
  expect(teto.message).toContain('teto do Simples');
});

// ── caso 39 ─────────────────────────────────────────────────────────────────

test('caso 39: gravar_documento_de_cliente -- a escrita cega passa por RPC, e ela CRIA E SUBSTITUI', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const alvo = await novoCliente(db, c.espaco, 'Tomador da RPC');

  const gravar = (uid: string, cliente: string, documento: string, tipo: string) =>
    comoUsuario(db, uid, () =>
      db.query(`select public.gravar_documento_de_cliente($1, $2, $3)`, [cliente, documento, tipo]),
    );
  const lerPeloDono = () =>
    comoUsuario(db, c.dono, async () => {
      const { rows } = await db.query<{ documento: string; tipo: string }>(
        `select documento, tipo from public.cliente_documentos where cliente_id = $1`,
        [alvo],
      );
      return rows[0] ?? null;
    });
  const cegoLe = async () => {
    const { rows } = await comoUsuario(db, c.operador, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.cliente_documentos where cliente_id = $1`,
        [alvo],
      ),
    );
    return rows[0].n;
  };

  // (c-antes) O OPERADOR CEGO NAO LE NADA -- nem antes, nem depois.
  expect(await cegoLe()).toBe(0);

  // (a) cliente SEM documento -> a RPC GRAVA, e o dono rele NORMALIZADO.
  await gravar(c.operador, alvo, '11.222.333/0001-81', 'cnpj');
  expect(await lerPeloDono()).toEqual({ documento: CNPJ_VALIDO, tipo: 'cnpj' });

  //  ANCORA QUE ATRAVESSA O CASO: `clientes.tem_documento` lido PELO PROPRIO
  // OPERADOR CEGO e `true` -- e assim que a tela sabe sem ver.
  const { rows: marca } = await comoUsuario(db, c.operador, () =>
    db.query<{ tem_documento: boolean }>(
      `select tem_documento from public.clientes where id = $1`, [alvo],
    ),
  );
  expect(marca[0].tem_documento).toBe(true);

  //  (b) A PERNA QUE O CAMINHO DIRETO NAO CONSEGUIA: o MESMO operador cego
  // SUBSTITUI o documento que ja existe, e o dono rele o valor NOVO. Pelo
  // PostgREST isso afetava ZERO linhas (caso 36) -- e sem esta perna a decisao
  // de 08/09 nao esta provada.
  await gravar(c.operador, alvo, '123.456.789-09', 'cpf');
  expect(await lerPeloDono()).toEqual({ documento: CPF_VALIDO, tipo: 'cpf' });

  // (c-depois) e a assimetria NAO SE MOVEU: ele continua sem ler.
  expect(await cegoLe()).toBe(0);

  //  (d) SEM o verbo -> 22023 com a mensagem de alcada, e NAO 42501: a alcada e
  // conferida POR DENTRO, porque `security definer` desliga a RLS.
  const semVerbo = await erroDe(() => gravar(c.operadorSemVerbo, alvo, CNPJ_VALIDO, 'cnpj'));
  expect(semVerbo.code).toBe('22023');
  expect(semVerbo.message).toContain('clientes');
  expect(await lerPeloDono()).toEqual({ documento: CPF_VALIDO, tipo: 'cpf' });

  //  (e) A COLISAO ESCOLHE A MENSAGEM PELO LEITOR -- as duas metades no mesmo
  // `it`, senao nenhuma prova a regua.
  const outro = await novoCliente(db, c.espaco, 'Outro tomador');
  const cego = await erroDe(() => gravar(c.operador, outro, CPF_VALIDO, 'cpf'));
  expect(cego.code).toBe('22023');
  expect(cego.message).not.toContain('Já existe um cliente');
  const dono = await erroDe(() => gravar(c.dono, outro, CPF_VALIDO, 'cpf'));
  expect(dono.code).toBe('22023');
  expect(dono.message).toContain('Já existe um cliente com este documento nesta empresa.');

  //  (f) DIGITO VERIFICADOR INVALIDO -> 22023 DO GATILHO da 0055, em TODOS os
  // papeis. A RPC nao substitui o gatilho: ele continua normalizando e
  // conferindo o DV.
  for (const uid of [c.operador, c.dono]) {
    const dv = await erroDe(() => gravar(uid, outro, '11111111111', 'cpf'));
    expect(dv.code).toBe('22023');
    expect(dv.message).toContain('verificador');
  }

  //  ANCORA FINAL: depois de todas as recusas, o cliente `outro` continua SEM
  // documento -- nenhuma delas gravou pela metade.
  const { rows: nada } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cliente_documentos where cliente_id = $1`,
    [outro],
  );
  expect(nada[0].n).toBe(0);
});

// ── as fabricas e os utilitarios que so a T5 usa ────────────────────────────

/** Uma expressao de data resolvida pelo RELOGIO DO BANCO, como `YYYY-MM-DD`. */
async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
/** `current_date + n dias`. */
const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);
/** Hoje no formato que as mensagens de 22023 usam. */
async function hojeBr(db: PGlite): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select pg_catalog.to_char(current_date, 'DD/MM/YYYY') as d`,
  );
  return rows[0].d;
}

/**
 * Um contrato VIGENTE com UMA cobranca, forjado no papel privilegiado. E a
 * unica forma de uma fatura ter item COM SETOR: `montar_linhas_de_fatura` so
 * carrega `setor_id` das cobrancas (o avulso nasce sempre sem setor). O caminho
 * REAL do contrato e provado em `migration-0057.spec.ts` e em
 * `migration-0060.spec.ts`; aqui ele e fixture, nao objeto de prova.
 *
 * A competencia e o dia 1 do mes corrente e o vencimento o dia 10 -- os dois
 * relativos ao relogio, e o mesmo par para todos os contratos, que e o que faz
 * DOIS setores cairem no MESMO vencimento (casos 26 e 31).
 */
export async function cobrancaDeContrato(
  db: PGlite,
  c: Cenario,
  o: { setor: string | null; valor: number; numero: number; cliente?: string },
): Promise<string> {
  const { rows: ct } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo,
        periodicidade, dia_vencimento, data_inicio, status, vigente_desde)
     values ($1, $2, $3, $4, 'Manutencao preventiva mensal', $5, 'mensal', 10,
             (current_date - interval '60 days')::date,
             'vigente'::public.status_contrato,
             (current_date - interval '60 days')::date)
     returning id`,
    [c.espaco, o.cliente ?? c.cliente, o.setor, `Contrato ${o.numero}`, o.valor],
  );
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor)
     values ($1, $2, $3,
             date_trunc('month', current_date)::date,
             (date_trunc('month', current_date) + interval '9 days')::date,
             $4)
     returning id`,
    [c.espaco, ct[0].id, o.numero, o.valor],
  );
  return rows[0].id;
}

type Avulso = { descricao: string; valor: number; vencimento?: string };

type ArgsEmitir = {
  cliente?: string;
  conta?: string;
  cobrancas?: string[] | null;
  avulsos?: Avulso[] | null;
  /** Expressao SQL do `p_vencimento`. Padrao: `current_date + 10`. */
  vencimentoExpr?: string;
  observacao?: string | null;
  contratoOrigem?: string | null;
};

/** O retorno de `emitir_fatura`, TODO EM TEXTO -- ver a nota de `previaFiscal`. */
export type Retorno = {
  numero: string;
  titulos: string;
  parcelas_neutralizadas: string;
  parcelas_mantidas: string;
  pro_rata: string;
  retencoes: string;
  titulos_de_retencao: string;
  chaves: string;
};

const listaUuid = (xs: string[] | null | undefined) =>
  xs === null || xs === undefined ? null : `{${xs.join(',')}}`;

function sqlEmitir(c: Cenario, o: ArgsEmitir): { chamada: string; params: unknown[] } {
  return {
    chamada:
      `public.emitir_fatura($1, $2, $3::uuid[], $4::jsonb, ` +
      `(${o.vencimentoExpr ?? `current_date + 10`})::date, $5, $6)`,
    params: [
      o.cliente ?? c.cliente,
      o.conta ?? c.conta,
      listaUuid(o.cobrancas),
      o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
      o.observacao ?? null,
      o.contratoOrigem ?? null,
    ],
  };
}

export async function emitir(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<Retorno> {
  const { chamada, params } = sqlEmitir(c, o);
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<Retorno>(
      `select r ->> 'numero'                 as numero,
              r ->> 'titulos'                as titulos,
              r ->> 'parcelas_neutralizadas' as parcelas_neutralizadas,
              r ->> 'parcelas_mantidas'      as parcelas_mantidas,
              r ->> 'pro_rata'               as pro_rata,
              r ->> 'retencoes'              as retencoes,
              r ->> 'titulos_de_retencao'    as titulos_de_retencao,
              (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k) as chaves
         from (select ${chamada} as r) x`,
      params,
    );
    return rows[0];
  });
}

/** A emissao como ERRO -- para as guardas herdadas. */
export function emitirErro(db: PGlite, c: Cenario, ator: string, o: ArgsEmitir): Promise<unknown> {
  const { chamada, params } = sqlEmitir(c, o);
  return comoUsuario(db, ator, () => db.query(`select ${chamada}`, params));
}

type PreviaFatura = {
  cab: { total: string; liquido_previsto: string; chaves: string };
  tributos: LinhaTributo[];
};

/** `previa_de_fatura`, com os tributos lidos com as MESMAS chaves da previa_fiscal. */
export async function previaDeFatura(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<PreviaFatura> {
  const chamada =
    `public.previa_de_fatura($1, $2::uuid[], $3::jsonb, ` +
    `(${o.vencimentoExpr ?? `current_date + 10`})::date)`;
  const params = [
    o.cliente ?? c.cliente,
    listaUuid(o.cobrancas),
    o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
  ];
  return comoUsuario(db, ator, async () => {
    const { rows: cab } = await db.query<PreviaFatura['cab']>(
      `select p.previa ->> 'total'            as total,
              p.previa ->> 'liquido_previsto' as liquido_previsto,
              (select string_agg(k, ',' order by k)
                 from jsonb_object_keys(p.previa) k) as chaves
         from (select ${chamada} as previa) p`,
      params,
    );
    const { rows: trib } = await db.query<LinhaTributo>(
      `select t.el ->> 'tributo'      as tributo,
              t.el ->> 'natureza'     as natureza,
              t.el ->> 'vencimento'   as vencimento,
              t.el ->> 'setor_id'     as setor_id,
              t.el ->> 'base'         as base,
              t.el ->> 'aliquota'     as aliquota,
              t.el ->> 'valor'        as valor,
              t.el ->> 'recolhimento' as recolhimento,
              t.el ->> 'fato_gerador' as fato_gerador,
              t.el ->> 'fato_gerador_regra'        as fato_gerador_regra,
              t.el ->> 'parametro_id'              as parametro_id,
              t.el ->> 'regime'                    as regime,
              t.el ->> 'parametro_vigencia_inicio' as parametro_vigencia_inicio,
              t.el ->> 'explicacao'                as explicacao
         from jsonb_array_elements(${chamada} -> 'tributos') as t(el)`,
      params,
    );
    return { cab: cab[0], tributos: trib };
  });
}

export function previaDeFaturaErro(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<unknown> {
  const chamada =
    `public.previa_de_fatura($1, $2::uuid[], $3::jsonb, ` +
    `(${o.vencimentoExpr ?? `current_date + 10`})::date)`;
  return comoUsuario(db, ator, () =>
    db.query(`select ${chamada}`, [
      o.cliente ?? c.cliente,
      listaUuid(o.cobrancas),
      o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
    ]),
  );
}

/** A fatura pelo numero -- `emitir_fatura` devolve o numero, nunca o id. */
export async function faturaPorNumero(db: PGlite, c: Cenario, numero: number): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.faturas where espaco_id = $1 and numero = $2`,
    [c.espaco, numero],
  );
  return rows[0].id;
}

/**
 * As linhas GRAVADAS de `fatura_tributos`, com as MESMAS chaves e o MESMO tipo
 * (texto) que as duas previas devolvem -- e e isso que permite comparar as tres
 * portas linha a linha (casos 7, 16 e 29).
 */
export async function tributosDa(
  db: PGlite,
  fatura: string,
  geracao = 1,
): Promise<LinhaTributo[]> {
  const { rows } = await db.query<LinhaTributo>(
    `select ft.tributo::text as tributo, ft.natureza as natureza,
            ft.vencimento::text as vencimento, ft.setor_id as setor_id,
            ft.base::text as base, ft.aliquota::text as aliquota,
            ft.valor::text as valor, ft.recolhimento as recolhimento,
            ft.fato_gerador::text as fato_gerador,
            ft.fato_gerador_regra as fato_gerador_regra,
            ft.parametro_id as parametro_id, ft.regime::text as regime,
            ft.parametro_vigencia_inicio::text as parametro_vigencia_inicio,
            ft.explicacao as explicacao
       from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.geracao = $2
      order by ft.natureza, ft.tributo, ft.vencimento, ft.setor_id`,
    [fatura, geracao],
  );
  return rows;
}

/** O `transacao_id` de cada linha retida -- a prova de que o titulo nasceu. */
async function titulosDasLinhas(
  db: PGlite,
  fatura: string,
): Promise<{ tributo: string; recolhimento: string; transacao_id: string | null }[]> {
  const { rows } = await db.query<{
    tributo: string;
    recolhimento: string;
    transacao_id: string | null;
  }>(
    `select ft.tributo::text as tributo, ft.recolhimento as recolhimento,
            ft.transacao_id as transacao_id
       from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.geracao = 1
      order by ft.natureza, ft.tributo, ft.vencimento, ft.setor_id`,
    [fatura],
  );
  return rows;
}

export type Retencao = {
  id: string;
  valor: string;
  tipo: string;
  descricao: string;
  data: string;
  efetivada: boolean;
  setor_id: string | null;
  categoria_nome: string | null;
  categoria_tipo: string | null;
  tributo: string;
  darf: string | null;
  darf_observacao: string | null;
  geracao: string;
};

/** Os TITULOS DE RETENCAO daquela fatura, achados pela marca de LEITURA. */
export async function retencoesDa(db: PGlite, fatura: string): Promise<Retencao[]> {
  const { rows } = await db.query<Retencao>(
    `select t.id as id, t.valor::text as valor, t.tipo::text as tipo,
            t.descricao as descricao, t.data::text as data, t.efetivada as efetivada,
            t.setor_id as setor_id, cat.nome as categoria_nome,
            cat.tipo::text as categoria_tipo,
            t.origem_metadata ->> 'tributo' as tributo,
            t.origem_metadata ->> 'darf'    as darf,
            t.origem_metadata ->> 'darf_observacao' as darf_observacao,
            t.origem_metadata ->> 'geracao' as geracao
       from public.transacoes t
       left join public.categorias cat on cat.id = t.categoria_id
      where t.origem_metadata ->> 'fonte'     = 'retencao_fatura'
        and t.origem_metadata ->> 'fatura_id' = $1
      order by t.data, t.origem_metadata ->> 'tributo', t.setor_id`,
    [fatura],
  );
  return rows;
}

/** Os TITULOS PRINCIPAIS -- a entrada. */
async function principaisDa(
  db: PGlite,
  fatura: string,
): Promise<{ valor: string; tipo: string; setor_id: string | null }[]> {
  const { rows } = await db.query<{ valor: string; tipo: string; setor_id: string | null }>(
    `select distinct t.id, t.valor::text as valor, t.tipo::text as tipo,
            t.setor_id as setor_id
       from public.transacoes t
       join public.fatura_itens fi on fi.transacao_id = t.id
      where fi.fatura_id = $1
      order by t.id`,
    [fatura],
  );
  return rows.map((r) => ({ valor: r.valor, tipo: r.tipo, setor_id: r.setor_id }));
}

/** O liquido REALMENTE gravado: bruto menos os retidos `devido` da geracao 1. */
async function liquidoGravado(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ l: string }>(
    `select (f.total - coalesce(
              (select sum(ft.valor) from public.fatura_tributos ft
                where ft.fatura_id = f.id and ft.geracao = 1
                  and ft.natureza = 'retido' and ft.recolhimento = 'devido'), 0))::text as l
       from public.faturas f where f.id = $1`,
    [fatura],
  );
  return rows[0].l;
}

/**
 * AS TRES PORTAS, NUMA INTERFACE SO -- e e por isso que os casos 2 e 7 sao um
 * LACO e nunca tres blocos copiados: tres blocos copiados e como a terceira
 * porta (`previa_de_fatura`) ficou sem guarda nenhuma ate 08/09.
 */
export const PORTAS = ['emitir_fatura', 'previa_de_fatura', 'previa_fiscal'] as const;
export type Porta = (typeof PORTAS)[number];

type Resposta = {
  erro: { code: string; message: string } | null;
  tributos: LinhaTributo[];
  liquido: string | null;
};

/**
 * `p_base_por_titulo` da `previa_fiscal` e montada com o MESMO par
 * (vencimento, setor_id) que a emissao deriva de `fatura_itens` -- sem isso ela
 * normalizaria para `vencimento = p_data` e as linhas RETIDAS nasceriam com
 * outra data, e a divergencia seria da fixture, nao da regra.
 */
export async function pelaPorta(
  db: PGlite,
  c: Cenario,
  porta: Porta,
  s: { ator: string; cliente: string; total: number; venc: string; numero: number },
): Promise<Resposta> {
  const avulsos = [{ descricao: 'Servico prestado', valor: s.total, vencimento: s.venc }];
  if (porta === 'emitir_fatura') {
    try {
      await emitir(db, c, s.ator, {
        cliente: s.cliente,
        avulsos,
        vencimentoExpr: `date '${s.venc}'`,
      });
    } catch (e) {
      const erro = e as { code?: string; message?: string };
      return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
    }
    const fatura = await faturaPorNumero(db, c, s.numero);
    return { erro: null, tributos: await tributosDa(db, fatura), liquido: await liquidoGravado(db, fatura) };
  }
  if (porta === 'previa_de_fatura') {
    try {
      const p = await previaDeFatura(db, c, s.ator, {
        cliente: s.cliente,
        avulsos,
        vencimentoExpr: `date '${s.venc}'`,
      });
      return { erro: null, tributos: p.tributos, liquido: p.cab.liquido_previsto };
    } catch (e) {
      const erro = e as { code?: string; message?: string };
      return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
    }
  }
  //  A ESCALA VAI EXPLICITA (`toFixed(2)`), E A RAZAO E DO TIPO E NAO DO TESTE:
  // `previa_fiscal` recebe `p_total numeric` SEM typmod, entao o `base` que ela
  // devolve sai com A ESCALA QUE O CHAMADOR MANDOU -- `10000` continua `10000`.
  // A emissao grava numa coluna `numeric(14,2)` e `previa_de_fatura` soma um
  // `numeric(14,2)`, e as duas sempre dizem `10000.00`. O VALOR e o mesmo; o que
  // muda e a forma do texto, e a fixture manda a forma de dinheiro.
  try {
    const p = await previaFiscal(db, s.ator, {
      espaco: c.espaco,
      basePorTitulo: [{ vencimento: s.venc, setor_id: null, base: s.total.toFixed(2) }],
      total: s.total.toFixed(2),
      cliente: s.cliente,
    });
    return { erro: null, tributos: p.tributos, liquido: p.cab.liquido_previsto };
  } catch (e) {
    const erro = e as { code?: string; message?: string };
    return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
  }
}

/** A projecao COMPARAVEL de uma linha -- sem `parametro_id`, que a simulacao anula. */
const comparavel = (t: LinhaTributo[]) =>
  t
    .map((l) =>
      [
        l.tributo,
        l.natureza,
        l.vencimento ?? '-',
        l.setor_id ?? '-',
        l.base,
        l.aliquota,
        l.valor,
        l.recolhimento,
        l.fato_gerador,
        l.fato_gerador_regra,
        l.regime,
        l.parametro_vigencia_inicio,
        l.explicacao,
      ].join(' | '),
    )
    .sort();

const tributosDe = (t: LinhaTributo[], nome: string) => t.filter((l) => l.tributo === nome);

// ── caso 2 ──────────────────────────────────────────────────────────────────

test('caso 2: espaco SEM parametro recusa nas TRES portas com a MESMA mensagem -- e gravada a vigencia, as tres respondem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);
  const hoje = await hojeBr(db);

  //  A METADE NEGATIVA, NUM LACO SOBRE AS TRES PORTAS. A mensagem tem de ser a
  // MESMA nas tres: ela nasce numa constante so, dentro de
  // `calcular_tributos_da_fatura`, e e disso que a paridade e feita.
  const mensagens: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `${porta} deveria ter recusado`).not.toBeNull();
    expect(r.erro?.code, porta).toBe('22023');
    expect(r.erro?.message, porta).toContain('parâmetros fiscais');
    //  A DATA FORMATADA, e ela e o que prova que a guarda leu a DATA DO FATO
    // GERADOR e nao um `now()` qualquer.
    expect(r.erro?.message, porta).toContain(hoje);
    mensagens.push(r.erro?.message ?? '');
  }
  expect(new Set(mensagens).size, 'as tres portas tem de dizer a MESMA frase').toBe(1);

  //  A ANCORA POSITIVA -- sem ela o caso prova so que tudo esta quebrado.
  await semearParametros(db, c.espaco);
  const respostas: Resposta[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `${porta} deveria ter respondido`).toBeNull();
    expect(r.tributos.length, porta).toBeGreaterThan(0);
    respostas.push(r);
  }
  // E O LIQUIDO DAS DUAS PREVIAS E O MESMO -- e o mesmo da emissao.
  expect(respostas[1].liquido).toBe(respostas[2].liquido);
  expect(respostas[0].liquido).toBe(respostas[1].liquido);
});

// ── caso 3 ──────────────────────────────────────────────────────────────────

test('caso 3: parametro de vigencia FUTURA nao vale para hoje -- 22023, e com a vigencia de hoje a mesma fatura emite', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  SO A VIGENCIA FUTURA NO BANCO: `parametro_fiscal_vigente` exige
  // `vigencia_inicio <= data do fato gerador`, entao NAO HA LINHA EM VIGOR.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date + interval '10 days'`,
  });
  const erro = (await erroDe(() =>
    emitirErro(db, c, c.dono, {
      cliente,
      avulsos: [{ descricao: 'Servico', valor: 10000 }],
    }),
  )) as { code: string; message: string };
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('parâmetros fiscais');

  //  A ANCORA POSITIVA: a vigencia de hoje entra e a MESMA fatura emite. Sem
  // ela, um 22023 de qualquer outra guarda passaria por prova da vigencia.
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date` });
  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r.numero).toBe('1');
  expect(r.retencoes).toBe('615.00');
});

// ── caso 4 ──────────────────────────────────────────────────────────────────

test('caso 4: Lucro Presumido, tomador PJ -- 5 incidentes + 2 retidos, e os DOIS titulos de retencao nascem `saida` em categoria `despesa`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  A vigencia comeca no mes passado para caber a SEGUNDA, que entra hoje na
  // metade do DARF de 1% -- duas vigencias no mesmo dia colidiriam em
  // `uq_parametros_fiscais_vigencia`.
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date - interval '30 days'` });
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico prestado', valor: 10000 }],
  });
  expect(r.chaves).toBe(
    'numero,parcelas_mantidas,parcelas_neutralizadas,pro_rata,retencoes,titulos,titulos_de_retencao',
  );
  expect(r.titulos).toBe('1');
  expect(r.retencoes).toBe('615.00');
  expect(r.titulos_de_retencao).toBe('2');

  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  expect(t.filter((l) => l.natureza === 'incidente').length).toBe(5);
  expect(t.filter((l) => l.natureza === 'retido').length).toBe(2);
  expect(acha(t, 'irrf')?.valor).toBe('150.00');
  expect(acha(t, 'csrf')?.valor).toBe('465.00');

  const principais = await principaisDa(db, fatura);
  expect(principais.length).toBe(1);
  expect(principais[0].valor).toBe('10000.00');
  expect(principais[0].tipo).toBe('entrada');

  //  OS DOIS TITULOS DE RETENCAO. `tipo = 'saida'` E O CENTRO DO CASO:
  // `'despesa'` e valor do enum da CATEGORIA, e trocar um pelo outro derrubaria
  // a emissao com 22P02 sem que nada no arquivo parecesse errado.
  const ret = await retencoesDa(db, fatura);
  expect(ret.length).toBe(2);
  const [csrf, irrf] = [ret.find((x) => x.tributo === 'csrf')!, ret.find((x) => x.tributo === 'irrf')!];
  for (const x of [csrf, irrf]) {
    expect(x.tipo).toBe('saida');
    expect(x.efetivada).toBe(false);
    expect(x.data).toBe(venc);
    expect(x.categoria_tipo).toBe('despesa');
    expect(x.categoria_nome).toBe('Tributos retidos na fonte');
    expect(x.descricao).toContain('Fatura #1');
    expect(x.descricao).toContain('Padaria Central PJ');
    expect(x.descricao).toContain(venc.split('-').reverse().join('/'));
  }
  expect(irrf.valor).toBe('150.00');
  expect(csrf.valor).toBe('465.00');
  expect(csrf.darf).toBe('5952');

  //  O DARF DO IRRF, NAS DUAS METADES -- e e a DIFERENCA entre elas que e a
  // regra. O codigo 1708 e dos SERVICOS PROFISSIONAIS (RIR/2018 art. 714), que
  // retem 1,5%.
  expect(irrf.darf).toBe('1708');
  expect(irrf.darf_observacao).toBeNull();

  //  A OUTRA METADE: com `irrf_aliquota = 0.01` -- os servicos do art. 716
  // (limpeza, vigilancia, locacao de mao de obra) -- o codigo NAO e 1708, e o
  // que se grava e o NULO mais a frase. Um codigo errado nao e um palpite: e
  // uma afirmacao falsa que o 11.5 leria como verdade na hora de compensar.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date`,
    irrfAliquota: 0.01,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Limpeza predial', valor: 10000 }],
  });
  const ret2 = await retencoesDa(db, await faturaPorNumero(db, c, 2));
  const irrf2 = ret2.find((x) => x.tributo === 'irrf')!;
  const csrf2 = ret2.find((x) => x.tributo === 'csrf')!;
  expect(irrf2.valor).toBe('100.00');
  expect(irrf2.darf).toBeNull();
  expect(irrf2.darf_observacao).toBe('confirme o código do DARF com o contador');
  //  E O CSRF NAO MUDA -- o 5952 nao depende de aliquota nenhuma. Sem esta
  // linha, um `darf` nulo em TODA retencao passaria nas duas de cima.
  expect(csrf2.darf).toBe('5952');
  expect(csrf2.darf_observacao).toBeNull();
});

// ── caso 5 ──────────────────────────────────────────────────────────────────

test('caso 5: Simples Nacional -- UMA linha (`das`), zero retidos, ZERO cbs/ibs, e o titulo principal continua o bruto', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { regime: 'simples_nacional' });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico prestado', valor: 10000 }],
  });
  expect(r.retencoes).toBe('0.00');
  expect(r.titulos_de_retencao).toBe('0');

  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  expect(t.length).toBe(1);
  expect(t[0].tributo).toBe('das');
  expect(t[0].natureza).toBe('incidente');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
  //  ZERO CBS E ZERO IBS -- o art. 348 da LC 214/2025 exclui o optante do
  // ano-teste de 2026, e o ramo do Simples IGNORA as duas colunas.
  expect(tributosDe(t, 'cbs').length).toBe(0);
  expect(tributosDe(t, 'ibs').length).toBe(0);
  expect(t.filter((l) => l.natureza === 'retido').length).toBe(0);

  expect((await retencoesDa(db, fatura)).length).toBe(0);
  const principais = await principaisDa(db, fatura);
  expect(principais.length).toBe(1);
  expect(principais[0].valor).toBe('10000.00');
});

// ── caso 6 ──────────────────────────────────────────────────────────────────

test('caso 6: a dispensa dos R$ 10,00 e PELO PAGAMENTO -- 12x R$ 75 dispensa tudo, 3x R$ 300 gera TRES titulos de R$ 13,95', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  `irrf_regra_minimo = 'dispensa'` para que o IRRF siga o piso junto com o
  // CSRF: com `'acumula'` (o padrao) o IRRF abaixo do piso continua DEVIDO por
  // escolha de mercado (2.2), e o caso mediria duas regras ao mesmo tempo.
  await semearParametros(db, c.espaco, { irrfRegraMinimo: 'dispensa' });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const doze: Avulso[] = [];
  for (let i = 1; i <= 12; i += 1) {
    doze.push({ descricao: `Parcela ${i}`, valor: 75, vencimento: await dia(db, i) });
  }
  const r1 = await emitir(db, c, c.dono, { cliente, avulsos: doze });
  expect(r1.titulos).toBe('12');
  expect(r1.titulos_de_retencao).toBe('0');

  const f1 = await faturaPorNumero(db, c, 1);
  const t1 = tributosDe(await tributosDa(db, f1), 'csrf');
  expect(t1.length).toBe(12);
  for (const l of t1) {
    // 75 x 4,65% = 3,4875 -> 3,49, abaixo do piso de R$ 10,00 POR PAGAMENTO.
    expect(l.valor).toBe('3.49');
    expect(l.recolhimento).toBe('dispensado_minimo');
  }
  expect((await retencoesDa(db, f1)).length).toBe(0);

  //  A OUTRA METADE, E ELA E A REGRA: o MESMO total, em TRES pagamentos de
  // R$ 300, passa o piso e gera titulo.
  const tres: Avulso[] = [];
  for (let i = 1; i <= 3; i += 1) {
    tres.push({ descricao: `Parcela ${i}`, valor: 300, vencimento: await dia(db, 20 + i) });
  }
  const r2 = await emitir(db, c, c.dono, { cliente, avulsos: tres });
  expect(r2.titulos_de_retencao).toBe('3');

  const f2 = await faturaPorNumero(db, c, 2);
  const t2 = tributosDe(await tributosDa(db, f2), 'csrf');
  expect(t2.length).toBe(3);
  for (const l of t2) {
    expect(l.valor).toBe('13.95');
    expect(l.recolhimento).toBe('devido');
  }
  const ret2 = await retencoesDa(db, f2);
  expect(ret2.length).toBe(3);
  expect(ret2.map((x) => x.valor)).toEqual(['13.95', '13.95', '13.95']);
});

// ── caso 7 ──────────────────────────────────────────────────────────────────

test('caso 7: A MATRIZ DA PARIDADE -- tres cenarios x TRES portas, e as tres concordam em cada um', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const venc = await dia(db, 10);

  const semDoc = await clienteComDocumento(db, c.espaco, 'Condominio Sem Doc', null);
  const semDocNunca = await clienteComDocumento(db, c.espaco, 'Orgao Sem Doc', null);
  await db.query(`update public.clientes set retencao_federal = 'nunca' where id = $1`, [
    semDocNunca,
  ]);
  const comCnpj = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  (a) SEM DOCUMENTO E `automatico`: as TRES recusam, com a MESMA mensagem,
  // e a mensagem NOMEIA O CLIENTE.
  const msgs: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: semDoc,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `(a) ${porta} deveria ter recusado`).not.toBeNull();
    expect(r.erro?.code, `(a) ${porta}`).toBe('22023');
    expect(r.erro?.message, `(a) ${porta}`).toContain('Condominio Sem Doc');
    msgs.push(r.erro?.message ?? '');
  }
  expect(new Set(msgs).size, '(a) as tres tem de dizer a MESMA frase').toBe(1);

  //  (b) SEM DOCUMENTO E `nunca`: as TRES RESPONDEM, e a lista e a mesma --
  // `irrf` e `csrf` existem, com `dispensado_regime`.
  const listasB: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: semDocNunca,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `(b) ${porta} deveria ter respondido`).toBeNull();
    expect(acha(r.tributos, 'irrf')?.recolhimento, `(b) ${porta}`).toBe('dispensado_regime');
    expect(acha(r.tributos, 'csrf')?.recolhimento, `(b) ${porta}`).toBe('dispensado_regime');
    listasB.push(comparavel(r.tributos).join('\n'));
  }
  expect(new Set(listasB).size, '(b) as tres listas tem de ser IGUAIS').toBe(1);

  //  (c) COM DOCUMENTO `cnpj`: as TRES respondem com os MESMOS valores, e o
  // liquido das duas previas e o bruto menos as retencoes da emissao. E a
  // ancora positiva sem a qual (a) e verde falso.
  const liquidos: (string | null)[] = [];
  const listasC: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: comCnpj,
      total: 10000,
      venc,
      numero: 2,
    });
    expect(r.erro, `(c) ${porta} deveria ter respondido`).toBeNull();
    expect(acha(r.tributos, 'irrf')?.valor, `(c) ${porta}`).toBe('150.00');
    expect(acha(r.tributos, 'csrf')?.valor, `(c) ${porta}`).toBe('465.00');
    liquidos.push(r.liquido);
    listasC.push(comparavel(r.tributos).join('\n'));
  }
  expect(liquidos).toEqual(['9385.00', '9385.00', '9385.00']);
  expect(new Set(listasC).size, '(c) as tres listas tem de ser IGUAIS').toBe(1);
});

// ── caso 8 ──────────────────────────────────────────────────────────────────

test('caso 8: cliente SEM documento no Simples EMITE -- a ramificacao por regime reduz o bloqueio sozinha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { regime: 'simples_nacional' });
  const semDoc = await clienteComDocumento(db, c.espaco, 'Condominio Sem Doc', null);

  const r = await emitir(db, c, c.dono, {
    cliente: semDoc,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r.numero).toBe('1');

  //  A ANCORA POSITIVA: nao basta "nao levantou" -- a linha do DAS existe e tem
  // valor.
  const t = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(t.length).toBe(1);
  expect(t[0].tributo).toBe('das');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
});

// ── caso 35 ─────────────────────────────────────────────────────────────────

test('caso 35: CNPJ ALFANUMERICO e pessoa juridica e sofre retencao -- e o CNPJ so de digitos da os MESMOS valores', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);

  //  O exemplo da IN RFB 2.229/2024. Uma regua de "contar digitos" o leria como
  // PESSOA FISICA -- em silencio, com a suite inteira verde e a retencao
  // sumindo de producao.
  const alfa = await clienteComDocumento(db, c.espaco, 'Tomador Alfanumerico', {
    tipo: 'cnpj',
    documento: CNPJ_ALFANUMERICO,
  });
  const digitos = await clienteComDocumento(db, c.espaco, 'Tomador So Digitos', {
    tipo: 'cnpj',
    documento: CNPJ_VALIDO,
  });

  const r1 = await emitir(db, c, c.dono, {
    cliente: alfa,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r1.titulos_de_retencao).toBe('2');
  const t1 = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(acha(t1, 'irrf')?.valor).toBe('150.00');
  expect(acha(t1, 'irrf')?.recolhimento).toBe('devido');
  expect(acha(t1, 'csrf')?.valor).toBe('465.00');
  expect(acha(t1, 'csrf')?.recolhimento).toBe('devido');

  //  A ANCORA QUE DA SENTIDO AO CASO: o documento NAO muda a conta -- quem
  // decide e `cliente_documentos.tipo`.
  await emitir(db, c, c.dono, {
    cliente: digitos,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const t2 = await tributosDa(db, await faturaPorNumero(db, c, 2));
  expect(acha(t2, 'irrf')?.valor).toBe('150.00');
  expect(acha(t2, 'csrf')?.valor).toBe('465.00');
});

// ── caso 10 ─────────────────────────────────────────────────────────────────

test('caso 10: a aliquota e VERSIONADA -- a vigencia nova nao reescreve a fatura ja apurada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  AS DUAS VIGENCIAS SAO DE ANOS DIFERENTES, e o motivo e a REFORMA: PIS e
  // COFINS sao extintos na virada, e o COFINS de 3% vira 0%. As datas ficam
  // RELATIVAS AO RELOGIO (`current_date - 1 ano` e `current_date`) e nao
  // literais: as duas literais que a fase permite (10 e 16) prendem o caso ao
  // ano-calendario, e este aqui prova a REGRA -- a aliquota gravada e a da
  // vigencia da DATA DE EMISSAO --, que nao depende de qual ano e hoje. A
  // assercao compara a ALIQUOTA, nunca a data.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date - interval '1 year'`,
    cofinsAliquota: 0.03,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const f1 = await faturaPorNumero(db, c, 1);
  expect(acha(await tributosDa(db, f1), 'cofins')?.aliquota).toBe('0.030000');

  //  A VIGENCIA NOVA ENTRA DEPOIS DA PRIMEIRA EMISSAO -- e e assim que o caso
  // prova as duas metades de uma vez.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date`,
    cofinsAliquota: 0,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const t2 = await tributosDa(db, await faturaPorNumero(db, c, 2));
  expect(acha(t2, 'cofins')?.aliquota).toBe('0.000000');
  expect(acha(t2, 'cofins')?.valor).toBe('0.00');

  // E RELER A PRIMEIRA CONTINUA 3%: o snapshot nao se reescreve.
  expect(acha(await tributosDa(db, f1), 'cofins')?.aliquota).toBe('0.030000');
  expect(acha(await tributosDa(db, f1), 'cofins')?.valor).toBe('300.00');
});

// ── caso 12 ─────────────────────────────────────────────────────────────────

test('caso 12: CBS e IBS sao INFORMATIVOS em 2026 -- tem valor e NAO tem titulo, e os retidos devidos tem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  for (const nome of ['cbs', 'ibs']) {
    const linha = acha(t, nome);
    expect(linha, nome).toBeDefined();
    expect(linha?.recolhimento, nome).toBe('informativo');
    expect(Number(linha?.valor), nome).toBeGreaterThan(0);
  }

  const titulos = await titulosDasLinhas(db, fatura);
  for (const nome of ['cbs', 'ibs']) {
    expect(titulos.find((l) => l.tributo === nome)?.transacao_id, nome).toBeNull();
  }
  //  A ANCORA POSITIVA, na mesma prova: o que E dinheiro TEM titulo. Sem ela,
  // uma emissao que nao criasse titulo NENHUM passaria nas duas linhas acima.
  for (const nome of ['irrf', 'csrf']) {
    expect(titulos.find((l) => l.tributo === nome)?.transacao_id, nome).not.toBeNull();
  }
});

// ── caso 16 ─────────────────────────────────────────────────────────────────

test('caso 16: a previa e a emissao dao o MESMO liquido -- e a previa le pela DATA DE HOJE, nunca pelo vencimento', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  // METADE 1 -- O TESTE ESTRUTURAL DE N6.
  const previa = await previaDeFatura(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  expect(previa.cab.chaves).toBe(
    'itens,liquido_previsto,parcelas,parcelas_a_substituir,titulos,total,tributos',
  );
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  const f1 = await faturaPorNumero(db, c, 1);
  expect(previa.cab.liquido_previsto).toBe(await liquidoGravado(db, f1));
  expect(previa.cab.liquido_previsto).toBe('9385.00');

  //  METADE 2 -- A QUE TRAVA O `current_date`. Duas vigencias em ANOS
  // DIFERENTES (a virada da reforma extingue o COFINS) e um documento cujo
  // VENCIMENTO cai no ano seguinte: se a previa tivesse passado `p_vencimento`
  // ela leria a vigencia do ano que vem e diria COFINS 0%, enquanto a emissao
  // do MESMO documento no MESMO dia diria 3%. As datas sao relativas ao
  // relogio; a assercao compara a ALIQUOTA.
  const outro = await novoEspacoComDono(db, 'Acme Virada');
  const c2: Cenario = { ...c, espaco: outro.espaco, dono: outro.dono };
  const cliente2 = await clienteComDocumento(db, outro.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [outro.espaco],
  );
  c2.conta = cta[0].id;
  await semearParametros(db, outro.espaco, {
    vigenciaExpr: `date_trunc('year', current_date)`,
    cofinsAliquota: 0.03,
  });
  await semearParametros(db, outro.espaco, {
    vigenciaExpr: `date_trunc('year', current_date) + interval '1 year'`,
    cofinsAliquota: 0,
  });
  const vencAnoQueVem = await dataSql(
    db,
    `date_trunc('year', current_date) + interval '1 year' + interval '10 days'`,
  );
  const p2 = await previaDeFatura(db, c2, outro.dono, {
    cliente: cliente2,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: vencAnoQueVem }],
    vencimentoExpr: `date '${vencAnoQueVem}'`,
  });
  expect(acha(p2.tributos, 'cofins')?.aliquota).toBe('0.030000');
  await emitir(db, c2, outro.dono, {
    cliente: cliente2,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: vencAnoQueVem }],
    vencimentoExpr: `date '${vencAnoQueVem}'`,
  });
  const f2 = await faturaPorNumero(db, c2, 1);
  expect(acha(await tributosDa(db, f2), 'cofins')?.aliquota).toBe('0.030000');
});

// ── caso 21 ─────────────────────────────────────────────────────────────────

test('caso 21: o titulo de retencao de item SEM SETOR fica com `setor_id` nulo -- nao com o setor pessoal de quem emitiu', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  O EMISSOR TEM SETOR PESSOAL -- e essa e a armadilha: sem o `update`
  // corretivo dentro do laco, `trg_preencher_setor` grava o setor DELE.
  const { rows: vinculo } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.espaco_membros
      where espaco_id = $1 and usuario_id = $2`,
    [c.espaco, c.operador],
  );
  expect(vinculo[0].setor_id).toBe(c.setorA);

  await emitir(db, c, c.operador, {
    cliente,
    avulsos: [{ descricao: 'Servico avulso', valor: 10000 }],
  });
  const ret = await retencoesDa(db, await faturaPorNumero(db, c, 1));
  expect(ret.length).toBe(2);
  for (const x of ret) {
    expect(x.setor_id).toBeNull();
  }

  //  A OUTRA METADE, e ela e o que faz a de cima significar alguma coisa:
  // quando o item TEM setor, o titulo de retencao FICA COM ELE.
  const cob = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 10000, numero: 1, cliente });
  await emitir(db, c, c.operador, { cliente, cobrancas: [cob] });
  const ret2 = await retencoesDa(db, await faturaPorNumero(db, c, 2));
  expect(ret2.length).toBe(2);
  for (const x of ret2) {
    expect(x.setor_id).toBe(c.setorA);
  }
});

// ── caso 22 ─────────────────────────────────────────────────────────────────

test('caso 22: a categoria "Tributos retidos na fonte" e REAPROVEITADA -- duas emissoes, UMA categoria', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const contar = async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.categorias
        where espaco_id = $1
          and lower(btrim(nome)) = 'tributos retidos na fonte'`,
      [c.espaco],
    );
    return rows[0].n;
  };
  //  A ANCORA DE ANTES: ela NAO existia. Sem isto, "uma categoria" poderia ser
  // uma que ja estivesse la e nenhuma emissao teria criado nada.
  expect(await contar()).toBe(0);

  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  expect(await contar()).toBe(1);
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  expect(await contar()).toBe(1);

  // E OS QUATRO TITULOS APONTAM PARA ELA.
  const ret = [
    ...(await retencoesDa(db, await faturaPorNumero(db, c, 1))),
    ...(await retencoesDa(db, await faturaPorNumero(db, c, 2))),
  ];
  expect(ret.length).toBe(4);
  expect(new Set(ret.map((x) => x.categoria_nome)).size).toBe(1);
});

// ── caso 26-a/b ─────────────────────────────────────────────────────────────

test('caso 26-a/b: fatura MULTI-SETOR -- a retencao segue o TITULO, e a soma dos rateios fecha ao centavo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  DOIS SETORES NO MESMO VENCIMENTO -- o par (competencia dia 1, vencimento
  // dia 10) e o mesmo nos dois contratos.
  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 5000, numero: 1, cliente });
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 5000, numero: 2, cliente });

  const r = await emitir(db, c, c.dono, { cliente, cobrancas: [cobA, cobB] });
  expect(r.titulos).toBe('2');
  expect(r.titulos_de_retencao).toBe('4');

  const fatura = await faturaPorNumero(db, c, 1);
  expect((await principaisDa(db, fatura)).length).toBe(2);

  //  DUAS LINHAS DE `irrf` COM O MESMO VENCIMENTO E SETORES DIFERENTES -- o
  // indice unico do retido nao as recusa porque `setor_id` entra na chave.
  const irrf = tributosDe(await tributosDa(db, fatura), 'irrf');
  expect(irrf.length).toBe(2);
  expect(new Set(irrf.map((l) => l.vencimento)).size).toBe(1);
  expect(new Set(irrf.map((l) => l.setor_id)).size).toBe(2);
  expect(new Set(irrf.map((l) => l.setor_id))).toEqual(new Set([c.setorA, c.setorB]));

  //  A ANCORA EXATA, AO CENTAVO: o arredondamento acontece UMA VEZ, sobre o
  // pagamento, e os setores recebem RATEIO -- nunca um segundo calculo.
  const soma = irrf.reduce((s, l) => s + Math.round(Number(l.valor) * 100), 0);
  expect(soma).toBe(Math.round(10000 * 0.015 * 100));

  const retIrrf = (await retencoesDa(db, fatura)).filter((x) => x.tributo === 'irrf');
  expect(retIrrf.length).toBe(2);
  expect(new Set(retIrrf.map((x) => x.setor_id))).toEqual(new Set([c.setorA, c.setorB]));
});

// ── caso 27 ─────────────────────────────────────────────────────────────────

test('caso 27: Simples com `cbs_aliquota` e `ibs_aliquota` PREENCHIDAS continua com UMA linha -- aliquota preenchida nao e obrigacao criada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco, {
    regime: 'simples_nacional',
    cbsAliquota: 0.009,
    ibsAliquota: 0.001,
  });
  //  A ANCORA DA FIXTURE: as duas colunas ESTAO preenchidas. Sem isto o caso
  // mediria o mesmo que o 5 e nao provaria que o ramo as IGNORA.
  const { rows: pf } = await db.query<{ cbs: string | null; ibs: string | null }>(
    `select cbs_aliquota::text as cbs, ibs_aliquota::text as ibs
       from public.parametros_fiscais where id = $1`,
    [parametro],
  );
  expect(pf[0].cbs).toBe('0.009000');
  expect(pf[0].ibs).toBe('0.001000');

  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });

  const t = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(t.length).toBe(1);
  expect(tributosDe(t, 'cbs').length).toBe(0);
  expect(tributosDe(t, 'ibs').length).toBe(0);
  // A ANCORA POSITIVA: a linha do DAS existe, devida e com valor.
  expect(t[0].tributo).toBe('das');
  expect(t[0].recolhimento).toBe('devido');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
});

// ── caso 29 ─────────────────────────────────────────────────────────────────

test('caso 29: `previa_fiscal` e `emitir_fatura` dao o MESMO numero, linha a linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  //  `p_parametros` NULO -- a previa usa a vigencia GRAVADA, que e a mesma que
  // a emissao vai ler.
  //  A ESCALA VAI EXPLICITA: `previa_fiscal` recebe `numeric` SEM typmod e
  // devolve o `base` com a escala que o chamador mandou, enquanto a emissao
  // grava em `numeric(14,2)`. O VALOR e o mesmo nos dois; o texto so bate se a
  // fixture mandar a forma de dinheiro.
  const previa = await previaFiscal(db, c.dono, {
    espaco: c.espaco,
    basePorTitulo: [{ vencimento: venc, setor_id: null, base: '10000.00' }],
    total: '10000.00',
    cliente,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  const gravado = await tributosDa(db, await faturaPorNumero(db, c, 1));

  expect(comparavel(previa.tributos)).toEqual(comparavel(gravado));
  // A ANCORA POSITIVA: sao SETE linhas, e nao duas listas vazias iguais.
  expect(gravado.length).toBe(7);
  expect(previa.cab.liquido_previsto).toBe('9385.00');
});

// ── caso 31 ─────────────────────────────────────────────────────────────────

test('caso 31: O PISO E DO PAGAMENTO, NAO DO SETOR -- R$ 300 em dois setores retem, os mesmos R$ 300 em dois vencimentos nao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  `irrf_regra_minimo = 'dispensa'` para que as DUAS retencoes federais sigam
  // o piso: com `'acumula'` o IRRF abaixo do piso continua devido (2.2) e a
  // segunda metade mediria duas regras ao mesmo tempo.
  await semearParametros(db, c.espaco, {
    retencaoValorMinimo: 10,
    irrfRegraMinimo: 'dispensa',
  });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  METADE 1 -- DOIS SETORES DE R$ 150 NO MESMO VENCIMENTO. A soma do
  // PAGAMENTO e R$ 300 e o CSRF da R$ 13,95, acima do piso; NENHUMA das metades
  // passaria sozinha (R$ 6,98).
  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 150, numero: 1, cliente });
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 150, numero: 2, cliente });
  const r1 = await emitir(db, c, c.dono, { cliente, cobrancas: [cobA, cobB] });
  expect(r1.titulos).toBe('2');
  expect(r1.titulos_de_retencao).toBe('2');

  const f1 = await faturaPorNumero(db, c, 1);
  const csrf = tributosDe(await tributosDa(db, f1), 'csrf');
  expect(csrf.length).toBe(2);
  for (const l of csrf) {
    expect(l.recolhimento).toBe('devido');
  }
  expect(csrf.reduce((s, l) => s + Math.round(Number(l.valor) * 100), 0)).toBe(1395);
  //  O RESTO E NEGATIVO E O `+` COBRE OS DOIS CASOS: 6,98 + 6,98 = 13,96 contra
  // 13,95 do pagamento. O centavo sai do PRIMEIRO da ordem -- bases empatadas,
  // desempate por `setor_id` crescente.
  const porSetor = [...csrf].sort((a, b) => String(a.setor_id).localeCompare(String(b.setor_id)));
  expect(porSetor.map((l) => l.valor)).toEqual(['6.97', '6.98']);
  const ret1 = (await retencoesDa(db, f1)).filter((x) => x.tributo === 'csrf');
  expect(ret1.length).toBe(2);
  expect(new Set(ret1.map((x) => x.setor_id))).toEqual(new Set([c.setorA, c.setorB]));

  //  METADE 2 -- A ANCORA DO OUTRO LADO, NO MESMO `it`: os MESMOS R$ 300, em
  // DOIS PAGAMENTOS de R$ 150, ficam abaixo do piso e nao geram titulo nenhum.
  // E a DIFERENCA entre as duas metades que E a regra.
  const r2 = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [
      { descricao: 'Parcela 1', valor: 150, vencimento: await dia(db, 20) },
      { descricao: 'Parcela 2', valor: 150, vencimento: await dia(db, 40) },
    ],
  });
  expect(r2.titulos).toBe('2');
  expect(r2.titulos_de_retencao).toBe('0');

  const f2 = await faturaPorNumero(db, c, 2);
  const csrf2 = tributosDe(await tributosDa(db, f2), 'csrf');
  expect(csrf2.length).toBe(2);
  for (const l of csrf2) {
    expect(l.valor).toBe('6.98');
    expect(l.recolhimento).toBe('dispensado_minimo');
  }
  expect((await retencoesDa(db, f2)).length).toBe(0);
});

// ── caso 32 ─────────────────────────────────────────────────────────────────

test('caso 32: a ficha aparece INTEIRA para quem tem `faturar` e nao tem `parametrizar_fiscal` -- e ele continua sem ler `parametros_fiscais`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const vigencia = await dataSql(db, `date_trunc('month', current_date)`);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  `c.operador` tem `faturar` e NAO tem `parametrizar_fiscal`.
  await emitir(db, c, c.operador, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const fatura = await faturaPorNumero(db, c, 1);

  const linhas = await comoUsuario(db, c.operador, async () => {
    const { rows } = await db.query<{
      tributo: string;
      regime: string;
      vig: string;
      explicacao: string;
    }>(
      `select ft.tributo::text as tributo, ft.regime::text as regime,
              ft.parametro_vigencia_inicio::text as vig, ft.explicacao as explicacao
         from public.fatura_tributos ft
        where ft.fatura_id = $1
        order by ft.tributo`,
      [fatura],
    );
    return rows;
  });
  //  A FICHA INTEIRA -- as SETE linhas, com o SNAPSHOT preenchido em TODAS.
  // Ancora no CONTEUDO, nunca em "nao e nulo".
  expect(linhas.length).toBe(7);
  for (const l of linhas) {
    expect(l.regime).toBe('lucro_presumido');
    expect(l.vig).toBe(vigencia);
    expect(l.explicacao.length).toBeGreaterThan(0);
  }
  expect(linhas.find((l) => l.tributo === 'iss')?.explicacao).toContain('Sao Paulo');

  //  A ANCORA OPOSTA, OBRIGATORIA: o MESMO usuario le ZERO linhas de
  // `parametros_fiscais`. A policy continua fechada e este caso nao a afrouxou.
  const { rows: pf } = await comoUsuario(db, c.operador, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.parametros_fiscais where espaco_id = $1`,
      [c.espaco],
    ),
  );
  expect(pf[0].n).toBe(0);
});

// ── caso 33 ─────────────────────────────────────────────────────────────────

test('caso 33: `dispensado_regime` x LINHA NENHUMA -- a PF e o "nunca reter" tem linha com valor; o Simples nao tem linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date - interval '30 days'` });

  const pf = await clienteComDocumento(db, c.espaco, 'Pessoa Fisica', { tipo: 'cpf' });
  const pjNunca = await clienteComDocumento(db, c.espaco, 'PJ Que Nao Retem', { tipo: 'cnpj' });
  await db.query(`update public.clientes set retencao_federal = 'nunca' where id = $1`, [pjNunca]);

  //  (a) TOMADOR PESSOA FISICA, politica `automatico`: a Lei 10.833 art. 30
  // alcanca PJ->PJ, entao NAO ha retencao -- mas HA LINHA, com o numero e o
  // motivo. A regua e uma frase: a linha existe quando existe NUMERO.
  const rA = await emitir(db, c, c.dono, {
    cliente: pf,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(rA.retencoes).toBe('0.00');
  expect(rA.titulos_de_retencao).toBe('0');
  const fA = await faturaPorNumero(db, c, 1);
  const tA = await tributosDa(db, fA);
  for (const nome of ['irrf', 'csrf']) {
    expect(acha(tA, nome)?.recolhimento, nome).toBe('dispensado_regime');
    expect(Number(acha(tA, nome)?.valor), nome).toBeGreaterThan(0);
  }
  expect(
    (await titulosDasLinhas(db, fA)).filter((l) => l.transacao_id !== null).length,
  ).toBe(0);
  expect(acha(tA, 'irrf')?.explicacao).toContain('pessoa física');
  expect((await principaisDa(db, fA))[0].valor).toBe('10000.00');

  //  (b) TOMADOR PJ com `retencao_federal = 'nunca'`: o cadastro JA DECIDIU, e
  // a explicacao diz isso.
  const rB = await emitir(db, c, c.dono, {
    cliente: pjNunca,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(rB.retencoes).toBe('0.00');
  const tB = await tributosDa(db, await faturaPorNumero(db, c, 2));
  for (const nome of ['irrf', 'csrf']) {
    expect(acha(tB, nome)?.recolhimento, nome).toBe('dispensado_regime');
    expect(Number(acha(tB, nome)?.valor), nome).toBeGreaterThan(0);
  }
  expect(acha(tB, 'irrf')?.explicacao).toContain('cadastro do cliente');

  //  (c) O MESMO ESPACO NO SIMPLES: aqui NAO HA LINHA NENHUMA de `irrf` nem de
  // `csrf` -- e a diferenca entre (a)/(b) e (c) que e a regra. Um zero
  // inventado no Simples seria numero que a IN RFB 765/2007 nao autoriza.
  await semearParametros(db, c.espaco, {
    regime: 'simples_nacional',
    vigenciaExpr: `current_date`,
  });
  const pjCnpj = await clienteComDocumento(db, c.espaco, 'PJ Normal', {
    tipo: 'cnpj',
    documento: CNPJ_ALFANUMERICO,
  });
  await emitir(db, c, c.dono, {
    cliente: pjCnpj,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const tC = await tributosDa(db, await faturaPorNumero(db, c, 3));
  expect(tributosDe(tC, 'irrf').length).toBe(0);
  expect(tributosDe(tC, 'csrf').length).toBe(0);
  expect(tC.length).toBe(1);
  expect(tC[0].tributo).toBe('das');
});

// ── caso 34 ─────────────────────────────────────────────────────────────────

test('caso 34: o gestor setorial le o quadro fiscal INTEIRO da fatura do setor dele -- inclusive os INCIDENTES de setor nulo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  O gestor: NAO-DONO, SEM escopo tudo, alcance SO do setor A. Ele NAO emite
  // nenhuma das duas faturas -- as duas sao emitidas pelo dono.
  //  `ver_faturamento` E A PORTA DE LEITURA DESDE A 0071: `fatura_tributos`
  // delega a fatura, e `faturas_select` ganhou a perna do verbo. Sem ele o
  // gestor leria ZERO linha e o recorte por setor que este caso prova ficaria
  // mascarado. O conserto e dar o verbo ao cargo, nunca afrouxar a policy.
  const gestor = await usuarioComCargo(
    db,
    c,
    'Gestor do setor A',
    'setor',
    'lancar,anexar_nota,editar_proprio,faturar,ver_faturamento',
    c.setorA,
  );

  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 10000, numero: 1, cliente });
  await emitir(db, c, c.dono, { cliente, cobrancas: [cobA] });
  const faturaA = await faturaPorNumero(db, c, 1);

  const linhas = await comoUsuario(db, gestor, async () => {
    const { rows } = await db.query<{
      tributo: string;
      natureza: string;
      setor_id: string | null;
      valor: string;
      regime: string;
      explicacao: string;
    }>(
      `select ft.tributo::text as tributo, ft.natureza as natureza,
              ft.setor_id as setor_id, ft.valor::text as valor,
              ft.regime::text as regime, ft.explicacao as explicacao
         from public.fatura_tributos ft
        where ft.fatura_id = $1
        order by ft.natureza, ft.tributo`,
      [faturaA],
    );
    return rows;
  });

  // (a) A LINHA RETIDA DO SETOR DELE, com ancora POSITIVA no valor.
  const irrf = linhas.find((l) => l.tributo === 'irrf');
  expect(irrf?.natureza).toBe('retido');
  expect(irrf?.setor_id).toBe(c.setorA);
  expect(irrf?.valor).toBe('150.00');

  //  (b) E AS CINCO INCIDENTES DE `setor_id` NULO. E esta metade que um
  // `setor_id in (select meus_setores())` mataria -- e ela some EM SILENCIO,
  // porque `select` sob RLS FILTRA.
  const incidentes = linhas.filter((l) => l.natureza === 'incidente');
  expect(incidentes.length).toBe(5);
  expect(incidentes.map((l) => l.tributo).sort()).toEqual(['cbs', 'cofins', 'ibs', 'iss', 'pis']);
  for (const l of incidentes) {
    expect(l.setor_id).toBeNull();
    expect(l.regime).toBe('lucro_presumido');
    expect(l.explicacao.length).toBeGreaterThan(0);
  }

  //  A ANCORA OPOSTA, OBRIGATORIA: a fatura do setor B, emitida por terceiro,
  // devolve ZERO linhas. O recorte continua existindo e nao virou `using
  // (true)`.
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 10000, numero: 2, cliente });
  await emitir(db, c, c.dono, { cliente, cobrancas: [cobB] });
  const faturaB = await faturaPorNumero(db, c, 2);
  const { rows: nada } = await comoUsuario(db, gestor, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
      [faturaB],
    ),
  );
  expect(nada[0].n).toBe(0);
  //  E A ANCORA DE QUE A FATURA B EXISTE E TEM APURACAO -- lida pelo dono.
  const { rows: existe } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
    [faturaB],
  );
  expect(existe[0].n).toBe(7);
});


// ── caso 40 (fora da spec -- achado na revisao da T5) ───────────────────────

test('caso 40: a base por titulo e a soma dos itens JA ARREDONDADOS -- previa e emissao nao divergem por sub-centavo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const v1 = await dia(db, 10);
  const v2 = await dia(db, 40);

  //  DOIS GRUPOS DE SUB-CENTAVO CUJOS ERROS SE CANCELAM NO TOTAL, e e por isso
  // que este caso existe: `montar_linhas_de_fatura` NAO arredonda o avulso
  // (0060:993, ao contrario do pro rata em 959), entao a emissao soma valores
  // JA arredondados pela coluna `fatura_itens.valor numeric(14,2)` e a previa
  // somaria os crus.
  //   Grupo 1 (venc. v1): 1000,005 + 1000,005
  //     item a item -> 1000,01 + 1000,01 = 2000,02
  //     somando cru -> round(2000,010)   = 2000,01      erro +0,01
  //   Grupo 2 (venc. v2): 1000,004 + 1000,004
  //     item a item -> 1000,00 + 1000,00 = 2000,00
  //     somando cru -> round(2000,008)   = 2000,01      erro -0,01
  //   NO TOTAL os dois se cancelam -- 4000,02 pelos dois caminhos --, entao a
  // conferencia do passo 7 (55000) PASSA e a divergencia por grupo fica MUDA.
  // E divergencia de BASE, que e a base da retencao: a tela prometeria um
  // liquido e o caixa entregaria outro.
  const avulsos = [
    { descricao: 'A1', valor: 1000.005, vencimento: v1 },
    { descricao: 'A2', valor: 1000.005, vencimento: v1 },
    { descricao: 'B1', valor: 1000.004, vencimento: v2 },
    { descricao: 'B2', valor: 1000.004, vencimento: v2 },
  ];

  const previa = await previaDeFatura(db, c, c.dono, {
    cliente,
    avulsos,
    vencimentoExpr: `date '${v1}'`,
  });
  await emitir(db, c, c.dono, { cliente, avulsos, vencimentoExpr: `date '${v1}'` });
  const fatura = await faturaPorNumero(db, c, 1);
  const gravado = await tributosDa(db, fatura);

  //  A ANCORA DE QUE A ARMADILHA ESTA ARMADA -- sem ela o caso passaria sobre
  // um arranjo em que os dois caminhos coincidem por acaso.
  const { rows: grupos } = await db.query<{ venc: string; base: string }>(
    `select fi.vencimento::text as venc, sum(fi.valor)::text as base
       from public.fatura_itens fi where fi.fatura_id = $1
      group by fi.vencimento order by fi.vencimento`,
    [fatura],
  );
  expect(grupos.map((g) => g.base)).toEqual(['2000.02', '2000.00']);
  const { rows: tot } = await db.query<{ t: string }>(
    `select total::text as t from public.faturas where id = $1`,
    [fatura],
  );
  // O TOTAL BATE: a conferencia do passo 7 nao tem o que reclamar.
  expect(tot[0].t).toBe('4000.02');

  //  E AS DUAS PORTAS CONCORDAM LINHA A LINHA, inclusive na BASE de cada
  // vencimento. Sem o `round` de dentro, a previa diria 2000,01 nos DOIS.
  expect(comparavel(previa.tributos)).toEqual(comparavel(gravado));
  const csrfPrevia = tributosDe(previa.tributos, 'csrf').sort((a, b) =>
    String(a.vencimento).localeCompare(String(b.vencimento)),
  );
  expect(csrfPrevia.map((l) => l.base)).toEqual(['2000.02', '2000.00']);
  expect(previa.cab.liquido_previsto).toBe(await liquidoGravado(db, fatura));
});

// ── casos 13, 14, 15 e 25 -- as DUAS RPCs que a T6 republica ────────────────

/** `cancelar_fatura` -- devolve quantas cobrancas voltaram ao plano. */
async function cancelar(
  db: PGlite,
  ator: string,
  fatura: string,
  motivo = 'erro de digitacao',
): Promise<string> {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ n: string }>(
      `select public.cancelar_fatura($1, $2)::text as n`,
      [fatura, motivo],
    );
    return rows[0].n;
  });
}

/** O void como ERRO -- para a guarda 10 (caso 25). */
function cancelarErro(
  db: PGlite,
  ator: string,
  fatura: string,
  motivo = 'erro de digitacao',
): Promise<unknown> {
  return comoUsuario(db, ator, () =>
    db.query(`select public.cancelar_fatura($1, $2)`, [fatura, motivo]),
  );
}

/** O retorno de `emitir_credito_de_fatura`, TODO EM TEXTO. */
type RetornoCredito = {
  numero: string;
  efeito: string;
  saldo_do_titulo: string | null;
  saldo_da_fatura: string;
  retencoes_mantidas: string;
  chaves: string;
};

async function creditar(
  db: PGlite,
  ator: string,
  o: { fatura: string; titulo?: string | null; valor: number; motivo?: string },
): Promise<RetornoCredito> {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<RetornoCredito>(
      `select r ->> 'numero'             as numero,
              r ->> 'efeito'             as efeito,
              r ->> 'saldo_do_titulo'    as saldo_do_titulo,
              r ->> 'saldo_da_fatura'    as saldo_da_fatura,
              r ->> 'retencoes_mantidas' as retencoes_mantidas,
              (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k) as chaves
         from (select public.emitir_credito_de_fatura($1, $2, $3::numeric, $4) as r) x`,
      [o.fatura, o.titulo ?? null, o.valor, o.motivo ?? 'devolucao parcial'],
    );
    return rows[0];
  });
}

type LinhaGeracao = {
  tributo: string;
  natureza: string;
  valor: string;
  base: string;
  recolhimento: string;
  retido_a_maior: string;
  transacao_id: string | null;
  explicacao: string;
};

/** As linhas de UMA geracao, com as duas colunas que so a T6 mexe. */
async function linhasDaGeracao(
  db: PGlite,
  fatura: string,
  geracao: number,
): Promise<LinhaGeracao[]> {
  const { rows } = await db.query<LinhaGeracao>(
    `select ft.tributo::text as tributo, ft.natureza as natureza,
            ft.valor::text as valor, ft.base::text as base,
            ft.recolhimento as recolhimento,
            ft.retido_a_maior::text as retido_a_maior,
            ft.transacao_id as transacao_id, ft.explicacao as explicacao
       from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.geracao = $2
      order by ft.natureza, ft.tributo, ft.vencimento, ft.setor_id`,
    [fatura, geracao],
  );
  return rows;
}

/** `count(*)` e `max(geracao)` da apuracao inteira -- a ancora do caso 13. */
async function totaisDaApuracao(
  db: PGlite,
  fatura: string,
): Promise<{ linhas: string; max_geracao: string | null }> {
  const { rows } = await db.query<{ linhas: string; max_geracao: string | null }>(
    `select count(*)::text as linhas, max(geracao)::text as max_geracao
       from public.fatura_tributos where fatura_id = $1`,
    [fatura],
  );
  return rows[0];
}

/** O titulo PRINCIPAL da fatura -- o alvo da nota de credito. */
async function principalDa(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select distinct fi.transacao_id as id from public.fatura_itens fi
      where fi.fatura_id = $1 and fi.transacao_id is not null`,
    [fatura],
  );
  return rows[0].id;
}

/** A SOMA das saidas de retencao da fatura -- a ancora do dano do caso 15. */
async function somaDasRetencoes(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ s: string }>(
    `select coalesce(sum(t.valor), 0)::text as s
       from public.transacoes t
      where t.origem_metadata ->> 'fonte'     = 'retencao_fatura'
        and t.origem_metadata ->> 'fatura_id' = $1`,
    [fatura],
  );
  return rows[0].s;
}

/** Soma de dinheiro em CENTAVOS INTEIROS -- `float` diverge com dado comum. */
const somaBr = (xs: string[]) =>
  (Math.round(xs.reduce((s, v) => s + Math.round(Number(v) * 100), 0)) / 100).toFixed(2);

// ── caso 13 ─────────────────────────────────────────────────────────────────

test('caso 13: `cancelar_fatura` APAGA os titulos de retencao e PRESERVA a apuracao inteira', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  const fatura = await faturaPorNumero(db, c, 1);

  //  ANTES -- E ELA E OBRIGATORIA: sem estas quatro linhas o caso anula uma
  // fatura que NUNCA TEVE TITULO DE RETENCAO e passa por vacuidade.
  const antes = await linhasDaGeracao(db, fatura, 1);
  const retidasAntes = antes.filter((l) => l.natureza === 'retido');
  expect(retidasAntes.length).toBe(2);
  for (const l of retidasAntes) expect(l.transacao_id).not.toBeNull();
  expect((await retencoesDa(db, fatura)).length).toBe(2);
  const totaisAntes = await totaisDaApuracao(db, fatura);
  expect(totaisAntes.linhas).toBe('7');
  expect(totaisAntes.max_geracao).toBe('1');

  await cancelar(db, c.dono, fatura);

  // A DESPESA FANTASMA NAO FICA -- e o que esta tarefa existe para impedir.
  expect((await retencoesDa(db, fatura)).length).toBe(0);

  //  E A APURACAO FICA, INALTERADA E SEM MARCA DE CANCELAMENTO (4.10.2): e
  // historia fiscal, e o 11.5 vai precisar dela para explicar por que um valor
  // destacado nao virou DARF.
  const totaisDepois = await totaisDaApuracao(db, fatura);
  expect(totaisDepois.linhas).toBe(totaisAntes.linhas);
  expect(totaisDepois.max_geracao).toBe(totaisAntes.max_geracao);
  const retidasDepois = (await linhasDaGeracao(db, fatura, 1)).filter(
    (l) => l.natureza === 'retido',
  );
  expect(retidasDepois.length).toBe(2);
  //  `transacao_id is null` em TODAS: e o `on delete set null` do 4.7, e e a
  // prova de que o `delete` alcancou ESTES titulos -- nao a de que ele nao
  // tinha o que alcancar.
  for (const l of retidasDepois) expect(l.transacao_id).toBeNull();
  // ANCORA POSITIVA: os VALORES da apuracao continuam os mesmos.
  expect(retidasDepois.map((l) => l.valor).sort()).toEqual(['150.00', '465.00']);

  const { rows: st } = await db.query<{ s: string }>(
    `select status::text as s from public.faturas where id = $1`,
    [fatura],
  );
  expect(st[0].s).toBe('cancelada');
});

// ── caso 14 ─────────────────────────────────────────────────────────────────

test('caso 14: nota de credito de 50% REAPURA com os titulos PENDENTES -- geracao 2, dois titulos NOVOS e `retido_a_maior` ZERO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  const fatura = await faturaPorNumero(db, c, 1);
  const principal = await principalDa(db, fatura);
  const idsAntes = (await retencoesDa(db, fatura)).map((r) => r.id).sort();
  expect(idsAntes.length).toBe(2);

  const r = await creditar(db, c.dono, { fatura, titulo: principal, valor: 5000 });
  expect(r.chaves).toBe(
    'efeito,numero,retencoes_mantidas,saldo_da_fatura,saldo_do_titulo',
  );
  expect(r.efeito).toBe('titulo_reduzido');
  //  NADA FOI RECOLHIDO, logo nada foi mantido -- e a metade que separa este
  // caso do 15.
  expect(r.retencoes_mantidas).toBe('0');

  const g2 = await linhasDaGeracao(db, fatura, 2);
  expect(g2.length).toBeGreaterThan(0);
  expect(g2.find((l) => l.tributo === 'irrf')?.valor).toBe('75.00');
  expect(g2.find((l) => l.tributo === 'csrf')?.valor).toBe('232.50');
  // A BASE REDUZIDA e o que a reapuracao enxerga.
  expect(g2.find((l) => l.tributo === 'irrf')?.base).toBe('5000.00');
  // E `retido_a_maior = 0` em TODAS as linhas da geracao 2.
  for (const l of g2) expect(l.retido_a_maior).toBe('0.00');

  //  A GERACAO 1 CONTINUA NO BANCO -- `fatura_tributos` e append-only por
  // geracao (4.6), e a ficha antiga tem de continuar explicavel.
  const g1 = await linhasDaGeracao(db, fatura, 1);
  expect(g1.find((l) => l.tributo === 'irrf')?.valor).toBe('150.00');

  //  OS TITULOS ANTIGOS SUMIRAM E HA DOIS NOVOS -- `delete` + `insert`, nunca
  // `update`: editar um lancamento que o operador ja pode ter conciliado nao
  // deixa rastro, e substitui-lo deixa.
  const depois = await retencoesDa(db, fatura);
  expect(depois.length).toBe(2);
  expect(depois.map((x) => x.id).sort()).not.toEqual(idsAntes);
  expect(depois.every((x) => x.geracao === '2')).toBe(true);
  expect(depois.map((x) => x.valor).sort()).toEqual(['232.50', '75.00']);
});

// ── caso 14-b (o achado da revisao da T6) ───────────────────────────────────

test('caso 14-b: nota de credito INTEGRAL nao cria titulo de retencao de R$ 0,00 -- a linha da apuracao fica, o lancamento nao nasce', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  `irrf_regra_minimo` fica no DEFAULT da coluna (`acumula`), que e o que
  // torna o caminho alcancavel: com `dispensa`, a linha de base zero viraria
  // `dispensado_minimo` e o `where` do laco ja a deixaria de fora por outro
  // motivo -- o caso passaria sem exercitar a condicao que ele existe para
  // provar.
  await semearParametros(db, c.espaco, { csrfAliquota: null });
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  const fatura = await faturaPorNumero(db, c, 1);
  const principal = await principalDa(db, fatura);

  //  A ANCORA DE QUE A ARMADILHA ESTA ARMADA: a geracao 1 tem UM titulo de
  // retencao de verdade. Sem ela o caso creditaria uma fatura que nunca reteve
  // nada e passaria por vacuidade.
  const retAntes = await retencoesDa(db, fatura);
  expect(retAntes.length).toBe(1);
  expect(retAntes[0].valor).toBe('150.00');

  //  O CREDITO INTEGRAL -- os R$ 10.000 inteiros. Efeito `titulo_removido`, e a
  // base do grupo vai a `greatest(10000 - 10000, 0) = 0`.
  const r = await creditar(db, c.dono, {
    fatura,
    titulo: principal,
    valor: 10000,
    motivo: 'servico nao prestado',
  });
  expect(r.efeito).toBe('titulo_removido');
  expect(r.retencoes_mantidas).toBe('0');

  //  A ANCORA POSITIVA, E ELA E O CENTRO DO CASO: a linha da apuracao da
  // geracao 2 FICA. Com base zero, `calcular_tributos_da_fatura` compara
  // `0 <= retencao_valor_minimo` e, com `irrf_regra_minimo = 'acumula'`,
  // escolhe `recolhimento = 'devido'` -- valor ZERO e devido. A linha e
  // historia fiscal: e ela que explica que o IRRF foi apurado e nao virou DARF.
  // O `check fatura_tributos_dispensa_sem_titulo` aceita `devido` com
  // `transacao_id` nulo.
  const g2 = await linhasDaGeracao(db, fatura, 2);
  const irrf2 = g2.find((l) => l.tributo === 'irrf');
  expect(irrf2?.valor).toBe('0.00');
  expect(irrf2?.base).toBe('0.00');
  expect(irrf2?.recolhimento).toBe('devido');
  expect(irrf2?.transacao_id).toBeNull();

  //  E O LANCAMENTO NAO NASCE. Sem o `and ft.valor > 0` do laco, uma
  // `transacao` de R$ 0,00 apareceria em Lancamentos, pendente e com carimbo de
  // DARF -- `transacoes.valor` e `check (valor >= 0)`, entao nao ha erro
  // nenhum: a despesa fantasma simplesmente aparece.
  const retDepois = await retencoesDa(db, fatura);
  expect(retDepois.length).toBe(0);
  expect(await somaDasRetencoes(db, fatura)).toBe('0');

  //  E A GERACAO 1 CONTINUA EXPLICAVEL -- append-only por geracao (4.6).
  const g1 = await linhasDaGeracao(db, fatura, 1);
  expect(g1.find((l) => l.tributo === 'irrf')?.valor).toBe('150.00');
});

// ── caso 15 ─────────────────────────────────────────────────────────────────

test('caso 15: nota de credito com a retencao JA EFETIVADA -- o titulo NAO e tocado e a diferenca vira `retido_a_maior`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  SO IRRF: sem CSRF a fatura tem UM titulo de retencao, e e isso que torna
  // a ancora do dano legivel -- "1 transacao de retencao, e nao 2".
  await semearParametros(db, c.espaco, { csrfAliquota: null });
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  const fatura = await faturaPorNumero(db, c, 1);
  const principal = await principalDa(db, fatura);

  const retAntes = await retencoesDa(db, fatura);
  expect(retAntes.length).toBe(1);
  expect(retAntes[0].tributo).toBe('irrf');
  expect(retAntes[0].valor).toBe('150.00');
  const tituloRetencao = retAntes[0].id;
  //  O DARF FOI PAGO: e este fato que a regra de 4.10.2.2 governa.
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tituloRetencao]);

  const r = await creditar(db, c.dono, { fatura, titulo: principal, valor: 5000 });
  expect(r.retencoes_mantidas).toBe('1');

  //  (a) O TITULO CONTINUA INTACTO -- valor, estado e o MESMO id. "Nao sumiu"
  // nao bastaria: um `delete` + `insert` do mesmo valor passaria.
  const retDepois = await retencoesDa(db, fatura);
  expect(retDepois.length).toBe(1);
  expect(retDepois[0].id).toBe(tituloRetencao);
  expect(retDepois[0].valor).toBe('150.00');
  expect(retDepois[0].efetivada).toBe(true);

  //  (b) A DIFERENCA EXISTE E E NOMEAVEL.
  const g2 = await linhasDaGeracao(db, fatura, 2);
  const irrf2 = g2.find((l) => l.tributo === 'irrf');
  expect(irrf2?.valor).toBe('150.00');
  expect(irrf2?.recolhimento).toBe('devido');
  expect(irrf2?.retido_a_maior).toBe('75.00');
  expect(irrf2?.transacao_id).toBe(tituloRetencao);
  //  E A `explicacao` E OUTRA: a frase padrao poria "sobre R$ 5.000,00" ao lado
  // de um valor de R$ 150,00 e a ficha pareceria errada.
  expect(irrf2?.explicacao).toBe(
    'IRRF 1,50% sobre R$ 5.000,00 (RIR/2018 art. 714) — R$ 150,00 já retidos e ' +
      'recolhidos sobre a base anterior; R$ 75,00 recolhidos a maior após a nota ' +
      'de crédito, crédito a compensar na apuração',
  );

  //  A ANCORA DO DANO: nenhum SEGUNDO titulo de R$ 75 nasceu -- seriam R$ 225
  // saindo por um imposto de R$ 150.
  expect(await somaDasRetencoes(db, fatura)).toBe('150.00');

  //  E O QUE `liquidoPrevisto` DEDUZ SAO OS 150, nao os 75: o cliente reteve
  // 150 e sao 150 que nao entram nesta fatura. O credito dos 75 e da apuracao
  // do prestador (divida 219).
  expect(
    somaBr(
      g2
        .filter((l) => l.natureza === 'retido' && l.recolhimento === 'devido')
        .map((l) => l.valor),
    ),
  ).toBe('150.00');
});

// ── caso 25 ─────────────────────────────────────────────────────────────────

test('caso 25: cancelar fatura com RETENCAO JA EFETIVADA e RECUSADO -- 55000, e nada se moveu', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  const fatura = await faturaPorNumero(db, c, 1);

  const ret = await retencoesDa(db, fatura);
  expect(ret.length).toBe(2);
  //  SO A RETENCAO E BAIXADA -- o PRINCIPAL continua pendente, e e por isso que
  // a guarda 6 da 0060 (que so olha `fatura_itens`) passaria batido. A baixa do
  // titulo de retencao e INDEPENDENTE da do principal (divida 218).
  const pago = ret.find((x) => x.tributo === 'irrf')!;
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [pago.id]);

  const e = await erroDe(() => cancelarErro(db, c.dono, fatura));
  //  55000 E NAO 42501: nao e falta de alcada, e um FATO DO MUNDO que o void
  // nao alcanca.
  expect(e.code).toBe('55000');
  expect(e.message).toContain('retenção já paga');

  //  AS ANCORAS POSITIVAS, DEPOIS DA TENTATIVA. Sem a releitura, um
  // `cancelar_fatura` que falhasse por QUALQUER outro motivo passaria igual.
  const { rows: st } = await db.query<{ s: string }>(
    `select status::text as s from public.faturas where id = $1`,
    [fatura],
  );
  expect(st[0].s).toBe('emitida');
  const retDepois = await retencoesDa(db, fatura);
  expect(retDepois.length).toBe(2);
  expect(retDepois.filter((x) => x.efetivada).length).toBe(1);
  const principais = await db.query<{ v: string }>(
    `select t.valor::text as v from public.transacoes t
      join public.fatura_itens fi on fi.transacao_id = t.id
     where fi.fatura_id = $1`,
    [fatura],
  );
  expect(principais.rows[0].v).toBe('10000.00');
  expect((await totaisDaApuracao(db, fatura)).linhas).toBe('7');
});

// ── A SONDA DE REAPLICACAO DA 0060 (risco R1) -- e ela NAO e um dos 40 casos ─

/**
 * 🔴 O MAIOR RISCO DECLARADO DA FASE, exercitado: alguem reaplica a `0060`
 * DEPOIS da `0062` e as QUATRO RPCs voltam a versao SEM TRIBUTO -- o Volt volta
 * a criar titulos pelo bruto, sem erro, sem log, e com o numero da fatura
 * continuando plausivel. A assercao 6 do Bloco M existe para detectar isso na
 * reaplicacao seguinte da `0062`, e este `it` prova que ela TEM O QUE detectar.
 *
 * AS DUAS METADES SAO OBRIGATORIAS: sem a de cima, um `false` nas quatro
 * provaria so que a consulta esta errada.
 *
 * ⚠️ O `slice` NAO E ATALHO, E ELE FOI MEDIDO (09/09). A `0060` reaplicada
 * INTEIRA aborta no proprio Bloco K dela -- `0060: o enum permissao_cargo tem
 * 15 valores, esperava 13 -- a 0059 rodou?`, o preco da assercao exata que o
 * plano manda NAO consertar --, e como o `exec` do PGlite roda o arquivo numa
 * TRANSACAO IMPLICITA o `create or replace` das quatro rola atras junto: a
 * metade "depois" viria `true` e nao provaria nada. Em producao a aplicacao e
 * INSTRUCAO POR INSTRUCAO (CLAUDE.md), entao as quatro JA TERIAM REGREDIDO
 * quando aquela assercao levantasse -- que e exatamente o cenario R1. Cortar o
 * bloco de auto-verificacao e o que reproduz a producao aqui.
 *
 * ⚠️ Este `it` deixa o banco com as RPCs da `0060` e por isso vive NO FIM do
 * arquivo. Se a suite for reordenada, ele e o primeiro suspeito.
 */
test('sonda R1: reaplicar a 0060 DEPOIS da 0062 apaga o marcador das QUATRO -- e e isso que a assercao 6 pega', async () => {
  //  EPOCA 62 (fase Suporte, T2): este caso REAPLICA a 0062/0060 sobre o banco.
  // Com a 0063 no disco a assercao 3 da 0062 (15 verbos) aborta, e com a 0064 o
  // `create or replace` de sete tipos criaria sobrecarga ao lado da
  // `emitir_fatura` de nove. A garantia de HOJE e da migration-0064.
  const db = await bancoComMigrationsReais(62);
  const marcadores = async () => {
    const { rows } = await db.query<{ nome: string; tem: boolean }>(
      `select p.proname as nome,
              pg_catalog.pg_get_functiondef(p.oid) like '%-- 0062 %' as tem
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('cancelar_fatura', 'emitir_credito_de_fatura',
                            'emitir_fatura', 'previa_de_fatura')
        order by p.proname`,
    );
    return rows;
  };

  const antes = await marcadores();
  expect(antes.map((r) => r.nome)).toEqual([
    'cancelar_fatura',
    'emitir_credito_de_fatura',
    'emitir_fatura',
    'previa_de_fatura',
  ]);
  expect(antes.map((r) => r.tem)).toEqual([true, true, true, true]);

  const zero60 = migrationsReais().find((m) => m.arquivo.startsWith('0060'))!;
  const corte = zero60.sql.indexOf('-- === Bloco K: auto-verificacao');
  expect(corte).toBeGreaterThan(0);
  await db.exec(zero60.sql.slice(0, corte));

  const depois = await marcadores();
  expect(depois.map((r) => r.tem)).toEqual([false, false, false, false]);
});
