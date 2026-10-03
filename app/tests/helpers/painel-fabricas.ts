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

/** Um lancamento. `efetivada` padrao `true`; `autor` padrao o dono; `setor` padrao nulo; `conta` padrao a conta da empresa. */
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
    conta?: string;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, setor_id, transferencia_id, categoria_id)
     values ($1, $2, $3, $4::public.tipo_transacao, 'Lancamento de teste', $5::date, $6, $7, $8, $9, $10)
     returning id`,
    [e.espaco, o.conta ?? e.conta, o.valor, o.tipo, o.data, o.efetivada ?? true, o.autor ?? e.dono,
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

// ── Task 7: contas, comercial e vendas ─────────────────────────────────────

/** Uma conta a mais. Cartao pede dia de fechamento e de vencimento (0068:439-457). */
export async function contaDoTipo(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { nome: string; tipo: 'banco' | 'cartao'; saldoInicial?: number; noTotal?: boolean; arquivada?: boolean },
): Promise<string> {
  const cartao = o.tipo === 'cartao';
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas
       (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral, arquivada, dia_fechamento, dia_vencimento)
     values ($1, $2, $3::public.tipo_conta, $4, $5, $6, $7, $8) returning id`,
    [e.espaco, o.nome, o.tipo, o.saldoInicial ?? 0, o.noTotal ?? true, o.arquivada ?? false,
     cartao ? 5 : null, cartao ? 12 : null],
  );
  return rows[0]!.id;
}

/** Uma fatura de cartao (SELADA: superusuario). `vencimento > fechamento` (0068:544-545). */
export async function faturaDeCartao(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { cartao: string; fechamento: string; vencimento: string; total: number; paga?: boolean },
): Promise<void> {
  await db.query(
    `insert into public.fatura_de_cartao (espaco_id, conta_id, fechamento, vencimento, total, paga_em)
     values ($1, $2, $3::date, $4::date, $5, case when $6 then pg_catalog.now() end)`,
    [e.espaco, o.cartao, o.fechamento, o.vencimento, o.total, o.paga ?? false],
  );
}

/** Uma conciliacao (SELADA: superusuario). Aberta = `fechada_em` nulo. */
export async function conciliacao(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { conta: string; dataReferencia: string; fechada?: boolean },
): Promise<void> {
  await db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em, fechada_por)
     values ($1, $2, $3::date, 0, 0, case when $4 then pg_catalog.now() end, case when $4 then $5::uuid end)`,
    [e.espaco, o.conta, o.dataReferencia, o.fechada ?? false, e.dono],
  );
}

export async function oportunidade(
  db: PGlite,
  e: EmpresaDoPainel,
  o: {
    estagio: 'lead' | 'qualificado' | 'proposta' | 'ganho' | 'perdido';
    valor: number;
    dataPrevista?: string | null;
    dataFechamento?: string | null;
    autor?: string;
    responsavel?: string | null;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades
       (espaco_id, cliente_id, titulo, estagio, valor_estimado, data_prevista, data_fechamento, criado_por, responsavel_id)
     values ($1, $2, 'Negocio', $3::public.estagio_oportunidade, $4, $5::date, $6::date, $7, $8) returning id`,
    [e.espaco, e.cliente, o.estagio, o.valor, o.dataPrevista ?? null, o.dataFechamento ?? null,
     o.autor ?? e.dono, o.responsavel ?? null],
  );
  return rows[0]!.id;
}

/**
 * Um pedido RASCUNHO com itens. Cada pedido vivo precisa de oportunidade
 * PROPRIA (`uq_pedidos_oportunidade_viva`, 0054:249-253) -- ela nasce aqui.
 */
export async function pedidoRascunho(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { autor: string; setor?: string | null; itens: { quantidade: number; valorUnitario: number }[]; descontoPct?: number },
): Promise<string> {
  const op = await oportunidade(db, e, { estagio: 'ganho', valor: 0, autor: o.autor });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.pedidos
       (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, criado_por, status, condicao_dias, desconto_pct)
     values ($1, $2, $3, $4, $5, $6, 'rascunho', array[30], $7) returning id`,
    [e.espaco, e.cliente, op, e.conta, o.setor ?? null, o.autor, o.descontoPct ?? 0],
  );
  const pedido = rows[0]!.id;
  let ordem = 0;
  for (const item of o.itens) {
    ordem += 1;
    await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
       values ($1, $2, $3, 'Item', $4, $5)`,
      [e.espaco, pedido, ordem, item.quantidade, item.valorUnitario],
    );
  }
  return pedido;
}

/**
 * Aprova DIRETO (superusuario): grava as parcelas e vira o status. O gatilho
 * `trg_pedido_apura` (0055:280-363) materializa a comissao pela
 * `vendas_politica` do espaco -- chame `politicaDeComissao` antes.
 * `quando` e um `timestamptz` em texto (o teste escolhe o instante no fuso).
 */
export async function aprovarPedido(
  db: PGlite,
  e: EmpresaDoPainel,
  pedido: string,
  o: { parcelas: number[]; quando: string; numero: number },
): Promise<void> {
  let n = 0;
  for (const valor of o.parcelas) {
    n += 1;
    await db.query(
      `insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
       values ($1, $2, $3, 30, ($4::timestamptz)::date + 30, $5)`,
      [e.espaco, pedido, n, o.quando, valor],
    );
  }
  await db.query(
    `update public.pedidos set status = 'aprovado', aprovado_em = $2::timestamptz, numero = $3, aprovado_por = criado_por
      where id = $1`,
    [pedido, o.quando, o.numero],
  );
}

export async function politicaDeComissao(db: PGlite, e: EmpresaDoPainel, pct: number): Promise<void> {
  await db.query(
    `insert into public.vendas_politica (espaco_id, comissao_pct_padrao) values ($1, $2)
     on conflict (espaco_id) do update set comissao_pct_padrao = excluded.comissao_pct_padrao`,
    [e.espaco, pct],
  );
}

/** O instante `hh:mm` do dia `data` no fuso do espaco, como `timestamptz` em texto. */
export async function instanteNoFuso(db: PGlite, e: EmpresaDoPainel, data: string, hora: string): Promise<string> {
  const { rows } = await db.query<{ t: string }>(
    `select ((($1::date)::timestamp + $2::time) at time zone public.fuso_do_espaco($3))::text as t`,
    [data, hora, e.espaco],
  );
  return rows[0]!.t;
}

// ── Task 8: contratos, faturamento e suporte ───────────────────────────────

/**
 * Um contrato. Nasce RASCUNHO e, se pedido, vira o status final num UPDATE so:
 * o gatilho de congelamento da 0057 (`:464-480`) deixa passar qualquer update
 * cuja linha VELHA e rascunho. `data_fim >= data_inicio` (0057, check), por isso
 * `dataInicio` padrao e 400 dias antes de hoje.
 */
export async function contrato(
  db: PGlite,
  e: EmpresaDoPainel,
  o: {
    status?: 'rascunho' | 'em_analise' | 'vigente';
    valorPeriodo?: number;
    periodicidade?: 'unica' | 'mensal' | 'trimestral' | 'semestral' | 'anual';
    vigenteDesde?: string | null;
    dataFim?: string | null;
    avisoDias?: number;
    avisoEncerramentoEm?: string | null;
    setor?: string | null;
    autor?: string;
    numero?: number | null;
    titulo?: string;
  } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, criado_por, titulo, valor_periodo, periodicidade,
        data_inicio, data_fim, aviso_dias, numero)
     values ($1, $2, $3, $4, $5, $6, $7, $8::date - 400, $9::date, $10, $11) returning id`,
    [e.espaco, e.cliente, o.setor ?? null, o.autor ?? e.dono, o.titulo ?? 'Contrato',
     o.valorPeriodo ?? 1000, o.periodicidade ?? 'mensal', e.hoje, o.dataFim ?? null,
     o.avisoDias ?? 30, o.numero ?? null],
  );
  const id = rows[0]!.id;
  const status = o.status ?? 'vigente';
  if (status !== 'rascunho') {
    await db.query(
      `update public.contratos
          set status = $2::public.status_contrato,
              vigente_desde = $3::date,
              aviso_encerramento_em = $4::date,
              aviso_encerramento_motivo = case when $4::date is null then null else 'vencimento' end
        where id = $1`,
      [id, status, status === 'vigente' ? (o.vigenteDesde === undefined ? e.competencia : o.vigenteDesde) : null,
       o.avisoEncerramentoEm ?? null],
    );
  }
  return id;
}

/** Uma cobranca (SELADA). `competencia` e dia 1; `vencimento` entre competencia e +27 (0058:145-175). */
export async function cobranca(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { contrato: string; numero: number; competencia: string; vencimento: string; valor: number; faturada?: boolean; cancelada?: boolean },
): Promise<void> {
  await db.query(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor, faturada_em, cancelada_em)
     values ($1, $2, $3, $4::date, $5::date, $6,
             case when $7 then pg_catalog.now() end, case when $8 then pg_catalog.now() end)`,
    [e.espaco, o.contrato, o.numero, o.competencia, o.vencimento, o.valor, o.faturada ?? false, o.cancelada ?? false],
  );
}

/** Uma fatura com N itens, cada um no seu setor (o setor mora no ITEM, 0060:105-107). */
export async function faturaComItens(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { numero: number; emitidaPor: string; emitidaEm?: string; cancelada?: boolean; itens: { setor: string | null; valor: number }[] },
): Promise<string> {
  const total = o.itens.reduce((t, i) => t + i.valor, 0);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.faturas
       (espaco_id, cliente_id, numero, primeiro_vencimento, total, emitida_por, emitida_em, status, cancelada_em)
     values ($1, $2, $3, $4::date + 10, $5, $6, coalesce($7::timestamptz, pg_catalog.now()),
             case when $8 then 'cancelada' else 'emitida' end, case when $8 then pg_catalog.now() end)
     returning id`,
    [e.espaco, e.cliente, o.numero, e.hoje, total, o.emitidaPor, o.emitidaEm ?? null, o.cancelada ?? false],
  );
  for (const item of o.itens) {
    await db.query(
      `insert into public.fatura_itens (espaco_id, fatura_id, setor_id, vencimento, descricao, valor, valor_integral)
       values ($1, $2, $3, $4::date + 10, 'Servico', $5, $5)`,
      [e.espaco, rows[0]!.id, item.setor, e.hoje, item.valor],
    );
  }
  return rows[0]!.id;
}

type SituacaoDoChamado = 'no_prazo' | 'em_risco' | 'estourado' | 'pausado' | 'cumprido' | 'com_atraso' | 'cancelado';

/**
 * Um chamado (SELADO) numa situacao de SLA escolhida. Os instantes sao
 * relativos a `now()` (ou a `resolvidoEm`), para `estado_de_sla` classificar:
 * em risco = restam <= 20% da janela (0064:775-791).
 */
export async function chamado(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { numero: number; setor: string; situacao: SituacaoDoChamado; autor?: string; responsavel?: string | null; resolvidoEm?: string },
): Promise<string> {
  const perfil: Record<SituacaoDoChamado, { status: string; criado: string; vence: string; resolvido: string; pausado: string; encerrado: string; solucao: string }> = {
    no_prazo:   { status: 'novo', criado: "now() - interval '1 hour'", vence: "now() + interval '2 days'", resolvido: 'null', pausado: 'null', encerrado: 'null', solucao: 'null' },
    em_risco:   { status: 'em_atendimento', criado: "now() - interval '9 days'", vence: "now() + interval '1 hour'", resolvido: 'null', pausado: 'null', encerrado: 'null', solucao: 'null' },
    estourado:  { status: 'novo', criado: "now() - interval '3 days'", vence: "now() - interval '1 hour'", resolvido: 'null', pausado: 'null', encerrado: 'null', solucao: 'null' },
    pausado:    { status: 'aguardando_cliente', criado: "now() - interval '1 day'", vence: "now() + interval '1 day'", resolvido: 'null', pausado: 'now()', encerrado: 'null', solucao: 'null' },
    cumprido:   { status: 'resolvido', criado: "$7::timestamptz - interval '1 day'", vence: "$7::timestamptz + interval '1 day'", resolvido: '$7::timestamptz', pausado: 'null', encerrado: 'null', solucao: "'ok'" },
    com_atraso: { status: 'resolvido', criado: "$7::timestamptz - interval '2 days'", vence: "$7::timestamptz - interval '1 hour'", resolvido: '$7::timestamptz', pausado: 'null', encerrado: 'null', solucao: "'ok'" },
    cancelado:  { status: 'cancelado', criado: "now() - interval '1 day'", vence: "now() + interval '1 day'", resolvido: 'null', pausado: 'null', encerrado: 'now()', solucao: 'null' },
  };
  const p = perfil[o.situacao];
  const { rows } = await db.query<{ id: string }>(
    `insert into public.chamados
       (espaco_id, numero, cliente_id, setor_id, titulo, descricao, origem, sla_snapshot,
        primeira_resposta_vence_em, resolucao_vence_em, criado_em, criado_por, responsavel_id,
        status, resolvido_em, pausado_desde, encerrado_em, solucao)
     values ($1, $2, $3, $4, 'Chamado', 'Descricao', 'interno',
             '{"calendario_id": null, "dias_para_encerrar": 5, "metas": {}}'::jsonb,
             now() + interval '4 hours', ${p.vence}, ${p.criado}, $5, $6,
             '${p.status}'::public.status_chamado, ${p.resolvido}, ${p.pausado}, ${p.encerrado}, ${p.solucao})
     returning id`,
    //  O `$7` so aparece no texto dos perfis `cumprido`/`com_atraso`: o
    //  parametro vai SO para eles (parametro sobrando da erro de contagem).
    [e.espaco, o.numero, e.cliente, o.setor, o.autor ?? e.dono, o.responsavel ?? null,
     ...(p.resolvido.includes('$7') ? [o.resolvidoEm ?? new Date().toISOString()] : [])],
  );
  return rows[0]!.id;
}

export async function apontamento(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { chamado: string; minutos: number; faturavel?: boolean },
): Promise<void> {
  await db.query(
    `insert into public.apontamentos (espaco_id, usuario_id, data_trabalho, minutos, descricao, chamado_id, faturavel, fator_consumo)
     values ($1, $2, $3::date, $4, 'Atendimento', $5, $6, 1)`,
    [e.espaco, e.dono, e.hoje, o.minutos, o.chamado, o.faturavel ?? true],
  );
}

export async function valorHoraAvulsa(db: PGlite, e: EmpresaDoPainel, valor: number | null): Promise<void> {
  await db.query(
    `insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa) values ($1, $2)
     on conflict (espaco_id) do update set valor_hora_avulsa = excluded.valor_hora_avulsa`,
    [e.espaco, valor],
  );
}

export async function fechamentoComExcedente(
  db: PGlite,
  e: EmpresaDoPainel,
  o: { contrato: string; excedenteHoras: number; valorExcedente: number },
): Promise<void> {
  //  `saldo_teto_percentual` (0064:2770) e NOT NULL sem default (0-100); 0 =
  // sem saldo, coerente com `saldo_gerado_horas` = 0 (default da coluna).
  await db.query(
    `insert into public.contrato_fechamentos_horas
       (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao, franquia_horas, consumido_horas,
        saldo_teto_percentual, excedente_horas, valor_hora_excedente, valor_excedente)
     values ($1, $2, $3::date - 60, $3::date - 31, 'fechado', 10, 10 + $4::numeric, 0, $4::numeric, 100, $5)`,
    [e.espaco, o.contrato, e.hoje, o.excedenteHoras, o.valorExcedente],
  );
}
