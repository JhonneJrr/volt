import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { comoUsuario, criarUsuario } from './pglite-rls';

/**
 * As fabricas da fase Hierarquia (verbos `ver_<modulo>`), num lugar so.
 *
 * 🔴 NAO E UM `.spec.ts` DE PROPOSITO: importar de um spec registra os `test()`
 * dele de novo na suite que importa. Este arquivo tem zero `test()`.
 *
 * Elas escrevem como SUPERUSUARIO, e isso e deliberado: semear o cenario NAO e
 * o que se prova aqui. O que se prova e a LEITURA, e ela roda sempre dentro de
 * `comoUsuario(db, uid, ...)`, sob `set role authenticated`, com RLS valendo.
 */

export interface TresAtores {
  espaco: string;
  /** Dono do espaco: ve tudo sem nenhum verbo marcado (0032:95-110). */
  dono: string;
  /** Membro cujo cargo TEM o `ver` do modulo em teste. */
  comVer: string;
  /** Membro cujo cargo NAO tem o `ver` do modulo em teste. */
  semVer: string;
  cargoComVer: string;
  cargoSemVer: string;
  setor: string;
  outroSetor: string;
  /**
   * Uma conta de banco e um cliente, sempre. NAO sao enfeite: `pedidos` tem
   * `cliente_id`, `oportunidade_id` e `conta_id` NOT NULL (0054:107-160), e
   * `contratos` tem `cliente_id` NOT NULL (0057). Sem os dois aqui, cada spec
   * desta fase reescreveria o mesmo insert.
   */
  conta: string;
  cliente: string;
}

/**
 * Um espaco de EMPRESA com dois setores e os TRES atores da matriz de prova.
 *
 * `escopo` e o do cargo QUE TEM o `ver` -- e o eixo que os testes de recorte
 * variam (`tudo` / `setor` / `proprios`). O cargo SEM o `ver` nasce sempre com
 * escopo `tudo`, de proposito: assim o unico motivo possivel para ele nao ver
 * a linha e a FALTA DO VERBO, nunca o escopo.
 */
export async function espacoComTresAtores(
  db: PGlite,
  opcoes: { nome: string; ver: string; escopo?: 'tudo' | 'setor' | 'proprios' },
): Promise<TresAtores> {
  const sufixo = randomUUID().slice(0, 8);
  const escopo = opcoes.escopo ?? 'tudo';

  const dono = await criarUsuario(db, { email: `dono-${sufixo}@hierarquia.local` });
  const comVer = await criarUsuario(db, { email: `com-${sufixo}@hierarquia.local` });
  const semVer = await criarUsuario(db, { email: `sem-${sufixo}@hierarquia.local` });

  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [`${opcoes.nome} ${sufixo}`],
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );

  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Comercial'), ($1, 'Operacoes')
     returning id`,
    [espaco],
  );
  const setor = st[0].id;
  const outroSetor = st[1].id;

  const cargoComVer = await cargoCom(db, espaco, {
    nome: `Com ${opcoes.ver}`,
    escopo,
    verbos: ['lancar', opcoes.ver],
  });
  const cargoSemVer = await cargoCom(db, espaco, {
    nome: 'Sem o verbo',
    escopo: 'tudo',
    verbos: ['lancar'],
  });

  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4), ($1, $5, 'membro', $6, $4)`,
    [espaco, comVer, cargoComVer, setor, semVer, cargoSemVer],
  );

  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco', 'banco', 0) returning id`,
    [espaco],
  );
  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );

  return {
    espaco, dono, comVer, semVer, cargoComVer, cargoSemVer, setor, outroSetor,
    conta: cta[0].id, cliente: cli[0].id,
  };
}

/** Cria um cargo avulso no espaco e devolve o id. */
export async function cargoCom(
  db: PGlite,
  espaco: string,
  opcoes: { nome: string; escopo: 'tudo' | 'setor' | 'proprios'; verbos: string[] },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::text[]::public.permissao_cargo[])
     returning id`,
    [espaco, opcoes.nome, opcoes.escopo, opcoes.verbos],
  );
  return rows[0].id;
}

/**
 * `select count(*)` sob a sessao do usuario dado, com RLS valendo.
 *
 * 🔴 NAO ANINHE: `comoUsuario` limpa o GUC na saida, e uma chamada dentro de
 * outra zeraria a externa (ver o docblock em `pglite-rls.ts`).
 */
export async function contarComo(
  db: PGlite,
  uid: string,
  sql: string,
  params: unknown[] = [],
): Promise<number> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ n: number }>(sql, params);
    return Number(rows[0]?.n ?? 0);
  });
}
