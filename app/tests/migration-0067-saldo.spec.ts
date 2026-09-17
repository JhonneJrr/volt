import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixarDireto as baixar, efetivadaDe, saldoDe as saldo,
  semearTitulo, semearTituloPessoal,
} from './helpers/financeiro-fabricas';

test('12.1: o desconto ABATE o saldo e o titulo liquida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  // ANCORA POSITIVA: antes de qualquer baixa o saldo e o valor de face.
  expect(await saldo(db, c.titulo)).toBe('1000.00');

  await baixar(db, c, { principal: 950, desconto: 50 });

  expect(await saldo(db, c.titulo)).toBe('0.00');
  const { rows } = await db.query<{ efetivada: boolean }>(
    'select efetivada from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0].efetivada).toBe(true);
  await db.close();
});

test('12.1: juros e multa NAO abatem o saldo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 300, juros: 25, multa: 10 });
  // 1000 - 300 = 700. Os 35 de acessorio nao entram na conta do titulo.
  expect(await saldo(db, c.titulo)).toBe('700.00');
  await db.close();
});

/**
 * 🔴 AS CINCO SAIDAS DA CONTENCAO USAM O MESMO `22023`, ENTAO O CODIGO NAO
 * IDENTIFICA QUEM DISPAROU. Cada teste abaixo assere TAMBEM a mensagem, que e
 * distinta por perna. Sem isso, um cenario montado torto passaria verde pela
 * perna errada -- o teste do espaco PESSOAL, por exemplo, ficaria verde se
 * quem recusasse fosse a PERNA 3 (conta de outro espaco).
 */
const MSG = {
  nulo: 'baixa com campo obrigatorio nulo',
  pessoal: 'titulo de espaco pessoal nao recebe baixa nesta fase',
  espaco: 'a baixa e de outro espaco que o titulo',
  conta: 'a conta e de outro espaco que o titulo',
  excede: 'excede o saldo do titulo',
} as const;

test('12.1: PERNA 4 -- baixa maior que o saldo e RECUSADA (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 700 });
  expect(await saldo(db, c.titulo)).toBe('300.00');   // ancora positiva

  const erro = await erroDe(() => baixar(db, c, { principal: 400 }));
  expect(erro.code).toBe('22023');
  //  A MENSAGEM diz que foi a PERNA 4, e o `400.00` prova que o parametro do
  // `raise` interpola (mensagem crua passaria no `toContain` do resto).
  expect(erro.message).toContain(MSG.excede);
  expect(erro.message).toContain('400.00');
  expect(await saldo(db, c.titulo)).toBe('300.00');   // e nada mudou
  await db.close();
});

test('12.1: PERNA 1 -- baixa em espaco PESSOAL e RECUSADA (o app Pessoal nao muda)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000);
  const erro = await erroDe(() => baixar(db, c, { principal: 100 }));
  expect(erro.code).toBe('22023');
  //  Sem esta linha o teste ficaria verde se quem recusasse fosse a PERNA 3.
  expect(erro.message).toContain(MSG.pessoal);
  await db.close();
});

test('12.1: PERNA 2 -- baixa com espaco_id de OUTRO espaco e RECUSADA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const outra = await semearTitulo(db, 500);

  //  O TITULO e a CONTA sao os certos; so o `espaco_id` da BAIXA vem de outro
  // espaco. E o unico arranjo que chega na PERNA 2: trocar a conta pararia
  // antes, na PERNA 3.
  const erro = await erroDe(() =>
    baixar(db, { ...c, espaco: outra.espaco }, { principal: 100 }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain(MSG.espaco);
  expect(erro.message).not.toContain(MSG.conta);   // nao foi a PERNA 3
  await db.close();
});

test('12.1: PERNA 3 -- baixa com conta de OUTRO espaco e RECUSADA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const outra = await semearTitulo(db, 500);
  const erro = await erroDe(() =>
    baixar(db, { ...c, conta: outra.conta }, { principal: 100 }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain(MSG.conta);
  expect(erro.message).not.toContain(MSG.espaco);   // nao foi a PERNA 2
  await db.close();
});

/**
 * 12.1 -- A GUARDA DE NULO E A PORTA; O `not null` DA COLUNA E A REDE.
 * `desconto` e a unica coluna que entra em CALCULO de guarda (PERNA 4). Nulo,
 * ele faria a soma inteira virar NULL e a PERNA 4 nao entraria no ramo.
 * 🔴 A ASSERCAO E `22023`, NAO `23502`, DE PROPOSITO: 22023 prova que o GATILHO
 * barrou; 23502 provaria que quem barrou foi a constraint -- rede, nao porta.
 */
test('12.1: GUARDA DE NULO -- desconto nulo e barrado pelo GATILHO (22023), nao pela constraint', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);

  const inserir = (desconto: number | null) =>
    db.query(
      `insert into public.titulo_baixas
         (espaco_id, transacao_id, data_baixa, valor_principal, desconto, conta_id, origem, criado_por)
       values ($1, $2, date '2026-09-20', 100, $3, $4, 'manual', $5)`,
      [c.espaco, c.titulo, desconto, c.conta, c.dono],
    );

  //  ANCORA POSITIVA: o MESMO insert, com desconto 0, PASSA. Sem ela, um
  // `insert` malformado (coluna a mais, tipo errado) tambem daria erro e o
  // teste passaria medindo outra coisa.
  await inserir(0);
  expect(await saldo(db, c.titulo)).toBe('900.00');

  const erro = await erroDe(() => inserir(null));
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain(MSG.nulo);
  expect(await saldo(db, c.titulo)).toBe('900.00');   // e nada entrou
  await db.close();
});

/**
 * 12.1 -- A FORMULA ESTA ESCRITA EM DOIS LUGARES, E ESTE TESTE PRENDE OS DOIS.
 *
 * `saldo_do_titulo` define `saldo = face - sum(principal + desconto)`, e a
 * PERNA 4 RECALCULA a mesma conta inline (ela precisa, para excluir a propria
 * linha num `update`). Hoje as duas concordam -- e nada impedia que
 * divergissem em silencio: mudar so a funcao deixaria a perna 4 aceitando
 * baixa que leva o saldo a negativo.
 *
 * O cenario abaixo so passa inteiro se AS DUAS codificacoes contarem o
 * desconto. Cada assercao prende um termo diferente:
 *  1. o saldo depois da baixa 1 prende o `desconto` de `saldo_do_titulo`;
 *  2. a recusa da baixa 2 prende o `desconto` dentro do `v_ja` (as OUTRAS linhas);
 *  3. a recusa da baixa 3 prende o `new.desconto` (a linha que esta entrando);
 *  4. a ACEITACAO da baixa 4, no limite exato, prova que o gatilho nao virou
 *     "recusa tudo" -- sem ela, as duas recusas acima passariam com a perna 4
 *     quebrada para sempre fechada.
 */
test('12.1: a formula do saldo e a da PERNA 4 sao a MESMA conta (desconto nas duas)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  expect(await saldo(db, c.titulo)).toBe('1000.00');          // ancora

  // (1) 500 de principal + 400 de desconto abatem 900. Se a FUNCAO ignorasse o
  //     desconto, aqui daria '500.00'.
  await baixar(db, c, { principal: 500, desconto: 400 });
  expect(await saldo(db, c.titulo)).toBe('100.00');
  expect(await efetivadaDe(db, c.titulo)).toBe(false);        // ainda em aberto

  // (2) restam 100. Uma baixa de 150 de principal puro excede -- MAS so se o
  //     `v_ja` da perna 4 tiver contado os 400 de desconto da linha anterior.
  //     Sem isso, `v_ja` seria 500 e 500+150 nao passaria de 1000: ACEITARIA.
  const e2 = await erroDe(() => baixar(db, c, { principal: 150 }));
  expect(e2.code).toBe('22023');
  expect(e2.message).toContain(MSG.excede);

  // (3) 60 + 60 = 120 tambem excede os 100 que restam -- mas so se o
  //     `new.desconto` entrar na soma. Sem ele, seria 900+60 = 960: ACEITARIA.
  const e3 = await erroDe(() => baixar(db, c, { principal: 60, desconto: 60 }));
  expect(e3.code).toBe('22023');
  expect(e3.message).toContain(MSG.excede);

  // (4) ANCORA POSITIVA NO LIMITE: 40 + 60 = exatamente os 100 que restam.
  //     PASSA, zera o saldo e a projecao vira `efetivada`.
  await baixar(db, c, { principal: 40, desconto: 60 });
  expect(await saldo(db, c.titulo)).toBe('0.00');
  expect(await efetivadaDe(db, c.titulo)).toBe(true);
  await db.close();
});

/**
 * 12.1 -- SEGURANCA DO SALDO. `saldo_do_titulo` NAO pode ser `security definer`:
 * a view `titulos_em_aberto` (T12-bis) e `security_invoker = true` e chama esta
 * funcao, entao quem precisa do `execute` e QUEM CONSULTA -- `revoke execute
 * from authenticated` deixaria a view inutil para todo mundo. A porta certa e a
 * funcao ser INVOKER: assim o corpo dela sofre a RLS de `transacoes` e de
 * `titulo_baixas`, e o recorte por espaco vem de graca, sem grant nenhum.
 *
 * O caminho INTERNO nao sofre com isso: o gatilho de projecao e as RPCs sao
 * elas mesmas `security definer`, entao quando chamam esta funcao o
 * `current_user` ja e o dono das tabelas, que passa por cima da RLS.
 */
test('12.1: SEGURANCA -- o saldo respeita a RLS de QUEM CHAMA (a funcao e invoker)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await semearTitulo(db, 1000, 'Acme RLS');
  const b = await semearTitulo(db, 500, 'Beta RLS');
  await baixar(db, a, { principal: 300 });

  //  ANCORA POSITIVA 1 -- o cenario montou: como superusuario o saldo e 700.
  expect(await saldo(db, a.titulo)).toBe('700.00');

  //  ANCORA POSITIVA 2 -- o DONO do espaco A le o proprio saldo, e o numero vem
  // CERTO, com a baixa parcial dentro. Se a RLS de `titulo_baixas` escondesse a
  // baixa do proprio dono, isto daria '1000.00' -- silenciosamente errado.
  expect(await comoUsuario(db, a.dono, () => saldo(db, a.titulo))).toBe('700.00');

  //  O FURO QUE ESTA SENDO FECHADO -- quem so pertence ao espaco B nao alcanca
  // o titulo do A nem pela funcao crua, com o uuid na mao.
  //  A FORMA EXATA DO RECUO, MEDIDA 17/09 (nao presumida): NAO e erro e NAO e
  // zero linhas. A chamada devolve UMA linha com NULL dentro -- a RLS de
  // `transacoes` recorta a linha, o `select` do corpo nao acha nada e a funcao
  // `language sql` devolve nulo. Antes do conserto esta mesma chamada devolvia
  // '700.00', o valor exato do titulo do outro espaco.
  const cru = await comoUsuario(db, b.dono, () =>
    db.query<{ s: string | null }>('select public.saldo_do_titulo($1)::text as s', [a.titulo]),
  );
  expect(cru.rows).toHaveLength(1);
  expect(cru.rows[0].s).toBeNull();

  //  ANCORA POSITIVA 3 -- e o MESMO usuario B le o proprio titulo. Sem esta
  // perna, uma sessao quebrada (papel errado, GUC vazio) devolveria null acima
  // e o teste passaria verde sobre o nada.
  expect(await comoUsuario(db, b.dono, () => saldo(db, b.titulo))).toBe('500.00');
  await db.close();
});

test('12.1: lancamento SEM baixa nenhuma continua intocado (o app Pessoal)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000, { efetivada: true });
  // O gatilho vive em titulo_baixas: sem baixa, ninguem toca em `efetivada`.
  const { rows } = await db.query<{ efetivada: boolean; valor: string }>(
    'select efetivada, valor from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0]).toMatchObject({ efetivada: true, valor: '1000.00' });
  expect(await efetivadaDe(db, c.titulo)).toBe(true);
  await db.close();
});
