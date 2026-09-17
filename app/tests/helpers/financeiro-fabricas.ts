import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { criarUsuario } from './pglite-rls';

/**
 * As fabricas da fase Contas (setor 12), num lugar so.
 *
 * 🔴 NAO E UM `.spec.ts` DE PROPOSITO: importar de um spec registra os `test()`
 * dele de novo na suite que importa (ver o cabecalho de
 * `migration-0064.spec.ts`). Este arquivo tem zero `test()`.
 *
 * Elas escrevem como SUPERUSUARIO, e isso e deliberado: `titulo_baixas`,
 * `conciliacoes` e `fatura_de_cartao` sao SELADAS para `authenticated`, e o
 * dono da tabela passa por cima da RLS -- e assim que se semeia o cenario que
 * a policy vai ser obrigada a recortar.
 */

export interface EspacoSemeado {
  espaco: string;
  dono: string;
  conta: string;
}

/** Espaco de EMPRESA (nunca pessoal) com dono e uma conta de banco. */
export async function espacoDeEmpresa(db: PGlite, nome: string): Promise<EspacoSemeado> {
  const dono = await criarUsuario(db, {
    email: `dono-${randomUUID().slice(0, 8)}@fase12.local`,
  });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco', 'banco', 0) returning id`,
    [esp[0].id],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id };
}

export interface CenarioDeTitulo extends EspacoSemeado {
  titulo: string;
}

/** Um titulo a receber, pendente, no espaco dado. `valor` e o valor de FACE. */
export async function semearTituloEm(
  db: PGlite,
  e: EspacoSemeado,
  valor: number,
): Promise<CenarioDeTitulo> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, 'entrada', 'Mensalidade', date '2026-09-30', false, $4)
     returning id`,
    [e.espaco, e.conta, valor, e.dono],
  );
  return { ...e, titulo: rows[0].id };
}

/**
 * Dois espacos distintos, com uma baixa gravada no PRIMEIRO. E o cenario do
 * teste de vazamento: o dono do A tem de ver a linha, o do B tem de ver zero.
 */
export async function semearDoisEspacosComBaixa(
  db: PGlite,
  nomeA = 'Acme 067',
  nomeB = 'Beta 067',
): Promise<{
  a: CenarioDeTitulo;
  b: CenarioDeTitulo;
  baixaDoA: string;
}> {
  const a = await semearTituloEm(db, await espacoDeEmpresa(db, nomeA), 1000);
  const b = await semearTituloEm(db, await espacoDeEmpresa(db, nomeB), 1000);
  const baixaDoA = await baixarDireto(db, a, { principal: 300 });
  return { a, b, baixaDoA };
}

/**
 * Insere no livro de baixas DIRETO (sem RPC), como superusuario. Serve aos
 * testes de tabela e de RLS; os testes de ALCADA usam `baixar_titulo`.
 * 🔴 `data_baixa` e SEMPRE explicita: a coluna e `not null` e **sem default**
 * na 0067 -- omiti-la da `23502`.
 */
export async function baixarDireto(
  db: PGlite,
  c: CenarioDeTitulo,
  o: { principal: number; juros?: number; multa?: number; desconto?: number; data?: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto,
        conta_id, origem, criado_por)
     values ($1, $2, coalesce($3::date, date '2026-09-20'), $4, $5, $6, $7, $8, 'manual', $9)
     returning id`,
    [c.espaco, c.titulo, o.data ?? null, o.principal, o.juros ?? 0, o.multa ?? 0,
     o.desconto ?? 0, c.conta, c.dono],
  );
  return rows[0].id;
}

/** O saldo do titulo como TEXTO (`numeric` chega string; comparar numero mente). */
export async function saldoDe(db: PGlite, titulo: string): Promise<string | null> {
  const { rows } = await db.query<{ s: string | null }>(
    'select public.saldo_do_titulo($1)::text as s', [titulo],
  );
  return rows[0].s;
}

export async function efetivadaDe(db: PGlite, titulo: string): Promise<boolean> {
  const { rows } = await db.query<{ efetivada: boolean }>(
    'select efetivada from public.transacoes where id = $1', [titulo],
  );
  return rows[0].efetivada;
}

export async function contarBaixas(db: PGlite, titulo: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.titulo_baixas where transacao_id = $1', [titulo],
  );
  return rows[0].n;
}

/**
 * Um espaco PESSOAL com dono, conta e um titulo. E o cenario da perna 1 da
 * contencao: o app Pessoal esta fora desta fase por decisao do dono, e e o
 * gatilho -- nao a tela -- que o mantem fora.
 */
export async function semearTituloPessoal(
  db: PGlite,
  valor: number,
  o: { efetivada?: boolean } = {},
): Promise<CenarioDeTitulo> {
  const dono = await criarUsuario(db, {
    email: `pessoa-${randomUUID().slice(0, 8)}@fase12.local`,
  });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Pessoal 067', true) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Carteira 067', 'carteira')
     returning id`, [esp[0].id],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, 'entrada', 'Pessoal', date '2026-09-30', $4, $5) returning id`,
    [esp[0].id, cta[0].id, valor, o.efetivada ?? false, dono],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id, titulo: t[0].id };
}

/** Atalho: espaco de empresa novo + um titulo de `valor` nele. */
export async function semearTitulo(
  db: PGlite,
  valor: number,
  nome = `Acme ${randomUUID().slice(0, 4)}`,
): Promise<CenarioDeTitulo> {
  return semearTituloEm(db, await espacoDeEmpresa(db, nome), valor);
}

export interface CenarioComCargos extends CenarioDeTitulo {
  /** Dono do espaco: escopo `tudo`, todos os verbos (0032:108-109). */
  comVerbo: string;
  /** Cargo de escopo `setor` SEM `baixar_titulo` nem `conciliar_banco`. */
  semVerbo: string;
  setor: string;
}

/**
 * Um titulo de 1.000 num espaco de empresa, mais DOIS usuarios: o dono (que
 * tem o verbo por ser dono) e um operador de setor que NAO tem.
 *
 * ⚠️ `cargos.permissoes` e COLUNA ARRAY (`0030:86-87`) --
 * `public.cargo_permissoes` NAO existe nesta base.
 */
export async function semearTituloComCargos(db: PGlite): Promise<CenarioComCargos> {
  const sufixo = randomUUID().slice(0, 8);
  const base = await espacoDeEmpresa(db, `Acme cargos ${sufixo}`);
  const semVerbo = await criarUsuario(db, { email: `op-${sufixo}@fase12.local` });

  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`,
    [base.espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [base.espaco, semVerbo, cg[0].id, st[0].id],
  );

  const c = await semearTituloEm(db, base, 1000);
  return { ...c, comVerbo: base.dono, semVerbo, setor: st[0].id };
}

/**
 * Poe o espaco num fuso: e o calendario PADRAO dele que `hoje_no_espaco(uuid)`
 * le (`0064:313`), e sem calendario padrao a funcao cai no `'America/Sao_Paulo'`
 * do `coalesce`.
 *
 * 🔴 MEDIDO: o espaco de empresa JA NASCE COM UM CALENDARIO PADRAO -- o gatilho
 * `gatilho_semear_suporte` (0064) semeia um, e `uq_calendarios_padrao` so admite
 * UM por espaco. Inserir outro da 23505; por isso aqui e UPDATE, com o insert
 * so como perna de fallback para espaco sem seed (o pessoal, por exemplo).
 *
 * 🔴 E `janelas` NAO aceita `'{}'`: `janelas_de_expediente_validas` (`0064:130`)
 * exige as SETE chaves de dia E pelo menos uma janela no total (`v_total > 0`,
 * `0064:181`). Nada nesta fase le a grade de horario, so o `fuso`, mas o check
 * cobra a grade inteira do mesmo jeito.
 */
export async function calendarioPadrao(
  db: PGlite,
  espaco: string,
  fuso: string,
): Promise<void> {
  const r = await db.query(
    `update public.calendarios_expediente set fuso = $2
      where espaco_id = $1 and padrao`,
    [espaco, fuso],
  );
  if (r.affectedRows) return;

  const comercial = [['09:00', '18:00']];
  const janelas = {
    dom: [], seg: comercial, ter: comercial, qua: comercial,
    qui: comercial, sex: comercial, sab: [],
  };
  await db.query(
    `insert into public.calendarios_expediente (espaco_id, nome, fuso, padrao, janelas)
     values ($1, 'Padrao 067', $2, true, $3::jsonb)`,
    [espaco, fuso, JSON.stringify(janelas)],
  );
}
