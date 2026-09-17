import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixarDireto,
  cobrancas,
  contratoDePedidoAprovado,
  contratoVigenteComPlano,
  emitir,
  faturaDoNumero,
  montarCenario,
  type Cenario,
} from './helpers/financeiro-fabricas';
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
 * ATENCAO -- P1, P2 e P3 JA VIRARAM DE SINAL (T5, 17/09). Eles nasceram medindo
 * o comportamento QUEBRADO -- as tres RPCs de producao (`emitir_credito_de_fatura`,
 * a D3 de `emitir_fatura`, `cancelar_fatura`) eram CEGAS ao livro de baixas e
 * chegavam ao `delete` de um titulo com dinheiro dentro. O BLOCO 5 da 0067
 * republicou as tres lendo `public.saldo_do_titulo` e o livro, e daqui em diante
 * estes tres testes provam o CONSERTO: onde havia `not.toBe('55000')` e
 * `CODIGOS_FK).toContain`, ha agora 55000 com mensagem de dominio.
 * 🔴 `fkVirarCascade` SAIU junto: ela media o MODO SILENCIOSO de um defeito que
 * deixou de existir, e um teste permanente que adultera o schema e convite a
 * falso verde.
 * O P4 continua medindo o comportamento antigo: `projecaoFimDoMes` so muda na T16.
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

// ── fabricas: MORAM EM `helpers/financeiro-fabricas.ts` DESDE A T5 ──────────
//
//  `montarCenario`, `dataSql`/`mes`/`dia`, `vigorar`, `contratoVigenteComPlano`,
// `cobrancas`, `contratoDePedidoAprovado`, `emitir` e `faturaDoNumero` foram
// RECORTADAS para o helper porque `migration-0067-republicacoes.spec.ts` precisa
// das mesmas, e importar de um `.spec.ts` registraria os `test()` deste arquivo
// de novo la. Nada mudou de corpo.

// ── as tres RPCs sob prova (`emitir` tambem vive no helper desde a T5) ──────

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

//  🔴 `fkVirarCascade` SAIU NA T5, junto com as duas chamadas dela. Ela trocava
// `on delete restrict` por `cascade` para medir o MODO SILENCIOSO de um defeito
// que agora NAO EXISTE: as tres RPCs recusam por DOMINIO (55000) antes de
// chegar a qualquer `delete`, entao adulterar a FK nao muda mais nada. Manter um
// cenario que adultera o schema num teste permanente e convidar um falso verde.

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

test('P1 (consertado): o teto do credito usa o SALDO REAL, e titulo com baixa NAO e removido', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c, 1000);
  const cb = await cobrancas(db, contrato);

  // ── (a) ANCORA POSITIVA: credito DENTRO do saldo real continua passando. ──
  const rA = await emitir(db, c, [cb[1].id]);
  const faturaA = await faturaDoNumero(db, c, rA.numero);
  const tA = (await titulosDa(db, faturaA))[0];
  expect(tA.valor).toBe('1000.00'); // ancora
  await baixar(db, c, tA.id, 300);
  expect(await saldo(db, tA.id)).toBe('700.00');

  //  A guarda 10 continua comparando `v_tx.valor` (1000, o face, que a baixa NAO
  // muda) com `v_saldo_titulo` (soma dos itens 1000 menos creditos 0 = 1000).
  // As duas contas seguem SEPARADAS na 0067 -- e por isso nenhum 55000 falso.
  const cr = await creditar(db, c, faturaA, tA.id, 100);
  expect(cr.efeito).toBe('titulo_reduzido');
  expect(await linhaDoTitulo(db, tA.id)).toEqual({ valor: '900.00', efetivada: false });
  expect(await saldo(db, tA.id)).toBe('600.00');

  // ── (b) O DEFEITO NAO VOLTA: 1.000 excede o saldo real de 700. ────────────
  const rB = await emitir(db, c, [cb[2].id]);
  const faturaB = await faturaDoNumero(db, c, rB.numero);
  const tB = (await titulosDa(db, faturaB))[0];
  expect(tB.valor).toBe('1000.00'); // ancora
  await baixar(db, c, tB.id, 300);
  expect(await saldo(db, tB.id)).toBe('700.00');

  const e = await erroDe(() => creditar(db, c, faturaB, tB.id, 1000));
  //  A OBJECAO E DE DOMINIO, e vem ANTES de qualquer delete: 55000, falando de
  // RECEBIMENTO. 23001/23503 na cara do usuario e DEFEITO (spec 5).
  expect(e.code).toBe('55000');
  expect(e.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(e.code);

  //  RELEITURA: o titulo continua la, a baixa tambem, nenhum credito gravado.
  expect(await linhaDoTitulo(db, tB.id)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(2);
  const { rows: cred } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_creditos where fatura_id = $1`,
    [faturaB],
  );
  expect(cred[0].n).toBe(0);

  // ── (c) ANCORA DA GUARDA 10: ela CONTINUA levantando 55000 no caso dela. ──
  //  Sem esta perna, o 55000 de (b) poderia ser o da guarda 10 disparando por
  // outro motivo. Aqui o titulo e editado A MAO, SEM baixa nenhuma -- e a
  // MENSAGEM e outra, o que separa a garantia declarada da vizinha.
  const rC = await emitir(db, c, [cb[3].id]);
  const faturaC = await faturaDoNumero(db, c, rC.numero);
  const tC = (await titulosDa(db, faturaC))[0];
  expect(tC.valor).toBe('1000.00');
  await db.query(`update public.transacoes set valor = 900 where id = $1`, [tC.id]);
  const e55 = await erroDe(() => creditar(db, c, faturaC, tC.id, 100));
  expect(e55.code).toBe('55000');
  expect(e55.message).toMatch(/alterado/i);
  expect(e55.message).not.toMatch(/recebid/i);
});

// ── P2 -- a D3 anti-dupla-contagem (0064:3790-3841) ────────────────────────

test('P2 (consertado): a D3 MANTEM e CONTA a parcela do pedido que tem baixa parcial -- faturar o contrato volta a ser possivel', async () => {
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
  //  `efetivada` continua FALSE (saldo 700 > 0) e o valor de face continua
  // 1.000 -- as duas pernas VELHAS da D3 ainda dizem "previsao nao realizada,
  // pode apagar". Quem muda a resposta e a perna NOVA, que pergunta ao LIVRO.
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(2); // ancora: a total e a parcial

  //  A D3 agora pergunta pelo LIVRO, nao so por `efetivada`: a parcela com
  // R$ 300 dentro e MANTIDA e CONTADA. Faturar o contrato volta a ser possivel.
  const cbAlvo = await cobrancas(db, alvo.contrato);
  const rAlvo = await emitir(db, c, [cbAlvo[0].id]);
  expect(rAlvo.parcelas_neutralizadas).toBe(3);
  expect(rAlvo.parcelas_mantidas).toBe(1);

  //  RELEITURA: a parcela baixada sobreviveu, as outras tres foram
  // neutralizadas, e a baixa de R$ 300 continua no livro.
  expect(await vivas(alvo.pedido)).toBe(1);
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(2);
});

// ── P3 -- `cancelar_fatura` (0064:4069, guarda 6 em `t.efetivada`) ─────────

test('P3 (consertado): `cancelar_fatura` RECUSA a fatura cujo titulo tem baixa, com objecao de dominio', async () => {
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
  //  A guarda 6 agora pergunta `efetivada` OU BAIXA. A objecao e de DOMINIO e
  // vem ANTES do `delete`: 23001/23503 na cara do usuario e DEFEITO.
  expect(e.code).toBe('55000');
  expect(e.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(e.code);

  //  RELEITURA (a parte que importa): a fatura continua EMITIDA e o titulo
  // continua vivo, com a baixa em cima.
  const { rows: st } = await db.query<{ status: string }>(
    `select status::text as status from public.faturas where id = $1`,
    [fB],
  );
  expect(st[0].status).toBe('emitida');
  expect(await linhaDoTitulo(db, tB.id)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(1);

  //  ANCORA DA GUARDA: sem baixa nenhuma, a anulacao CONTINUA funcionando --
  // senao este teste passaria com `cancelar_fatura` inteiramente morta.
  const limpo = await emitir(db, c, [cb[4].id]);
  const fLimpo = await faturaDoNumero(db, c, limpo.numero);
  const tLimpo = (await titulosDa(db, fLimpo))[0];
  expect(await anular(db, c, fLimpo)).toBeGreaterThan(0);
  expect(await linhaDoTitulo(db, tLimpo.id)).toBeNull();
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
