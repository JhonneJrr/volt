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
 * Semear como superusuario tambem e o unico caminho para as tabelas SELADAS
 * (`pedido_parcelas`, as tres filhas de contrato): elas revogam `insert` de
 * `authenticated`, entao um seed "realista" morreria com 42501.
 */

export type TresAtores = {
  espaco: string;
  /** Dono do espaco: ve tudo sem nenhum verbo marcado (0032:95-110). */
  dono: string;
  /** Membro cujo cargo TEM o `ver` do modulo em teste. */
  comVer: string;
  /** Membro cujo cargo NAO tem o `ver` do modulo em teste. */
  semVer: string;
  cargoComVer: string;
  cargoSemVer: string;
  /**
   * `null` quando o espaco nasce com `semSetores` -- e ai os dois membros ficam
   * sem `setor_id`, que e o estado real de uma empresa que ainda nao criou setor
   * nenhum (o "caso 3" / nulo ESTRUTURAL de `espacos_sem_setor`, 0032:163-177).
   */
  setor: string | null;
  outroSetor: string | null;
  /**
   * Uma conta de banco e um cliente, sempre. NAO sao enfeite: `pedidos` tem
   * `cliente_id`, `oportunidade_id` e `conta_id` NOT NULL (0054:107-160), e
   * `contratos` tem `cliente_id` NOT NULL (0057). Sem os dois aqui, cada spec
   * desta fase reescreveria o mesmo insert.
   */
  conta: string;
  cliente: string;
};

/**
 * Um espaco de EMPRESA com dois setores e os TRES atores da matriz de prova.
 *
 * `escopo` e o do cargo QUE TEM o `ver` -- e o eixo que os testes de recorte
 * variam (`tudo` / `setor` / `proprios`). O cargo SEM o `ver` nasce sempre com
 * escopo `tudo`, de proposito: assim o unico motivo possivel para ele nao ver
 * a linha e a FALTA DO VERBO, nunca o escopo.
 *
 * `semSetores` monta a empresa que AINDA NAO criou setor nenhum. E o unico
 * cenario em que a perna do NULO ESTRUTURAL (`espacos_sem_setor()`) pode
 * decidir a linha: com setores no espaco ela devolve vazio e a perna nunca
 * alcanca nada. Sem esta opcao, apagar aquela perna das policies deixaria a
 * suite inteira VERDE. Os cargos continuam nascendo (escopo `setor` com
 * `setor_id` nulo e legal: `meus_setores()` exige `setor_id is not null` e
 * simplesmente nao devolve nada).
 */
export async function espacoComTresAtores(
  db: PGlite,
  opcoes: {
    nome: string;
    ver: string;
    escopo?: 'tudo' | 'setor' | 'proprios';
    semSetores?: boolean;
  },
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

  let setor: string | null = null;
  let outroSetor: string | null = null;
  if (!opcoes.semSetores) {
    const { rows: st } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, 'Comercial'), ($1, 'Operacoes')
       returning id`,
      [espaco],
    );
    setor = st[0].id;
    outroSetor = st[1].id;
  }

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
 * Um membro NOVO do espaco, com um cargo que tem EXATAMENTE os verbos pedidos.
 *
 * 🔴 EXISTE PARA O TESTE "UM VERBO SO". `espacoComTresAtores` monta o cargo do
 * `comVer` com `['lancar', <ver>]` -- e `lancar` E VERBO CONSUMIDOR das views de
 * escolha (D6). Provar "o verbo X sozinho abre a view" com aquele cargo seria
 * teatro: a view responderia pelo `lancar` e o teste ficaria verde mesmo se X
 * tivesse caido da uniao. Aqui os verbos sao os que o chamador escreveu, e mais
 * nenhum.
 *
 * `criarUsuario` (e nao um `insert` cru em `auth.users`) porque e ele que
 * dispara o gatilho REAL de signup.
 */
export async function membroCom(
  db: PGlite,
  a: TresAtores,
  opcoes: {
    nome: string;
    verbos: string[];
    escopo?: 'tudo' | 'setor' | 'proprios';
    setor?: string | null;
  },
): Promise<string> {
  const cargo = await cargoCom(db, a.espaco, {
    nome: `${opcoes.nome} ${randomUUID().slice(0, 8)}`,
    escopo: opcoes.escopo ?? 'tudo',
    verbos: opcoes.verbos,
  });
  const uid = await criarUsuario(db, {
    email: `membro-${randomUUID().slice(0, 8)}@hierarquia.local`,
  });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [a.espaco, uid, cargo, opcoes.setor === undefined ? a.setor : opcoes.setor],
  );
  return uid;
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

/**
 * Os `id` que o usuario ALCANCA, sob RLS -- a irma de `contarComo`.
 *
 * 🔴 CONTAGEM NAO DIZ **QUAL** LINHA APARECEU. Num cenario com duas linhas de
 * recortes diferentes, `toBe(1)` fica verde se a policy trocar uma pela outra;
 * so a identidade da linha prova o recorte. Use esta quando houver mais de uma
 * linha semeada. NAO ANINHE, pelo mesmo motivo de `contarComo`.
 */
export async function idsComo(
  db: PGlite,
  uid: string,
  sql: string,
  params: unknown[] = [],
): Promise<string[]> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ id: string }>(sql, params);
    return rows.map((linha) => linha.id);
  });
}

/**
 * Uma oportunidade, com autor escolhido. `estagio` fica no default `'lead'`
 * (enum `public.estagio_oportunidade`, 0052:53-54) -- nenhum teste desta fase
 * depende do estagio.
 *
 * 🔴 `responsavel` E OPCIONAL E EXISTE POR UMA PERNA DE POLICY. O `using` de
 * `oportunidades_select` tem QUATRO pernas de alcance (escopo `tudo`, o nulo
 * estrutural, `criado_por` e `responsavel_id`), e sem este parametro a de
 * responsavel nunca e exercitada: todo cenario semearia `responsavel_id` nulo,
 * e apagar a perna `responsavel_id = auth.uid()` da policy deixaria a suite
 * inteira VERDE. Nulo quando nao informado -- e a coluna e nulavel (0052:135).
 */
export async function semearOportunidade(
  db: PGlite,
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
 *
 * ⚠️ UMA OPORTUNIDADE POR PEDIDO VIVO: `uq_pedidos_oportunidade_viva`
 * (0054:249-253) e um unique parcial sobre `status <> 'cancelado'`. Dois pedidos
 * sobre a MESMA oportunidade colidem com 23505 antes de qualquer policy rodar.
 */
export async function semearPedido(
  db: PGlite,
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

/**
 * Um contrato rascunho, com autor e setor escolhidos.
 *
 * `pedido` e `numero` sao OPCIONais e existem por duas colunas que a view
 * `contratos_para_escolha` (Task 11b) expoe: `pedido_id` e a chave pela qual a
 * lista de pedidos resolve o contrato de cada linha (nula no contrato AVULSO,
 * que e o caminho B da 0057), e `numero` e nulo ate a aprovacao (0057:110-116).
 * Sem os dois aqui, nenhum cenario exercitaria coluna nenhuma alem do `id`.
 */
export async function semearContrato(
  db: PGlite,
  a: TresAtores,
  opcoes: {
    autor: string;
    setor: string | null;
    titulo?: string;
    pedido?: string | null;
    numero?: number | null;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, criado_por, titulo, valor_periodo, pedido_id, numero)
     values ($1, $2, $3, $4, $5, 1000, $6, $7) returning id`,
    [
      a.espaco, a.cliente, opcoes.setor, opcoes.autor,
      opcoes.titulo ?? 'Contrato de teste',
      opcoes.pedido ?? null, opcoes.numero ?? null,
    ],
  );
  return rows[0].id;
}

/**
 * Uma categoria de despesa do espaco -- `orcamentos.categoria_id` e NOT NULL
 * (0003:93). `icone`, `cor` e `tipo` tambem sao NOT NULL (0003:53-55).
 */
export async function semearCategoria(
  db: PGlite,
  a: TresAtores,
  nome = 'Servicos',
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1, $2, 'tag', '#888888', 'despesa') returning id`,
    [a.espaco, nome],
  );
  return rows[0].id;
}

/**
 * Uma fatura emitida com UM item no setor dado, e o id da fatura de volta.
 *
 * 🔴 O SETOR MORA NO ITEM, NAO NA FATURA (N5, 0060:105-107). E por isso que a
 * perna de setor de `faturas_select` e um `exists` sobre `fatura_itens`
 * ("esta fatura tem ALGUM item no meu setor?") e a do nulo estrutural e a
 * negacao dele. Sem este semeador escrever as DUAS linhas, nenhuma das duas
 * pernas seria exercitada.
 *
 * As colunas NOT NULL sao `espaco_id`, `cliente_id`, `numero`,
 * `primeiro_vencimento` e `total` (0060:102-126); o item exige `vencimento`,
 * `descricao`, `valor` e `valor_integral` (0060:214-224). `numero` e unico por
 * espaco -- duas faturas no mesmo espaco pedem numeros diferentes.
 */
export async function semearFatura(
  db: PGlite,
  a: TresAtores,
  opcoes: { numero: number; emitidaPor: string; setor: string | null },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.faturas
       (espaco_id, cliente_id, numero, primeiro_vencimento, total, emitida_por)
     values ($1, $2, $3, date '2026-02-10', 500, $4) returning id`,
    [a.espaco, a.cliente, opcoes.numero, opcoes.emitidaPor],
  );
  await db.query(
    `insert into public.fatura_itens
       (espaco_id, fatura_id, setor_id, vencimento, descricao, valor, valor_integral)
     values ($1, $2, $3, date '2026-02-10', 'Servico prestado', 500, 500)`,
    [a.espaco, rows[0].id, opcoes.setor],
  );
  return rows[0].id;
}

/**
 * Um chamado. A tabela e SELADA para `authenticated` (0064:4921 revoga
 * `insert/update/delete`; so RPC escreve), mas a fabrica roda como
 * SUPERUSUARIO -- e semear NAO e o que se prova aqui.
 *
 * `origem = 'interno'` dispensa `contato_id` (check
 * `chamados_contato_obrigatorio`, 0064:485).
 *
 * ⚠️ `sla_snapshot` NAO PODE SER `'{}'`: o check `chamados_snapshot_forma`
 * (0064:495-497) exige as tres chaves `calendario_id`, `dias_para_encerrar` e
 * `metas`. Nenhum teste desta fase le o snapshot -- ele so precisa ter a FORMA.
 *
 * ⚠️ `chamados.setor_id` e NOT NULL (0064:456) -- nao existe chamado do nulo
 * estrutural, e por isso o par (a)/(b) de `espacos_sem_setor` nao se escreve
 * para esta familia. Passar `null` aqui morreria com 23502 varios quadros
 * depois; a guarda abaixo falha no lugar certo, com o motivo.
 *
 * `responsavel` existe por uma PERNA DE POLICY: `chamados_select` alcanca
 * tambem quem RESPONDE pelo chamado (0064:4814), e sem este parametro todo
 * cenario semearia `responsavel_id` nulo -- apagar aquela perna deixaria a
 * suite VERDE.
 */
export async function semearChamado(
  db: PGlite,
  a: TresAtores,
  opcoes: { numero: number; autor: string; setor: string | null; responsavel?: string },
): Promise<string> {
  if (opcoes.setor === null) {
    throw new Error(
      'semearChamado: `chamados.setor_id` e NOT NULL (0064:456) -- nao ha chamado sem setor.',
    );
  }
  const { rows } = await db.query<{ id: string }>(
    `insert into public.chamados
       (espaco_id, numero, cliente_id, setor_id, titulo, descricao, origem,
        sla_snapshot, primeira_resposta_vence_em, resolucao_vence_em, criado_por,
        responsavel_id)
     values ($1, $2, $3, $4, 'Impressora parada', 'Nao liga', 'interno',
             '{"calendario_id": null, "dias_para_encerrar": 5, "metas": {}}'::jsonb,
             now() + interval '4 hours', now() + interval '2 days', $5, $6)
     returning id`,
    [a.espaco, opcoes.numero, a.cliente, opcoes.setor, opcoes.autor, opcoes.responsavel ?? null],
  );
  return rows[0].id;
}
