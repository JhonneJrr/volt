import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { comoUsuario, criarUsuario } from './pglite-rls';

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

export interface CenarioDeConciliacao extends EspacoSemeado {
  /** Cargo de escopo `setor`, SEM `conciliar_banco` no inicio. */
  operador: string;
  setor: string;
  cargo: string;
}

/**
 * Espaco de empresa + conta de banco com `saldo_inicial` escolhido + DOIS
 * usuarios: o dono (escopo `tudo`, todos os verbos por papel -- `0032:108-109`)
 * e um operador de escopo `setor` SEM `conciliar_banco`.
 *
 * E o cenario de 12.4: as duas RPCs de conciliacao exigem VERBO **e** escopo
 * `tudo`, e so com os dois usuarios da para distinguir qual das duas guardas
 * recusou.
 *
 * ⚠️ `cargos.permissoes` e COLUNA ARRAY (`0030:86-87`) --
 * `public.cargo_permissoes` NAO existe nesta base.
 *
 * 🔴 `espacoDeEmpresa` cria a conta com `saldo_inicial = 0`; aqui ele vira
 * UPDATE em vez de uma segunda copia da fabrica de espaco.
 */
export async function cenarioDeConciliacao(
  db: PGlite,
  saldoInicial = 100,
): Promise<CenarioDeConciliacao> {
  const sufixo = randomUUID().slice(0, 8);
  const base = await espacoDeEmpresa(db, `Acme conc ${sufixo}`);
  await db.query('update public.contas set saldo_inicial = $2 where id = $1', [
    base.conta,
    saldoInicial,
  ]);

  const operador = await criarUsuario(db, { email: `op-${sufixo}@conc068.local` });
  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`,
    [base.espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`,
    [base.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [base.espaco, operador, cg[0].id, st[0].id],
  );

  return { ...base, operador, setor: st[0].id, cargo: cg[0].id };
}

/** Da um verbo ao cargo do operador SEM mexer no escopo dele (que segue `setor`). */
export async function concederVerbo(db: PGlite, cargo: string, verbo: string): Promise<void> {
  const r = await db.query(
    `update public.cargos
        set permissoes = permissoes || array[$2]::public.permissao_cargo[]
      where id = $1`,
    [cargo, verbo],
  );
  if (!r.affectedRows) throw new Error(`cargo ${cargo} nao encontrado ao conceder ${verbo}`);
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
// ── AS FABRICAS DE CONTRATO E FATURA ────────────────────────────────────────
//
//  MOVIDAS (recortadas, nao copiadas) de `prova-titulo-baixas.spec.ts` na T5.
// Elas nasceram la em 16/09 e sao copia deliberada de `migration-0060.spec.ts`;
// a T5 precisou delas num SEGUNDO arquivo, e importar de um `.spec.ts` registra
// os `test()` dele de novo na suite que importa. Nada mudou de corpo -- e o
// mesmo codigo, no lugar onde dois arquivos podem alcanca-lo.
//
// 🔴 A UNICA EDICAO FOI EM `faturaDoNumero`: o `expect()` do runner virou um
// `throw`. Helper nao importa `playwright/test` (nenhum outro importa), e a
// garantia continua a mesma -- "achou UMA fatura, ou explode".

export interface Cenario {
  dono: string;
  gestor: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  conta: string;
}

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

/**
 * O regime do espaco. `simples_nacional` (o padrao) NAO gera titulo de
 * retencao, e e por isso que a prova de 13.1 o usa: toda contagem de titulo
 * fica sendo sobre o titulo do servico, so. `lucro_presumido` com tomador PJ
 * gera DOIS (`irrf` e `csrf`) e e o unico cenario capaz de exercer as guardas
 * que olham `fatura_tributos`.
 */
export type Regime = 'simples_nacional' | 'lucro_presumido';

/** CNPJ valido -- o mesmo de `migration-0062.spec.ts:73`. Sem documento, a
 *  guarda 14 da 0062 ("tomador indefinido") recusa a emissao fora do Simples. */
const CNPJ_VALIDO = '11222333000181';

export async function montarCenario(db: PGlite, regime: Regime = 'simples_nacional'): Promise<Cenario> {
  const sufixo = `${Date.now()}-${Math.random()}`;
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@prova.local` });
  const gestor = await criarUsuario(db, { email: `gestor-${sufixo}@prova.local` });

  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme Prova', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );

  const setor = async (nome: string) =>
    (
      await db.query<{ id: string }>(
        `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`,
        [espaco, nome],
      )
    ).rows[0].id;
  const setorA = await setor('Vendas');
  const setorB = await setor('Logistica');

  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Gestor de contratos', 'setor'::public.escopo_cargo, $2::public.permissao_cargo[])
     returning id`,
    //  OS TRES `ver_*` SAO A PORTA DE LEITURA DESDE A 0071: as policies de
    // `contratos`, `pedidos` e `faturas`/`fatura_itens` ganharam uma perna
    // `espacos_onde_posso('ver_*')` ANTES do parentese de escopo. Sem eles o
    // gestor nao le nada que ele proprio acabou de escrever -- e ate o
    // `insert ... returning` morre, porque o `returning` passa pela policy de
    // SELECT. 🔴 O conserto e dar o verbo ao cargo, NUNCA afrouxar a policy: o
    // que este cenario mede continua sendo alcada de escrita e recorte de setor.
    [espaco, `{${VERBOS_BASE},gerir_contratos,faturar,creditar_fatura,ver_contratos,ver_vendas,ver_faturamento}`],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [espaco, gestor, cg[0].id, setorA],
  );

  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );

  //  A guarda 13 da 0062 recusa emissao sem parametro em vigor.
  if (regime === 'simples_nacional') {
    //  O Simples nao gera titulo de retencao -- toda contagem de titulo do
    // cenario padrao fica sendo sobre o titulo do servico, so.
    await db.query(
      `insert into public.parametros_fiscais
         (espaco_id, vigencia_inicio, regime, cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
          retencao_valor_minimo, simples_anexo, simples_rbt12, simples_folha12)
       values ($1, (current_date - interval '365 days')::date,
               'simples_nacional'::public.regime_tributario,
               0.009, 0.001, 'informativo', 10.00, 'III', 600000, 180000)`,
      [espaco],
    );
  } else {
    //  Lucro Presumido + tomador PJ = DOIS titulos de retencao por fatura de
    // R$ 1.000 (`irrf` 1,5% = R$ 15,00 e `csrf` 4,65% = R$ 46,50, os dois acima
    // do piso de R$ 10,00 de 7.2). `iss_regra_retencao = 'nunca'` para o ISS
    // nao entrar na conta. Molde de `migration-0062.spec.ts:229-260`.
    await db.query(
      `insert into public.parametros_fiscais
         (espaco_id, vigencia_inicio, regime,
          iss_municipio_ibge, iss_municipio_nome, iss_item_lc116, iss_aliquota,
          iss_regra_retencao, pis_aliquota, cofins_aliquota,
          cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
          irrf_aliquota, csrf_aliquota, retencao_valor_minimo, irrf_regra_minimo)
       values ($1, (current_date - interval '365 days')::date,
               'lucro_presumido'::public.regime_tributario,
               '3550308', 'Sao Paulo', '1.06', 0.03, 'nunca', 0.0065, 0.03,
               0.009, 0.001, 'informativo', 0.015, 0.0465, 10.00, 'acumula')`,
      [espaco],
    );
    //  SEM DOCUMENTO A EMISSAO NEM ACONTECE fora do Simples: a guarda 14
    // ("tomador indefinido") recusa. O `tipo` e o que faz o cliente ser PJ e
    // sofrer retencao.
    await db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, $3, 'cnpj')`,
      [espaco, cli[0].id, CNPJ_VALIDO],
    );
  }

  return { dono, gestor, espaco, setorA, setorB, cliente: cli[0].id, conta: cta[0].id };
}

export async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
export const mes = (db: PGlite, n: number) =>
  dataSql(db, `date_trunc('month', current_date) + interval '${n} months'`);
export const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);

export async function vigorar(db: PGlite, contrato: string, desdeExpr: string): Promise<void> {
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos
       set status = 'vigente', vigente_desde = (${desdeExpr})::date
     where id = '${contrato}';
    commit;`);
}

/** Contrato vigente COM plano de cobranca gerado. `valor` e o valor do periodo. */
export async function contratoVigenteComPlano(
  db: PGlite,
  c: Cenario,
  valor: number,
): Promise<string> {
  const inicio = `current_date - interval '30 days'`;
  const id = await comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo, periodicidade,
          dia_vencimento, data_inicio)
       values ($1, $2, $3, $4, 'Manutencao preventiva mensal', $5, 'mensal', 10, (${inicio})::date)
       returning id`,
      [c.espaco, c.cliente, c.setorA, `Contrato ${randomUUID().slice(0, 8)}`, valor],
    );
    return rows[0].id;
  });
  await comoUsuario(db, c.gestor, () =>
    db.query(`update public.contratos set status = 'em_analise' where id = $1`, [id]),
  );
  await comoUsuario(db, c.gestor, () =>
    db.query(`select public.analisar_contrato($1, true, $2)`, [id, 'aprovado pela diretoria']),
  );
  await vigorar(db, id, inicio);
  const competencia = await mes(db, -1);
  await comoUsuario(db, c.gestor, () =>
    db.query(`select public.gerar_plano_de_cobranca($1, $2::date)`, [id, competencia]),
  );
  return id;
}

export type Cobranca = { id: string; numero: number; vencimento: string; valor: string };

export async function cobrancas(db: PGlite, contrato: string): Promise<Cobranca[]> {
  const { rows } = await db.query<Cobranca>(
    `select id, numero, vencimento::text as vencimento, valor::text as valor
       from public.contrato_cobrancas
      where contrato_id = $1 and cancelada_em is null
      order by competencia`,
    [contrato],
  );
  return rows;
}

/**
 * Contrato VINDO DE PEDIDO APROVADO -- o unico caminho que deixa
 * `pedido_parcelas` vivas, e por isso o unico que faz a D3 (8.5) ter o que
 * substituir. `valor` e dividido pelas 4 parcelas de `condicao_dias`.
 */
export async function contratoDePedidoAprovado(
  db: PGlite,
  c: Cenario,
  valor: number,
): Promise<{ contrato: string; pedido: string }> {
  const { rows: op } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, $3, 'ganho') returning id`,
    [c.espaco, c.cliente, `Negocio ${randomUUID().slice(0, 8)}`],
  );
  const pedido = await comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, 0, '{30,60,90,120}'::integer[]) returning id`,
      [c.espaco, c.cliente, op[0].id, c.conta, c.setorA],
    );
    await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
       values ($1, $2, 0, 'Implantacao', 1, $3)`,
      [c.espaco, rows[0].id, valor],
    );
    await db.query(`select public.aprovar_pedido($1)`, [rows[0].id]);
    return rows[0].id;
  });
  const contrato = await comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_contrato_do_pedido($1) as id`,
      [pedido],
    );
    return rows[0].id;
  });
  //  Nasce 'unica' (0057:671) e `gerar_plano_de_cobranca` recusa unica. Ainda
  // e rascunho, o congelamento nao alcanca.
  await db.query(`update public.contratos set periodicidade = 'mensal' where id = $1`, [contrato]);
  await vigorar(db, contrato, `current_date`);
  const competencia = await mes(db, 0);
  await comoUsuario(db, c.gestor, () =>
    db.query(`select public.gerar_plano_de_cobranca($1, $2::date)`, [contrato, competencia]),
  );
  return { contrato, pedido };
}

/**
 * O retorno de `emitir_fatura`. 🔴 `parcelas_mantidas` JA EXISTE desde a 0064
 * (`0064:3856`) -- a T5 nao a acrescentou ao SQL, so a trouxe para este tipo,
 * porque e ela que o P2 consertado le.
 */
export type Retorno = {
  numero: number;
  titulos: number;
  parcelas_neutralizadas: number;
  parcelas_mantidas: number;
};

export async function emitir(db: PGlite, c: Cenario, cobrancasIds: string[]): Promise<Retorno> {
  const venc = await dia(db, 10);
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_fatura($1, $2, $3::uuid[], null, $4::date, null, null)::text as r`,
      [c.cliente, c.conta, `{${cobrancasIds.join(',')}}`, venc],
    );
    return JSON.parse(rows[0].r) as Retorno;
  });
}

export async function faturaDoNumero(db: PGlite, c: Cenario, numero: number): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.faturas where espaco_id = $1 and numero = $2`,
    [c.espaco, numero],
  );
  if (rows.length !== 1) {
    throw new Error(`esperava UMA fatura de numero ${numero}, achei ${rows.length}`);
  }
  return rows[0].id;
}

/**
 * Uma fatura EMITIDA com um titulo de `valor` dentro. Reusa `montarCenario`
 * + `contratoVigenteComPlano` + `cobrancas` + `emitir`.
 */
export async function semearFaturaEmitida(
  db: PGlite,
  valor = 1000,
): Promise<{ cenario: Cenario; fatura: string; titulo: string }> {
  const cenario = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, cenario, valor);
  const cobs = await cobrancas(db, contrato);
  //  🔴 `cobs[1]`, NUNCA `cobs[0]`: o contrato comeca ha 30 dias e a PRIMEIRA
  // competencia sai PRO-RATA (MEDIDO: R$ 451,61 num plano de R$ 1.000). O
  // enunciado desta fase e "titulo de R$ 1.000, baixa de 300, saldo 700", e com
  // o pro-rata todo numero do cenario deixaria de ser o do enunciado. E o mesmo
  // motivo pelo qual `prova-titulo-baixas.spec.ts` sempre usa `cb[1..3]`.
  const r = await emitir(db, cenario, [cobs[1].id]);
  const fatura = await faturaDoNumero(db, cenario, r.numero);
  const { rows } = await db.query<{ id: string }>(
    `select distinct fi.transacao_id as id from public.fatura_itens fi
      where fi.fatura_id = $1 and fi.transacao_id is not null`,
    [fatura],
  );
  if (rows.length !== 1) {
    throw new Error(`esperava UM titulo na fatura semeada, achei ${rows.length}`);
  }
  return { cenario, fatura, titulo: rows[0].id };
}

/**
 * A MESMA fatura, mas em LUCRO PRESUMIDO com tomador PJ -- e por isso com
 * titulos de RETENCAO no caixa, que e o unico jeito de exercer as guardas que
 * olham `fatura_tributos`: a 10 de `cancelar_fatura` e a da antessala do
 * `delete` da reapuracao (o QUINTO caminho que apaga titulo).
 *
 * ⚠️ `public.fatura_retencoes` NAO EXISTE nesta base (medido por grep). A
 * apuracao mora em `public.fatura_tributos` e os lancamentos dela sao
 * `transacoes` apontadas por `fatura_tributos.transacao_id` -- e por isso esta
 * fabrica EMITE de verdade em vez de inserir retencao a mao: retencao inserida
 * a mao nao teria titulo no caixa, que e justamente o que se quer medir.
 */
export async function semearFaturaComRetencao(
  db: PGlite,
  valor = 1000,
): Promise<{ cenario: Cenario; fatura: string; titulo: string; retencoes: string[] }> {
  const cenario = await montarCenario(db, 'lucro_presumido');
  const contrato = await contratoVigenteComPlano(db, cenario, valor);
  const cobs = await cobrancas(db, contrato);
  const r = await emitir(db, cenario, [cobs[1].id]);
  const fatura = await faturaDoNumero(db, cenario, r.numero);

  const { rows: principais } = await db.query<{ id: string }>(
    `select distinct fi.transacao_id as id from public.fatura_itens fi
      where fi.fatura_id = $1 and fi.transacao_id is not null`,
    [fatura],
  );
  if (principais.length !== 1) {
    throw new Error(`esperava UM titulo principal, achei ${principais.length}`);
  }
  const { rows: ret } = await db.query<{ id: string }>(
    `select distinct ft.transacao_id as id from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.transacao_id is not null order by 1`,
    [fatura],
  );
  if (ret.length === 0) {
    throw new Error('a fatura de lucro presumido nasceu SEM titulo de retencao');
  }
  return { cenario, fatura, titulo: principais[0].id, retencoes: ret.map((x) => x.id) };
}

/** Quantas linhas de apuracao a fatura tem, por geracao. */
export async function tributosDa(
  db: PGlite,
  fatura: string,
): Promise<{ geracao: number; n: number }[]> {
  const { rows } = await db.query<{ geracao: number; n: number }>(
    `select geracao, count(*)::int as n from public.fatura_tributos
      where fatura_id = $1 group by geracao order by geracao`,
    [fatura],
  );
  return rows;
}

/**
 * Uma baixa PARCIAL num titulo de fatura, PELA RPC (alcada de verdade).
 *
 * 🔴 VAI COMO `dono`, e nao como `gestor`: o cargo do gestor de `montarCenario`
 * tem `gerir_contratos,faturar,creditar_fatura` e **nao** tem `baixar_titulo`.
 * O dono passa por `espacos_onde_posso` pelo papel (`0032:108`), sem depender
 * de verbo nenhum no cargo.
 */
export async function baixarParcial(
  db: PGlite,
  c: Cenario,
  titulo: string,
  valor: number,
): Promise<string> {
  return comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.baixar_titulo($1, $2::numeric, date '2026-09-20', $3)::text as r`,
      [titulo, valor, c.conta],
    );
    return (JSON.parse(rows[0].r) as { baixa_id: string }).baixa_id;
  });
}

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

/**
 * SIMULA A CORRIDA de `gerar_fatura_de_cartao` com `pagar_fatura_de_cartao`.
 *
 * O PGlite tem UMA conexao: nao ha como pagar a fatura "de outra transacao" no
 * meio de `gerar`. O que da para fazer e trocar `saldo_do_titulo` -- que `gerar`
 * chama DEPOIS de ler `paga_em` e ANTES do upsert -- por uma versao VOLATIL que,
 * ao ser chamada, carimba `paga_em` em toda fatura ainda aberta da conta da
 * compra. E exatamente a intercalacao do achado: leitura viu NULL, o pagamento
 * carimbou, o upsert encontra a fatura paga.
 *
 * O corpo devolve o MESMO numero da funcao real (face - principal - desconto):
 * so o efeito colateral e acrescentado. Chame DEPOIS de gerar a fatura uma vez
 * (a linha precisa existir para o `on conflict` casar) e nao desfaca -- o banco
 * do teste e descartavel.
 */
export async function simularPagamentoNaCorrida(db: PGlite): Promise<void> {
  await db.exec(`
    create or replace function public.saldo_do_titulo(p_transacao uuid)
    returns numeric
    language plpgsql
    volatile
    set search_path = ''
    as $sim$
    begin
      update public.fatura_de_cartao f
         set paga_em = now()
       where f.paga_em is null
         and f.conta_id = (select t.conta_id from public.transacoes t
                            where t.id = p_transacao);
      return (select t.valor
                   - coalesce((select sum(b.valor_principal + b.desconto)
                                 from public.titulo_baixas b
                                where b.transacao_id = t.id), 0)
                from public.transacoes t
               where t.id = p_transacao);
    end;
    $sim$;
  `);
}
