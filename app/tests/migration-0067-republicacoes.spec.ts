import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixarParcial,
  semearFaturaComRetencao,
  semearFaturaEmitida,
  tributosDa,
  type Cenario,
} from './helpers/financeiro-fabricas';

/**
 * BLOCO 5 DA 0067 -- AS TRES REPUBLICACOES ensinadas a ler SALDO.
 *
 * `emitir_fatura`, `cancelar_fatura` e `emitir_credito_de_fatura` estao em
 * producao desde 07/09-15/09 e decidiam sobre um BOOLEANO (`efetivada`). Uma
 * baixa PARCIAL e o unico estado que aquele booleano nao sabe representar: o
 * titulo de R$ 1.000 com R$ 300 recebidos fica `efetivada = false` e com o valor
 * de face intacto, entao as tres o liam como "previsao nao realizada, pode
 * apagar" -- e chegavam ao `delete` de um titulo com dinheiro dentro.
 *
 * 🔴 O CASO DA D3 NAO ESTA NESTE ARQUIVO, e a ausencia e deliberada: ele e o
 * `P2` de `prova-titulo-baixas.spec.ts`, que ja monta o unico cenario capaz de
 * exerce-la (contrato VINDO DE PEDIDO APROVADO -- o unico caminho que deixa
 * `pedido_parcelas` vivas) e ja tem o contraste entre baixa TOTAL e PARCIAL que
 * localiza o defeito com precisao. A T5 virou o sinal dele la.
 * Reescrever aqui uma segunda D3, mais pobre, seria duas verdades divergindo.
 *
 * ⚠️ PGlite e PG 18.3 e a producao e PG 17.6: `on delete restrict` viola com
 * `23001` aqui e `23503` la. Nenhuma assercao deste arquivo ESPERA um deles --
 * elas provam o contrario, que o usuario NAO os ve.
 */

const CODIGOS_FK = ['23001', '23503'];

/** `cancelar_fatura` PRECISA do motivo (guarda 8) e de sessao (guarda 1): a
 *  chamada de um argumento nao resolve para funcao nenhuma (42883) e a chamada
 *  como superusuario morre em 28000 antes de qualquer guarda de dominio. */
function anular(db: PGlite, c: Cenario, fatura: string) {
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ n: number }>(`select public.cancelar_fatura($1, $2) as n`, [
      fatura,
      'erro de emissao',
    ]);
    return rows[0].n;
  });
}

type Credito = {
  numero: number;
  efeito: string;
  saldo_do_titulo: string | null;
  retencoes_mantidas: string | number;
};

/** ⚠️ A ASSINATURA VIVA TEM QUATRO PARAMETROS: `(p_fatura, p_titulo, p_valor,
 *  p_motivo)` -- `0062_fiscal.sql:2917-2918`. Tres argumentos nao resolvem para
 *  funcao nenhuma e o teste morreria com 42883, que PARECE defeito da
 *  republicacao e nao e. */
function creditar(db: PGlite, c: Cenario, fatura: string, titulo: string | null, valor: number) {
  return comoUsuario(db, c.gestor, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_credito_de_fatura($1, $2, $3::numeric, $4)::text as r`,
      [fatura, titulo, valor, 'abatimento combinado com o cliente'],
    );
    return JSON.parse(rows[0].r) as Credito;
  });
}

async function statusDa(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ status: string }>(
    `select status::text as status from public.faturas where id = $1`,
    [fatura],
  );
  return rows[0].status;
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

async function contarBaixas(db: PGlite, titulo: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.titulo_baixas where transacao_id = $1`,
    [titulo],
  );
  return rows[0].n;
}

// ── 12.1 -- `cancelar_fatura` (guarda 6) ────────────────────────────────────

test('12.1: cancelar_fatura RECUSA titulo com baixa, com objecao de DOMINIO (nunca erro de FK)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);
  await baixarParcial(db, c.cenario, c.titulo, 300);

  //  ANCORA DO CENARIO: a baixa entrou pela RPC, o saldo caiu e o titulo
  // continua PENDENTE -- e esse `efetivada = false` que cegava a guarda 6.
  expect(await contarBaixas(db, c.titulo)).toBe(1);
  expect(await linhaDoTitulo(db, c.titulo)).toEqual({ valor: '1000.00', efetivada: false });

  const erro = await erroDe(() => anular(db, c.cenario, c.fatura));
  expect(erro.code).toBe('55000');
  // 🔴 A MENSAGEM E DE DOMINIO, e ela distingue esta guarda das vizinhas: a 9
  // ("alterado a mao") e a 10 ("retencao ja paga") tambem sao 55000.
  expect(erro.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(erro.code);

  //  RELEITURA: a fatura continua EMITIDA, o titulo vivo e a baixa no lugar --
  // a RPC inteira rolou de volta.
  expect(await statusDa(db, c.fatura)).toBe('emitida');
  expect(await linhaDoTitulo(db, c.titulo)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.titulo)).toBe(1);

  //  ANCORA POSITIVA: sem baixa nenhuma o void CONTINUA funcionando -- senao
  // este teste passaria verde com `cancelar_fatura` inteiramente morta.
  const limpo = await semearFaturaEmitida(db);
  expect(await anular(db, limpo.cenario, limpo.fatura)).toBeGreaterThan(0);
  expect(await statusDa(db, limpo.fatura)).toBe('cancelada');
  expect(await linhaDoTitulo(db, limpo.titulo)).toBeNull();
  await db.close();
});

test('12.1: cancelar_fatura CONTINUA recusando titulo so com `efetivada` (sem baixa nenhuma)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);
  //  O botao "Conferir" da tela grava `efetivada = true` SEM baixa nenhuma, e
  // existem titulos assim em producao. A guarda pergunta `efetivada` OU baixa:
  // uma perna que perguntasse SO pelo livro DESPROTEGERIA exatamente o caso que
  // a guarda 6 protege hoje.
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [c.titulo]);
  expect(await contarBaixas(db, c.titulo)).toBe(0); // ancora: e a perna de `efetivada`, so

  const erro = await erroDe(() => anular(db, c.cenario, c.fatura));
  expect(erro.code).toBe('55000');
  expect(erro.message).toMatch(/recebid/i);
  expect(await statusDa(db, c.fatura)).toBe('emitida');
  await db.close();
});

// ── 12.1 -- `emitir_credito_de_fatura` (teto + perna `titulo_removido`) ─────

test('12.1: o teto do credito usa o SALDO DO LIVRO -- credito acima do que o cliente ainda deve e recusado com objecao de dominio', async () => {
  //  🔴 O NOME DIZ SO O QUE ESTE TESTE MEDE. A perna `titulo_removido` TAMBEM
  // ganhou a guarda do livro na 0067, mas ela e DEFENSIVA E INALCANCAVEL POR
  // AQUI, e creditar-lhe uma prova seria verde falso:
  //   a guarda 10 exige `v_tx.valor = v_saldo_titulo` no titulo pendente;
  //   com baixa, `v_saldo_livro < v_saldo_titulo`;
  //   logo `p_valor >= v_saldo_titulo` implica `p_valor > v_saldo_livro`, e a
  //   perna B do teto ja levantou antes de a eleicao do efeito acontecer.
  // O 55000 observado abaixo vem SEMPRE da perna B. A perna do
  // `titulo_removido` fica porque o ato daquele ramo e um `delete` de titulo, e
  // `delete` de titulo com dinheiro dentro nao pode depender de nenhuma outra
  // guarda ter funcionado -- fail-closed no ato, nao so na antessala.
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db); // titulo de 1.000
  await baixarParcial(db, c.cenario, c.titulo, 300); // deve 700

  //  O credito de R$ 1.000 e o valor de FACE inteiro -- R$ 300 a mais do que o
  // cliente ainda deve. Antes da 0067 o teto comparava com a soma dos itens
  // (1.000) e DEIXAVA PASSAR, e o efeito eleito era `titulo_removido`, que APAGA
  // a `transacao` com os R$ 300 pendurados nela.
  const excede = await erroDe(() => creditar(db, c.cenario, c.fatura, c.titulo, 1000));
  expect(excede.code).toBe('55000');
  //  A OBJECAO E DE DOMINIO e fala do RECEBIMENTO -- e nao a da guarda 10
  // ("alterado a mao"), que e o outro 55000 desta RPC.
  expect(excede.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(excede.code);

  //  RELEITURA: o titulo continua la, a baixa tambem, e NENHUM credito foi
  // gravado.
  expect(await linhaDoTitulo(db, c.titulo)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.titulo)).toBe(1);
  const { rows: cred } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_creditos where fatura_id = $1`,
    [c.fatura],
  );
  expect(cred[0].n).toBe(0);

  //  ANCORA POSITIVA: credito DENTRO do saldo real passa, reduz o face e
  // preserva a baixa. Sem esta perna o teste passaria com a RPC toda morta.
  const cr = await creditar(db, c.cenario, c.fatura, c.titulo, 100);
  expect(cr.efeito).toBe('titulo_reduzido');
  expect(await linhaDoTitulo(db, c.titulo)).toEqual({ valor: '900.00', efetivada: false });
  expect(await contarBaixas(db, c.titulo)).toBe(1);
  await db.close();
});

test('12.1: emitir_credito_de_fatura MANTEVE o retorno da 0062 (a fase Fiscal NAO regrediu)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);

  //  ANCORA: a apuracao da emissao existe (geracao 1). Sem ela a reapuracao da
  // 0062 nem roda, e a chave abaixo valeria zero por ausencia de maquina --
  // "nao houve" indistinguivel de "nao sei".
  const g1 = await tributosDa(db, c.fatura);
  expect(g1.map((g) => g.geracao)).toEqual([1]);
  expect(g1[0].n).toBeGreaterThan(0);

  const cr = await creditar(db, c.cenario, c.fatura, c.titulo, 50);
  // 🔴 A CHAVE QUE SO A 0062 TEM. Se sumiu, a republicacao partiu da
  // `0060:1534` e reverteu a fase Fiscal EM SILENCIO.
  expect(cr).toHaveProperty('retencoes_mantidas');
  expect(cr.efeito).toBe('titulo_reduzido');

  //  E A MAQUINA DA 0062 RODOU DE VERDADE: a nota de credito gravou a geracao 2
  // inteira sobre a base reduzida. `retencoes_mantidas` presente com a geracao
  // 2 ausente seria a chave sem a funcao atras dela.
  const g2 = await tributosDa(db, c.fatura);
  expect(g2.map((g) => g.geracao)).toEqual([1, 2]);
  await db.close();
});

// ── os titulos de RETENCAO: a guarda 10 do void e o QUINTO caminho ─────────
//
//  Estes dois casos precisam de LUCRO PRESUMIDO com tomador PJ: o Simples
// Nacional de `montarCenario` nao gera titulo de retencao nenhum, e sem titulo
// de retencao no caixa as duas guardas abaixo sao inexercitaveis.

test('12.1: cancelar_fatura RECUSA fatura cujo titulo de RETENCAO tem baixa -- a guarda 10 tem as duas pernas, como a 6', async () => {
  const db = await bancoComMigrationsReais();

  //  ANCORA POSITIVA, e ela vem primeiro: a MESMA fatura de lucro presumido,
  // sem baixa nenhuma, e anulada e leva os titulos de retencao junto (efeito
  // 1-B). Sem esta perna o teste passaria com `cancelar_fatura` morta.
  const limpo = await semearFaturaComRetencao(db);
  expect(limpo.retencoes.length).toBeGreaterThan(0); // ancora do cenario
  expect(await anular(db, limpo.cenario, limpo.fatura)).toBeGreaterThan(0);
  expect(await linhaDoTitulo(db, limpo.retencoes[0])).toBeNull();

  //  E AGORA COM BAIXA PARCIAL NUM TITULO DE RETENCAO. O principal continua
  // limpo, entao a guarda 6 PASSA -- quem tem de barrar e a 10.
  const c = await semearFaturaComRetencao(db);
  await baixarParcial(db, c.cenario, c.retencoes[0], 5);
  expect(await linhaDoTitulo(db, c.titulo)).toEqual({ valor: '1000.00', efetivada: false });

  const erro = await erroDe(() => anular(db, c.cenario, c.fatura));
  expect(erro.code).toBe('55000');
  //  A MENSAGEM E A DA PERNA DA BAIXA -- a segunda das duas da guarda 10 --, e
  // as tres assercoes abaixo a separam das DUAS vizinhas:
  //   fala de RETENCAO (nao e a guarda 6, que fala de titulo recebido);
  //   fala de PARCIAL (e a perna do livro);
  //   e NAO fala de RECOLHIDO nem sugere NOTA DE CREDITO -- essas sao da perna
  //   `efetivada`, e a sugestao seria MENTIRA aqui: a nota de credito recusa
  //   exatamente este estado.
  expect(erro.message).toMatch(/reten/i);
  expect(erro.message).toMatch(/parcial/i);
  expect(erro.message).not.toMatch(/recolhid/i);
  expect(erro.message).not.toMatch(/nota de cr/i);
  expect(CODIGOS_FK).not.toContain(erro.code);

  expect(await statusDa(db, c.fatura)).toBe('emitida');
  expect(await linhaDoTitulo(db, c.retencoes[0])).not.toBeNull();

  //  ANCORA DA OUTRA PERNA: com a retencao EFETIVADA (sem baixa nenhuma) a
  // guarda 10 continua levantando, com a mensagem ANTIGA -- a que fala de
  // RECOLHIDO e oferece a nota de credito, que ali e saida de verdade. Sem esta
  // perna, separar a guarda em duas poderia ter matado a primeira em silencio.
  const pago = await semearFaturaComRetencao(db);
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [pago.retencoes[0]]);
  const erroPago = await erroDe(() => anular(db, pago.cenario, pago.fatura));
  expect(erroPago.code).toBe('55000');
  expect(erroPago.message).toMatch(/recolhid/i);
  expect(erroPago.message).not.toMatch(/parcial/i);
  await db.close();
});

test('12.1: o QUINTO caminho -- a REAPURACAO nao apaga titulo de retencao com baixa, e recusa com objecao de dominio', async () => {
  const db = await bancoComMigrationsReais();

  //  ANCORA POSITIVA: sem baixa nenhuma, a nota de credito passa E a reapuracao
  // roda -- o `delete` dos titulos pendentes acontece e a geracao 2 nasce. E
  // contra ESTE caminho funcionando que a recusa abaixo significa alguma coisa.
  const limpo = await semearFaturaComRetencao(db);
  expect((await tributosDa(db, limpo.fatura)).map((g) => g.geracao)).toEqual([1]);
  const cr = await creditar(db, limpo.cenario, limpo.fatura, limpo.titulo, 100);
  expect(cr.efeito).toBe('titulo_reduzido');
  expect((await tributosDa(db, limpo.fatura)).map((g) => g.geracao)).toEqual([1, 2]);

  //  E AGORA COM BAIXA PARCIAL NUM TITULO DE RETENCAO PENDENTE. O principal
  // esta limpo: a perna B do teto nao alcanca isto, a perna `titulo_removido`
  // tampouco -- as duas olham `v_titulo`, o principal. Quem barra e a guarda da
  // antessala do `delete` da reapuracao.
  const c = await semearFaturaComRetencao(db);
  await baixarParcial(db, c.cenario, c.retencoes[0], 5);
  expect(await linhaDoTitulo(db, c.retencoes[0])).not.toEqual(null);

  const erro = await erroDe(() => creditar(db, c.cenario, c.fatura, c.titulo, 100));
  expect(erro.code).toBe('55000');
  //  MENSAGEM PROPRIA: o dinheiro aqui e do FISCO, e o conserto que o usuario
  // tem de fazer e estornar a baixa da RETENCAO -- nao a do principal. Por isso
  // ela NAO e a frase de `c_recebido`.
  expect(erro.message).toMatch(/reten/i);
  expect(erro.message).toMatch(/baixa/i);
  expect(erro.message).not.toMatch(/saldo em aberto/i);
  expect(CODIGOS_FK).not.toContain(erro.code);

  //  RELEITURA: a RPC inteira rolou de volta -- nenhum credito, a apuracao
  // ainda na geracao 1, o titulo de retencao vivo e a baixa no lugar.
  const { rows: cred } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_creditos where fatura_id = $1`,
    [c.fatura],
  );
  expect(cred[0].n).toBe(0);
  expect((await tributosDa(db, c.fatura)).map((g) => g.geracao)).toEqual([1]);
  expect(await linhaDoTitulo(db, c.retencoes[0])).not.toBeNull();
  expect(await contarBaixas(db, c.retencoes[0])).toBe(1);
  await db.close();
});

// ── a armadilha do `drop function if exists` ────────────────────────────────

test('12.1: as tres republicadas tem UMA assinatura viva cada, sao `security definer` e carregam o marcador `-- 0067`', async () => {
  const db = await bancoComMigrationsReais();
  //  `drop function if exists` com a lista de tipos ERRADA e NO-OP SILENCIOSO --
  // o `if exists` engole o 42883 que `revoke`/`grant` levantariam. O
  // `create or replace` seguinte criaria uma SOBRECARGA VIVA, com a regra velha
  // ainda chamavel. `emitir_fatura` teve DUAS assinaturas na historia (nove
  // tipos hoje, sete na 0060), e e por isso que este teste conta.
  const { rows } = await db.query<{
    proname: string;
    n: number;
    definer: boolean;
    marcada: boolean;
  }>(
    `select p.proname,
            count(*)::int            as n,
            bool_and(p.prosecdef)    as definer,
            bool_and(p.prosrc like '%-- 0067 %') as marcada
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname in ('emitir_fatura', 'cancelar_fatura', 'emitir_credito_de_fatura')
      group by p.proname
      order by p.proname`,
  );
  expect(rows).toEqual([
    { proname: 'cancelar_fatura', n: 1, definer: true, marcada: true },
    { proname: 'emitir_credito_de_fatura', n: 1, definer: true, marcada: true },
    { proname: 'emitir_fatura', n: 1, definer: true, marcada: true },
  ]);

  //  ANCORA QUE DISTINGUE: `saldo_do_titulo` e INVOKER de proposito (bloco 2).
  // Sem esta leitura, `definer: true` acima poderia estar medindo "tudo neste
  // banco e definer" em vez da garantia declarada.
  const { rows: saldo } = await db.query<{ prosecdef: boolean }>(
    `select p.prosecdef from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'saldo_do_titulo'`,
  );
  expect(saldo).toEqual([{ prosecdef: false }]);
  await db.close();
});
