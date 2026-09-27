import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { comoUsuario, criarUsuario } from './pglite-rls';

/**
 * As fabricas da fase Painel novo (spec 2026-09-26-painel-novo §10.2), num
 * lugar so. As Tasks 7 e 8 ACRESCENTAM funcoes no fim deste arquivo.
 *
 * 🔴 NAO E UM `.spec.ts` DE PROPOSITO: importar de um spec registra os
 * `test()` dele de novo na suite que importa. Este arquivo tem zero `test()`.
 *
 * Elas escrevem como SUPERUSUARIO, e isso e deliberado: semear o cenario NAO e
 * o que se prova. O que se prova e a LEITURA, sempre dentro de
 * `comoUsuario(db, uid, ...)`, sob `set role authenticated`. Varias tabelas
 * sao SELADAS (`titulo_baixas`, `pedido_parcelas`, `contrato_cobrancas`,
 * `chamados`, `conciliacoes`, `fatura_de_cartao`): so o superusuario semeia.
 *
 * As DATAS saem do banco (`hoje_no_espaco`, `dataRel`, `mesRel`), nunca de
 * `new Date()`: o teste roda em qualquer dia e fuso e o numero do Painel e o do
 * fuso da empresa.
 *
 * `papel` em `espaco_membros`: usamos `'lancador'` (um valor de
 * `PapelEspaco`, app/src/types/espaco.ts:11), nunca `'membro'` -- o enum do
 * banco aceita `'membro'` (0026), mas ele nao pertence ao tipo do cliente e
 * nenhuma das funcoes desta fase (`espacos_meus`, `espacos_onde_posso`,
 * `espacos_escopo_tudo`, `meus_setores`, `espacos_sem_setor`) olha o valor de
 * `papel` alem de `= 'dono'`; o acesso real destes atores vem do CARGO.
 * `'lancador'` foi escolhido porque todo ator aqui recebe o verbo `lancar`.
 */

export const TODOS_OS_VER = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
] as const;

export interface EmpresaDoPainel {
  espaco: string;
  /** Dono: ve tudo, sem verbo marcado (`espacos_onde_posso` inclui o dono). */
  dono: string;
  /** `null` com `semSetores` (o nulo ESTRUTURAL de `espacos_sem_setor`). */
  setorA: string | null;
  setorB: string | null;
  conta: string;
  cliente: string;
  /** Escopo `setor`, no setor A, com os oito `ver_*`. */
  doSetorA: string;
  /** Escopo `proprios`, no setor A, com os oito `ver_*`. */
  proprios: string;
  /** Escopo `tudo`, SEM nenhum `ver_*` -- o ator das recusas por verbo. */
  semVer: string;
  /** `hoje_no_espaco` no momento da criacao, `AAAA-MM-DD`. */
  hoje: string;
  /** O 1o dia do mes de `hoje`. */
  competencia: string;
}

export async function membroDoPainel(
  db: PGlite,
  espaco: string,
  o: { escopo: 'tudo' | 'setor' | 'proprios'; setor: string | null; verbos: readonly string[] },
): Promise<string> {
  const sufixo = randomUUID().slice(0, 8);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::text[]::public.permissao_cargo[]) returning id`,
    [espaco, `Cargo ${sufixo}`, o.escopo, [...o.verbos]],
  );
  const uid = await criarUsuario(db, { email: `membro-${sufixo}@painel.local` });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'lancador', $3, $4)`,
    [espaco, uid, cg[0]!.id, o.setor],
  );
  return uid;
}

export async function empresaDoPainel(
  db: PGlite,
  nome: string,
  opcoes: { semSetores?: boolean } = {},
): Promise<EmpresaDoPainel> {
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@painel.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [`${nome} ${sufixo}`],
  );
  const espaco = esp[0]!.id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  let setorA: string | null = null;
  let setorB: string | null = null;
  if (!opcoes.semSetores) {
    const { rows: st } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, 'Comercial'), ($1, 'Operacoes') returning id`,
      [espaco],
    );
    setorA = st[0]!.id;
    setorB = st[1]!.id;
  }
  const todos = ['lancar', ...TODOS_OS_VER];
  const doSetorA = await membroDoPainel(db, espaco, { escopo: 'setor', setor: setorA, verbos: todos });
  const proprios = await membroDoPainel(db, espaco, { escopo: 'proprios', setor: setorA, verbos: todos });
  const semVer = await membroDoPainel(db, espaco, { escopo: 'tudo', setor: setorA, verbos: ['lancar'] });
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1, 'Banco', 'banco', 0) returning id`,
    [espaco],
  );
  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );
  const { rows: dt } = await db.query<{ h: string; c: string }>(
    `select public.hoje_no_espaco($1)::text as h,
            pg_catalog.date_trunc('month', public.hoje_no_espaco($1)::timestamp)::date::text as c`,
    [espaco],
  );
  return {
    espaco, dono, setorA, setorB, conta: cta[0]!.id, cliente: cli[0]!.id,
    doSetorA, proprios, semVer, hoje: dt[0]!.h, competencia: dt[0]!.c,
  };
}

/** Um lancamento. `efetivada` padrao `true`; `autor` padrao o dono; `setor` padrao nulo. */
export async function lancar(
  db: PGlite,
  e: EmpresaDoPainel,
  o: {
    tipo: 'entrada' | 'saida';
    valor: number;
    data: string;
    setor?: string | null;
    autor?: string;
    efetivada?: boolean;
    transferencia?: string | null;
    categoria?: string | null;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, setor_id, transferencia_id, categoria_id)
     values ($1, $2, $3, $4::public.tipo_transacao, 'Lancamento de teste', $5::date, $6, $7, $8, $9, $10)
     returning id`,
    [e.espaco, e.conta, o.valor, o.tipo, o.data, o.efetivada ?? true, o.autor ?? e.dono,
     o.setor ?? null, o.transferencia ?? null, o.categoria ?? null],
  );
  return rows[0]!.id;
}

/** Baixa DIRETO no livro (superusuario). `data_baixa` e not null sem default (0067). */
export async function baixar(db: PGlite, e: EmpresaDoPainel, titulo: string, principal: number, data: string): Promise<void> {
  await db.query(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, criado_por)
     values ($1, $2, $3::date, $4, 0, 0, 0, $5, 'manual', $6)`,
    [e.espaco, titulo, data, principal, e.conta, e.dono],
  );
}

export async function dataRel(db: PGlite, base: string, dias: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>('select ($1::date + $2::int)::text as d', [base, dias]);
  return rows[0]!.d;
}

export async function mesRel(db: PGlite, competencia: string, meses: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    'select ($1::date + pg_catalog.make_interval(months => $2::int))::date::text as d',
    [competencia, meses],
  );
  return rows[0]!.d;
}

/** Chama uma funcao COMO o usuario (RLS valendo) e devolve a coluna `r` da 1a linha. */
export async function chamarComo<T>(db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<T> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]!.r;
  });
}

/**
 * Poe o espaco num fuso. 🔴 O espaco de empresa JA NASCE com calendario padrao
 * (o gatilho da 0064 semeia um), entao e UPDATE; zero linhas e erro de cenario.
 */
export async function calendarioNoFuso(db: PGlite, espaco: string, fuso: string): Promise<void> {
  const r = await db.query(
    'update public.calendarios_expediente set fuso = $2 where espaco_id = $1 and padrao', [espaco, fuso],
  );
  if (!r.affectedRows) throw new Error('calendarioNoFuso: o espaco nao nasceu com calendario padrao');
}

export async function categoria(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { nome: string; tipo: 'despesa' | 'receita' },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1, $2, 'tag', '#888888', $3::public.tipo_categoria) returning id`,
    [e.espaco, o.nome, o.tipo],
  );
  return rows[0]!.id;
}

export async function orcamento(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { categoria: string; setor: string | null; mesReferencia: string; limite: number },
): Promise<void> {
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
     values ($1, $2, $3, $4, $5)`,
    [e.espaco, o.categoria, o.mesReferencia, o.limite, o.setor],
  );
}
