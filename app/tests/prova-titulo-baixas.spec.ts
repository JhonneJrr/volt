import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import { baixarDireto } from './helpers/financeiro-fabricas';
import { projecaoFimDoMes } from '../src/lib/agregacao';

/**
 * PROVA PERMANENTE DA SPEC 13.1 -- "o titulo continua sendo `transacoes`, o
 * livro de baixas nasce ao lado".
 *
 * Nasceu em 16/09 como experimento DESCARTAVEL contra um rascunho aplicado a
 * mao. O rascunho MORREU na T3 (`supabase/experimentos/RASCUNHO-titulo-baixas.sql`
 * foi apagado): ele tinha `create table if not exists` -- no-op depois da 0067 --,
 * um `saldo_do_titulo` que NAO subtraia o desconto e um SEGUNDO gatilho de
 * projecao, e teria corrompido em silencio o que a 0067 acabou de construir.
 * Daqui em diante o arquivo roda contra as MIGRATIONS REAIS, a 0067 inclusive,
 * e e rede de regressao de producao como qualquer outro spec.
 *
 * O modelo sob prova (deliberado pelo conselho, nao reaberto aqui):
 *  · `public.transacoes` CONTINUA sendo o titulo (`efetivada = false` = titulo
 *    a receber/pagar);
 *  · nasce `public.titulo_baixas` (BLOCO 1 da 0067);
 *  · `transacoes.valor` passa a ser o VALOR DE FACE e o saldo vira
 *    `public.saldo_do_titulo` (BLOCO 2 da 0067);
 *  · `efetivada` fica, mas vira PROJECAO de `saldo <= 0`.
 *
 * ATENCAO -- P1, P2 e P3 MEDEM O COMPORTAMENTO QUEBRADO, DE PROPOSITO. As tres
 * RPCs de producao (`emitir_credito_de_fatura`, a D3 de `emitir_fatura`,
 * `cancelar_fatura`) sao CEGAS ao livro de baixas: e isso que estes testes
 * gravam hoje. **A T5 republica as tres e VIRA O SINAL dos tres testes** -- o
 * que hoje e `not.toBe('55000')` passa a ser a mensagem de dominio. Ficar
 * vermelho ANTES da T5 nao e progresso: e sinal de que outra coisa quebrou.
 *
 * O CENARIO E SEMPRE O MESMO: titulo de R$ 1.000, baixa parcial de R$ 300,
 * saldo de R$ 700.
 *
 * ESTE ARQUIVO NAO IMPORTA DE NENHUM `.spec.ts` (importar um registra os
 * `test()` dele de novo -- ver o cabecalho de `migration-0064.spec.ts`). As
 * fabricas abaixo sao copia deliberada de `migration-0060.spec.ts:58-316`;
 * `helpers/financeiro-fabricas.ts` NAO e spec, e por isso pode ser importado.
 *
 * ARMADILHA DO CLAUDE.md APLICADA AQUI: `on delete restrict` viola com **23001**
 * no PGlite (PG 18.3) e **23503** na producao (PG 17.6). Toda assercao de FK
 * aceita OS DOIS CODIGOS.
 */

const CODIGOS_FK = ['23001', '23503'];

// ── fabricas (copia de migration-0060.spec.ts) ──────────────────────────────

type Cenario = {
  dono: string;
  gestor: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  conta: string;
};

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

async function montarCenario(db: PGlite): Promise<Cenario> {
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
    [espaco, `{${VERBOS_BASE},gerir_contratos,faturar,creditar_fatura}`],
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

  //  Simples Nacional: a guarda 13 da 0062 recusa emissao sem parametro em
  // vigor, e o Simples nao gera titulo de retencao -- toda contagem de titulo
  // deste arquivo fica sendo sobre o titulo do servico, so.
  await db.query(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime, cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
        retencao_valor_minimo, simples_anexo, simples_rbt12, simples_folha12)
     values ($1, (current_date - interval '365 days')::date,
             'simples_nacional'::public.regime_tributario,
             0.009, 0.001, 'informativo', 10.00, 'III', 600000, 180000)`,
    [espaco],
  );

  return { dono, gestor, espaco, setorA, setorB, cliente: cli[0].id, conta: cta[0].id };
}

async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
const mes = (db: PGlite, n: number) =>
  dataSql(db, `date_trunc('month', current_date) + interval '${n} months'`);
const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);

async function vigorar(db: PGlite, contrato: string, desdeExpr: string): Promise<void> {
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos
       set status = 'vigente', vigente_desde = (${desdeExpr})::date
     where id = '${contrato}';
    commit;`);
}

/** Contrato vigente COM plano de cobranca gerado. `valor` e o valor do periodo. */
async function contratoVigenteComPlano(db: PGlite, c: Cenario, valor: number): Promise<string> {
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

type Cobranca = { id: string; numero: number; vencimento: string; valor: string };

async function cobrancas(db: PGlite, contrato: string): Promise<Cobranca[]> {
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
async function contratoDePedidoAprovado(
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

// ── as tres RPCs sob prova ──────────────────────────────────────────────────

type Retorno = { numero: number; titulos: number; parcelas_neutralizadas: number };

async function emitir(db: PGlite, c: Cenario, cobrancasIds: string[]): Promise<Retorno> {
  const venc = await dia(db, 10);
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_fatura($1, $2, $3::uuid[], null, $4::date, null, null)::text as r`,
      [c.cliente, c.conta, `{${cobrancasIds.join(',')}}`, venc],
    );
    return JSON.parse(rows[0].r) as Retorno;
  });
}

type Credito = { numero: number; efeito: string; saldo_do_titulo: string | number | null };

function creditar(db: PGlite, c: Cenario, fatura: string, titulo: string | null, valor: number) {
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_credito_de_fatura($1, $2, $3::numeric, $4)::text as r`,
      [fatura, titulo, valor, 'abatimento combinado com o cliente'],
    );
    return JSON.parse(rows[0].r) as Credito;
  });
}

function anular(db: PGlite, c: Cenario, fatura: string) {
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ n: number }>(`select public.cancelar_fatura($1, $2) as n`, [
      fatura,
      'erro de emissao',
    ]);
    return rows[0].n;
  });
}

// ── leituras auxiliares (como SUPERUSUARIO: o estado GRAVADO) ───────────────

type LinhaTitulo = { id: string; valor: string; efetivada: boolean; data: string };

async function titulosDa(db: PGlite, fatura: string): Promise<LinhaTitulo[]> {
  const { rows } = await db.query<LinhaTitulo>(
    `select distinct t.id, t.valor::text as valor, t.efetivada, t.data::text as data
       from public.fatura_itens i join public.transacoes t on t.id = i.transacao_id
      where i.fatura_id = $1 order by t.id`,
    [fatura],
  );
  return rows;
}

async function faturaDoNumero(db: PGlite, c: Cenario, numero: number): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.faturas where espaco_id = $1 and numero = $2`,
    [c.espaco, numero],
  );
  expect(rows).toHaveLength(1);
  return rows[0].id;
}

/** Insere no livro de baixas como o motor faria. Devolve o id da baixa.
 *  ATENCAO -- `data_baixa` VAI EXPLICITA: a coluna da `0067` e `not null` e SEM
 *  default (o rascunho tinha `default current_date`, e o rascunho morreu). */
async function baixar(db: PGlite, c: Cenario, titulo: string, valor: number): Promise<string> {
  return baixarDireto(
    db,
    { espaco: c.espaco, dono: c.gestor, conta: c.conta, titulo },
    { principal: valor, data: '2026-09-20' },
  );
}

async function saldo(db: PGlite, titulo: string): Promise<string | null> {
  const { rows } = await db.query<{ s: string | null }>(
    `select public.saldo_do_titulo($1)::text as s`,
    [titulo],
  );
  return rows[0].s;
}

async function linhaDoTitulo(
  db: PGlite,
  titulo: string,
): Promise<{ valor: string; efetivada: boolean } | null> {
  const { rows } = await db.query<{ valor: string; efetivada: boolean }>(
    `select valor::text as valor, efetivada from public.transacoes where id = $1`,
    [titulo],
  );
  return rows[0] ?? null;
}

async function contarBaixas(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.titulo_baixas where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

/**
 * Troca `on delete restrict` por `on delete cascade` na FK do livro -- a
 * simulacao do modelador que escolhe a acao "conveniente". Serve para medir o
 * MODO SILENCIOSO do mesmo defeito: sem a FK barrando, o dinheiro some sem erro.
 */
async function fkVirarCascade(db: PGlite): Promise<void> {
  await db.exec(`
    alter table public.titulo_baixas drop constraint titulo_baixas_transacao_id_fkey;
    alter table public.titulo_baixas add constraint titulo_baixas_transacao_id_fkey
      foreign key (transacao_id) references public.transacoes (id) on delete cascade;`);
}

async function banco(): Promise<PGlite> {
  const db = await bancoComMigrationsReais();
  await db.query(`set timezone = 'America/Sao_Paulo'`);
  return db;
}

// ── P0 -- o cenario existe, e o rascunho faz o que promete ──────────────────

test('P0: o livro de baixas monta -- titulo de 1.000, baixa de 300, saldo 700 e `efetivada` ainda FALSE (a projecao so vira no saldo zero)', async () => {
  const db = await banco();
  const c = await montarCenario(db);

  //  A FK EXISTE E E `restrict` -- ancora de tudo o que vem depois. Sem esta
  // leitura, as provas de 23001/23503 abaixo poderiam estar medindo outra coisa.
  const { rows: fk } = await db.query<{ tipo: string; acao: string }>(
    `select contype::text as tipo, confdeltype::text as acao from pg_constraint
      where conname = 'titulo_baixas_transacao_id_fkey'`,
  );
  expect(fk).toEqual([{ tipo: 'f', acao: 'r' }]);

  const contrato = await contratoVigenteComPlano(db, c, 1000);
  const cb = await cobrancas(db, contrato);
  const r = await emitir(db, c, [cb[1].id]);
  expect(r.titulos).toBe(1);

  const fatura = await faturaDoNumero(db, c, r.numero);
  const titulos = await titulosDa(db, fatura);
  //  ANCORA POSITIVA: o titulo existe, vale 1.000 e esta PENDENTE.
  expect(titulos).toHaveLength(1);
  expect(titulos[0].valor).toBe('1000.00');
  expect(titulos[0].efetivada).toBe(false);
  const t = titulos[0].id;

  await baixar(db, c, t, 300);
  expect(await saldo(db, t)).toBe('700.00');
  //  O VALOR DE FACE NAO MUDA -- e a decisao central do modelo.
  expect(await linhaDoTitulo(db, t)).toEqual({ valor: '1000.00', efetivada: false });

  //  ANCORA DA PROJECAO NO OUTRO SENTIDO: baixando os 700 restantes,
  // `efetivada` vira true sozinha. Sem esta perna, "efetivada continua false"
  // passaria verde com o gatilho quebrado.
  await baixar(db, c, t, 700);
  expect(await saldo(db, t)).toBe('0.00');
  expect(await linhaDoTitulo(db, t)).toEqual({ valor: '1000.00', efetivada: true });

  //  SONDA DIRETA DA FK, sem RPC nenhuma no meio: apagar o titulo a mao com
  // baixa em cima. E o codigo que as provas P1/P2/P3 vao encontrar, medido aqui
  // uma vez. **PGlite (PG 18.3) devolve 23001; a producao (PG 17.6) devolve
  // 23503** -- a armadilha do CLAUDE.md, e por isso as assercoes aceitam os dois.
  const fkErro = await erroDe(() => db.query(`delete from public.transacoes where id = $1`, [t]));
  expect(CODIGOS_FK).toContain(fkErro.code);
  expect(fkErro.code).toBe('23001'); // o valor MEDIDO neste runner, nao o de producao
});

// ── P1 -- guarda 10 de `emitir_credito_de_fatura` (0060:1744-1753, republicada
//    pela 0062) ─────────────────────────────────────────────────────────────

test('P1: a guarda 10 NAO levanta 55000 falso depois de uma baixa parcial -- e tambem NAO levanta o verdadeiro: ela e CEGA ao livro', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c, 1000);
  const cb = await cobrancas(db, contrato);

  // ── (a) FALSO POSITIVO? Nao. ──────────────────────────────────────────────
  const rA = await emitir(db, c, [cb[1].id]);
  const faturaA = await faturaDoNumero(db, c, rA.numero);
  const tA = (await titulosDa(db, faturaA))[0];
  expect(tA.valor).toBe('1000.00'); // ancora

  await baixar(db, c, tA.id, 300);
  expect(await saldo(db, tA.id)).toBe('700.00');

  //  Um credito de R$ 100 emitido DEPOIS da baixa parcial externa: a guarda 10
  // compara `v_tx.valor` (1000, o valor de face, que a baixa NAO muda) com
  // `v_saldo_titulo` (soma dos itens 1000 menos creditos 0 = 1000). Iguais.
  // NENHUM 55000 falso.
  const cr = await creditar(db, c, faturaA, tA.id, 100);
  expect(cr.efeito).toBe('titulo_reduzido');
  //  E a reducao acontece sobre o FACE: 1000 - 100 = 900, com a baixa de 300
  // intacta -- saldo real 600.
  expect(await linhaDoTitulo(db, tA.id)).toEqual({ valor: '900.00', efetivada: false });
  expect(await saldo(db, tA.id)).toBe('600.00');

  // ── (b) E O VERDADEIRO? Tambem nao. ───────────────────────────────────────
  //  Titulo novo, baixa parcial de 300 (saldo real 700), e um credito de
  // R$ 1.000 -- o valor de face INTEIRO, R$ 300 A MAIS do que o cliente ainda
  // deve. A guarda 9 (teto) compara com `v_saldo_titulo` = soma dos itens = 1000
  // e DEIXA PASSAR. A guarda 10 compara 1000 com 1000 e DEIXA PASSAR. O efeito
  // eleito e `titulo_removido`, que APAGA a `transacao` -- com R$ 300 de
  // dinheiro recebido pendurados nela.
  const rB = await emitir(db, c, [cb[2].id]);
  const faturaB = await faturaDoNumero(db, c, rB.numero);
  const tB = (await titulosDa(db, faturaB))[0];
  expect(tB.valor).toBe('1000.00'); // ancora
  await baixar(db, c, tB.id, 300);
  expect(await saldo(db, tB.id)).toBe('700.00');

  const e = await erroDe(() => creditar(db, c, faturaB, tB.id, 1000));
  //  O QUE NAO ACONTECEU: 55000 ("titulo alterado a mao"). O que aconteceu foi
  // a FK do livro barrando um `delete` que a RPC ja tinha decidido fazer.
  expect(e.code).not.toBe('55000');
  expect(CODIGOS_FK).toContain(e.code);

  //  RELEITURA: nada mudou -- o titulo continua la, a baixa tambem, e NENHUM
  // credito foi gravado (a RPC inteira rolou de volta).
  expect(await linhaDoTitulo(db, tB.id)).toEqual({ valor: '1000.00', efetivada: false });
  const { rows: cred } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_creditos where fatura_id = $1`,
    [faturaB],
  );
  expect(cred[0].n).toBe(0);

  //  O MODO SILENCIOSO do mesmo defeito: com a FK em `cascade`, o mesmo credito
  // PASSA, apaga o titulo e leva a baixa de R$ 300 junto -- sem erro nenhum.
  const antes = await contarBaixas(db, c.espaco);
  expect(antes).toBe(2); // ancora: as duas baixas existem
  await fkVirarCascade(db);
  const cr2 = await creditar(db, c, faturaB, tB.id, 1000);
  expect(cr2.efeito).toBe('titulo_removido');
  expect(await linhaDoTitulo(db, tB.id)).toBeNull();
  expect(await contarBaixas(db, c.espaco)).toBe(1); // os R$ 300 sumiram

  // ── (c) ANCORA DA GUARDA 10: ela CONSEGUE levantar 55000. ────────────────
  //  Sem esta perna, o `not.toBe('55000')` de (b) passaria verde mesmo com a
  // guarda inteiramente morta -- e o achado seria sobre o nada. Aqui o titulo e
  // editado A MAO (o caso que a guarda existe para pegar), sem baixa nenhuma.
  const rC = await emitir(db, c, [cb[3].id]);
  const faturaC = await faturaDoNumero(db, c, rC.numero);
  const tC = (await titulosDa(db, faturaC))[0];
  expect(tC.valor).toBe('1000.00');
  await db.query(`update public.transacoes set valor = 900 where id = $1`, [tC.id]);
  const e55 = await erroDe(() => creditar(db, c, faturaC, tC.id, 100));
  expect(e55.code).toBe('55000');
});

// ── P2 -- a D3 anti-dupla-contagem (0064:3790-3841) ────────────────────────

test('P2: a D3 NEUTRALIZA (apaga) a parcela do pedido mesmo com baixa parcial -- a perna `v_t.valor <> v_parcela.valor` que a protegia deixou de disparar', async () => {
  const db = await banco();
  const c = await montarCenario(db);

  //  CONTROLE (ancora positiva): sem baixa nenhuma, a D3 neutraliza as quatro
  // parcelas. Se este bloco ficar vermelho, o cenario nao monta e o resto do
  // teste nao mede nada.
  const ctrl = await contratoDePedidoAprovado(db, c, 4000);
  const vivas = async (pedido: string) =>
    (
      await db.query<{ n: number }>(
        `select count(*)::int as n from public.pedido_parcelas
          where pedido_id = $1 and transacao_id is not null`,
        [pedido],
      )
    ).rows[0].n;
  expect(await vivas(ctrl.pedido)).toBe(4);
  const cbCtrl = await cobrancas(db, ctrl.contrato);
  const rCtrl = await emitir(db, c, [cbCtrl[0].id]);
  expect(rCtrl.parcelas_neutralizadas).toBe(4);
  expect(await vivas(ctrl.pedido)).toBe(0);

  // ── CONTRASTE: a baixa TOTAL nao quebra nada ──────────────────────────────
  //  E ela que localiza o defeito com precisao. Baixa de R$ 1.000 leva o saldo a
  // zero, a projecao vira `efetivada = true` e a D3 MANTEM a parcela pela perna
  // "as ja efetivadas ficam intactas, sempre" -- o desvio deliberado de 8.5.
  // Logo o problema NAO e "o livro de baixas"; e a BAIXA PARCIAL, o unico estado
  // que `efetivada` nao sabe representar.
  const total = await contratoDePedidoAprovado(db, c, 4000);
  const { rows: pT } = await db.query<{ transacao_id: string }>(
    `select transacao_id from public.pedido_parcelas where pedido_id = $1 order by numero`,
    [total.pedido],
  );
  await baixar(db, c, pT[0].transacao_id, 1000);
  expect(await saldo(db, pT[0].transacao_id)).toBe('0.00');
  expect(await linhaDoTitulo(db, pT[0].transacao_id)).toEqual({
    valor: '1000.00',
    efetivada: true,
  });
  const cbTotal = await cobrancas(db, total.contrato);
  const rTotal = await emitir(db, c, [cbTotal[0].id]);
  expect(rTotal.parcelas_neutralizadas).toBe(3); // a baixada foi MANTIDA
  expect(await vivas(total.pedido)).toBe(1);
  expect(await linhaDoTitulo(db, pT[0].transacao_id)).not.toBeNull();

  // ── o caso da baixa parcial ───────────────────────────────────────────────
  const alvo = await contratoDePedidoAprovado(db, c, 4000);
  expect(await vivas(alvo.pedido)).toBe(4);
  const { rows: parc } = await db.query<{ numero: number; valor: string; transacao_id: string }>(
    `select numero, valor::text as valor, transacao_id from public.pedido_parcelas
      where pedido_id = $1 order by numero`,
    [alvo.pedido],
  );
  //  ANCORA: as quatro parcelas valem 1.000 cada -- e este e o titulo de
  // R$ 1.000 do enunciado.
  expect(parc.map((p) => p.valor)).toEqual(['1000.00', '1000.00', '1000.00', '1000.00']);
  const t1 = parc[0].transacao_id;

  await baixar(db, c, t1, 300);
  expect(await saldo(db, t1)).toBe('700.00');
  //  A D3 decide por `v_t.efetivada` e por `v_t.valor <> v_parcela.valor`. Com o
  // modelo novo os dois continuam dizendo "previsao nao realizada, pode apagar":
  // `efetivada` e false (saldo 700 > 0) e o valor de face continua 1.000.
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });

  const cbAlvo = await cobrancas(db, alvo.contrato);
  const e = await erroDe(() => emitir(db, c, [cbAlvo[0].id]));
  expect(CODIGOS_FK).toContain(e.code);

  //  RELEITURA: a emissao INTEIRA rolou de volta -- as quatro parcelas seguem
  // vivas e nenhuma fatura nova nasceu. Faturar aquele contrato virou
  // IMPOSSIVEL enquanto a baixa existir.
  expect(await vivas(alvo.pedido)).toBe(4);
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });

  //  O MODO SILENCIOSO: com a FK em `cascade`, a mesma emissao PASSA, a D3
  // apaga o titulo e a baixa de R$ 300 vai junto -- dinheiro recebido
  // desaparece do livro sem erro nenhum.
  expect(await contarBaixas(db, c.espaco)).toBe(2); // ancora: a total e a parcial
  await fkVirarCascade(db);
  const rAlvo = await emitir(db, c, [cbAlvo[0].id]);
  expect(rAlvo.parcelas_neutralizadas).toBe(4);
  expect(await vivas(alvo.pedido)).toBe(0);
  expect(await linhaDoTitulo(db, t1)).toBeNull();
  //  So a PARCIAL sumiu: a baixa TOTAL sobrevive, porque `efetivada` protegeu
  // o titulo dela. Um por um, o dinheiro que some e exatamente o que
  // `efetivada` nao conseguia representar.
  expect(await contarBaixas(db, c.espaco)).toBe(1);
});

// ── P3 -- `cancelar_fatura` (0064:4069, guarda 6 em `t.efetivada`) ─────────

test('P3: `cancelar_fatura` NAO ve a baixa parcial -- a guarda 6 (`t.efetivada`) deixa passar e o void tenta apagar um titulo com R$ 300 recebidos', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c, 1000);
  const cb = await cobrancas(db, contrato);

  //  CONTROLE (ancora positiva): fatura sem baixa nenhuma anula, apaga o titulo
  // e devolve 1.
  const rCtrl = await emitir(db, c, [cb[1].id]);
  const fCtrl = await faturaDoNumero(db, c, rCtrl.numero);
  const tCtrl = (await titulosDa(db, fCtrl))[0];
  expect(tCtrl.valor).toBe('1000.00');
  expect(await anular(db, c, fCtrl)).toBe(1);
  expect(await linhaDoTitulo(db, tCtrl.id)).toBeNull();

  //  ANCORA DA GUARDA 6: com o titulo EFETIVADO o void recusa com 55000 -- a
  // guarda existe e funciona. E contra ela que a baixa parcial e medida.
  const rEf = await emitir(db, c, [cb[2].id]);
  const fEf = await faturaDoNumero(db, c, rEf.numero);
  const tEf = (await titulosDa(db, fEf))[0];
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tEf.id]);
  const eEf = await erroDe(() => anular(db, c, fEf));
  expect(eEf.code).toBe('55000');
  expect(eEf.message).toContain('recebido');

  // ── o caso da baixa parcial ───────────────────────────────────────────────
  const rB = await emitir(db, c, [cb[3].id]);
  const fB = await faturaDoNumero(db, c, rB.numero);
  const tB = (await titulosDa(db, fB))[0];
  expect(tB.valor).toBe('1000.00'); // ancora
  await baixar(db, c, tB.id, 300);
  expect(await saldo(db, tB.id)).toBe('700.00');

  const e = await erroDe(() => anular(db, c, fB));
  //  O QUE NAO ACONTECEU: a mensagem de dominio da guarda 6 (55000,
  // "titulo ja recebido"). Uma fatura com R$ 300 dentro chegou ate o `delete`.
  expect(e.code).not.toBe('55000');
  expect(CODIGOS_FK).toContain(e.code);

  //  RELEITURA: a fatura NAO foi anulada e o titulo continua la.
  const { rows: st } = await db.query<{ status: string }>(
    `select status::text as status from public.faturas where id = $1`,
    [fB],
  );
  expect(st[0].status).toBe('emitida');
  expect(await linhaDoTitulo(db, tB.id)).toEqual({ valor: '1000.00', efetivada: false });

  //  O MODO SILENCIOSO: com `cascade`, a fatura E ANULADA e os R$ 300 somem.
  expect(await contarBaixas(db, c.espaco)).toBe(1); // ancora
  await fkVirarCascade(db);
  expect(await anular(db, c, fB)).toBe(1);
  expect(await linhaDoTitulo(db, tB.id)).toBeNull();
  expect(await contarBaixas(db, c.espaco)).toBe(0);
});

// ── P4 -- a projecao do cliente (`app/src/lib/agregacao.ts:280-284`) ────────

test('P4: `projecaoFimDoMes` soma o VALOR DE FACE -- mostra R$ 1.000 a receber num titulo que ja recebeu R$ 300 e so deve R$ 700', async () => {
  //  Sem banco: e funcao pura. `dataInicio` e o dia 1 do mes ativo e o titulo
  // venceu ANTES dele -- a unica janela que `projecaoFimDoMes` conta.
  const dataInicio = '2026-09-01';
  const fimDoMes = '2026-09-30';
  const face = { valor: 1000, tipo: 'entrada' as const, data: '2026-08-10', efetivada: false };

  //  ANCORA POSITIVA 1: o titulo ENTRA na janela (se nao entrasse, todo numero
  // abaixo seria zero e o teste passaria sobre o nada).
  const hoje = projecaoFimDoMes([face], 0, dataInicio, fimDoMes);
  expect(hoje.aReceber).toBe(1000);
  expect(hoje.saldoProjetado).toBe(1000);

  //  ANCORA POSITIVA 2: `efetivada: true` zera -- a perna `if (p.efetivada)
  // continue` esta viva.
  expect(projecaoFimDoMes([{ ...face, efetivada: true }], 0, dataInicio, fimDoMes).aReceber).toBe(0);

  //  O NUMERO CERTO seria o SALDO (700), nao o face (1000). Hoje a funcao nao
  // tem como saber: ela so recebe `valor` e `efetivada`, e nenhum dos dois
  // carrega a baixa.
  const SALDO_CORRETO = 700;
  expect(hoje.aReceber).not.toBe(SALDO_CORRETO);

  //  E o que o MODELO ANTIGO mostrava: no desenho de hoje em producao, uma
  // reducao de titulo baixa `transacoes.valor` para 700 e a mesma funcao acerta.
  // A regressao esta na mudanca de significado de `valor`, nao na funcao.
  expect(projecaoFimDoMes([{ ...face, valor: 700 }], 0, dataInicio, fimDoMes).aReceber).toBe(
    SALDO_CORRETO,
  );
});
