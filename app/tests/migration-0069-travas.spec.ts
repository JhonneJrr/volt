import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixarDireto,
  espacoDeEmpresa,
  saldoDe,
  semearTitulo,
  semearTituloEm,
  semearTituloPessoal,
} from './helpers/financeiro-fabricas';

/**
 * A 0069 -- as TRAVAS DE DINHEIRO que existiam so no app (setor 12).
 *
 * O que esta fase publicou deixou quatro portas abertas no BANCO, e as quatro
 * so eram fechadas pela TELA. Uma chamada direta a API (outro app, um `curl`)
 * passava por cima de todas. Itens 67, 68, 72, 74 e 79 de
 * `docs/PENDENTE-DO-DONO.md`.
 *
 * 🔴 A EPOCA E A DO DISCO (`bancoComMigrationsReais()` sem argumento): este
 * arquivo mede o comportamento DEPOIS da 0069, que e o que vale em producao
 * quando ela for aplicada.
 *
 * 🔴 TODA DATA E RELATIVA A `hoje_no_espaco`, nunca uma constante: a guarda de
 * data futura compara contra o dia de hoje no fuso do calendario do espaco, e
 * um teste com data fixa vira verde ou vermelho pela passagem do tempo.
 *
 * 🔴 `hoje_no_espaco` esta REVOGADA de `authenticated` (0064:4912) -- o teste a
 * le como SUPERUSUARIO, fora de `comoUsuario`.
 */

/** O "hoje" do espaco, pela MESMA funcao que as guardas usam. */
async function hojeNoEspaco(db: PGlite, espaco: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    'select public.hoje_no_espaco($1)::text as d',
    [espaco],
  );
  return rows[0].d;
}

/** `hoje + n` dias, resolvido pelo BANCO (aritmetica de `date`, sem fuso). */
async function hojeMais(db: PGlite, espaco: string, n: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (public.hoje_no_espaco($1) + ($2 || ' days')::interval)::date::text as d`,
    [espaco, String(n)],
  );
  return rows[0].d;
}

/**
 * Fecha uma conciliacao da conta na data dada, ESCREVENDO DIRETO (superusuario).
 *
 * 🔴 Direto, e nao por `fechar_conciliacao`: aquela RPC RECALCULA o saldo e
 * carimba `now()`, e o que estes testes precisam e so do FATO "existe
 * conciliacao fechada nesta data". `conciliacoes` e SELADA para `authenticated`
 * -- o dono da tabela passa por cima da RLS, que e como as fabricas desta fase
 * ja semeiam `titulo_baixas`.
 * 🔴 `fechada_em` E `fechada_por` juntos: `conciliacoes_fechamento_coerente`
 * (0068) barra autor sem fechamento.
 */
async function fecharConciliacaoDireto(
  db: PGlite,
  e: { espaco: string; conta: string; dono: string },
  data: string,
): Promise<void> {
  await db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema,
        fechada_em, fechada_por)
     values ($1, $2, $3::date, 0, 0, now(), $4)`,
    [e.espaco, e.conta, data, e.dono],
  );
}

/** Chama `baixar_titulo` como o usuario dado e devolve o JSON de volta. */
async function baixar(
  db: PGlite,
  c: { espaco: string; conta: string; titulo: string },
  uid: string,
  valor: number,
  data: string | null,
): Promise<{ baixa_id: string; saldo_restante: number; efetivada: boolean }> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.baixar_titulo($1, $2, $3::date, $4)::text as r`,
      [c.titulo, valor, data, c.conta],
    );
    return JSON.parse(rows[0].r) as { baixa_id: string; saldo_restante: number; efetivada: boolean };
  });
}

// ── ITEM 79 -- O GATILHO DE `transacoes` ────────────────────────────────────

/**
 * 🔴 O banco deriva o sinal de TODA baixa pelo tipo ATUAL do titulo
 * (`0068:206`). Trocar o tipo de uma entrada com R$ 300 baixados vira -R$ 300
 * RETROATIVAMENTE -- inclusive dentro de periodo conciliado ja fechado.
 */
test('0069 (item 79): titulo COM baixa nao troca de tipo -- e SEM baixa troca', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);

  // ANCORA POSITIVA, E ELA VEM PRIMEIRO: SEM baixa nenhuma, trocar o tipo PASSA.
  // Sem esta perna, o erro abaixo poderia estar medindo "o gatilho barra tudo".
  const semBaixa = await semearTituloEm(db, c, 400);
  const troca = await db.query(
    `update public.transacoes set tipo = 'saida' where id = $1`,
    [semBaixa.titulo],
  );
  expect(troca.affectedRows).toBe(1);
  const { rows: depois } = await db.query<{ tipo: string }>(
    'select tipo from public.transacoes where id = $1',
    [semBaixa.titulo],
  );
  expect(depois[0].tipo).toBe('saida');

  // Agora o MESMO comando, num titulo que TEM baixa.
  await baixarDireto(db, c, { principal: 300 });
  const erro = await erroDe(() =>
    db.query(`update public.transacoes set tipo = 'saida' where id = $1`, [c.titulo]),
  );
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('o tipo nao muda mais');

  // E o tipo NAO mudou -- releitura, nunca a ausencia de erro como prova.
  const { rows } = await db.query<{ tipo: string }>(
    'select tipo from public.transacoes where id = $1',
    [c.titulo],
  );
  expect(rows[0].tipo).toBe('entrada');
  await db.close();
});

/**
 * 🔴 O piso e `principal + desconto` (a MESMA conta de `saldo_do_titulo`):
 * juros e multa NAO abatem. Abaixo dele o saldo vai a NEGATIVO, o gatilho de
 * projecao marca `efetivada = true` e o titulo some das faixas.
 */
test('0069 (item 79): o valor nao cai abaixo do ja baixado -- e ate ele, cai', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  // R$ 300 de principal + R$ 50 de desconto = R$ 350 ja liquidados. Os R$ 20 de
  // juros NAO entram no piso.
  await baixarDireto(db, c, { principal: 300, desconto: 50, juros: 20 });
  expect(await saldoDe(db, c.titulo)).toBe('650.00');

  const erro = await erroDe(() =>
    db.query('update public.transacoes set valor = 349 where id = $1', [c.titulo]),
  );
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('350.00');

  // Releitura: o valor NAO mudou.
  const { rows } = await db.query<{ valor: string }>(
    'select valor::text as valor from public.transacoes where id = $1',
    [c.titulo],
  );
  expect(rows[0].valor).toBe('1000.00');

  // ANCORA POSITIVA 1: reduzir ATE o piso EXATO passa -- e o titulo liquida.
  // E o que `emitir_credito_de_fatura` faz quando o credito consome o saldo.
  const ok = await db.query('update public.transacoes set valor = 350 where id = $1', [c.titulo]);
  expect(ok.affectedRows).toBe(1);
  expect(await saldoDe(db, c.titulo)).toBe('0.00');

  // ANCORA POSITIVA 2: AUMENTAR o valor continua livre -- a trava e so de piso.
  const sobe = await db.query('update public.transacoes set valor = 900 where id = $1', [c.titulo]);
  expect(sobe.affectedRows).toBe(1);
  expect(await saldoDe(db, c.titulo)).toBe('550.00');
  await db.close();
});

/**
 * 🔴 O APP PESSOAL CONTINUA IDENTICO, e e esta perna que sustenta a decisao do
 * dono de deixa-lo fora da fase: espaco pessoal nao recebe baixa (PERNA 1 da
 * contencao, 0067), logo `v_n = 0` e o gatilho devolve `new` sem olhar nada.
 */
test('0069 (item 79): o gatilho nao toca o app Pessoal nem lancamento sem baixa', async () => {
  const db = await bancoComMigrationsReais();
  const p = await semearTituloPessoal(db, 500);

  // ANCORA: o espaco E pessoal de verdade.
  const { rows: esp } = await db.query<{ pessoal: boolean }>(
    'select pessoal from public.espacos where id = $1',
    [p.espaco],
  );
  expect(esp[0].pessoal).toBe(true);

  const r1 = await db.query('update public.transacoes set valor = 1 where id = $1', [p.titulo]);
  expect(r1.affectedRows).toBe(1);
  const r2 = await db.query(`update public.transacoes set tipo = 'saida' where id = $1`, [p.titulo]);
  expect(r2.affectedRows).toBe(1);
  const { rows } = await db.query<{ valor: string; tipo: string }>(
    'select valor::text as valor, tipo from public.transacoes where id = $1',
    [p.titulo],
  );
  expect(rows[0]).toMatchObject({ valor: '1.00', tipo: 'saida' });
  await db.close();
});

/**
 * A trava vale para o MEMBRO DE CARGO RESTRITO, e nao so para o dono: ela mora
 * no gatilho, que o `update` do cliente atravessa qualquer que seja o cargo.
 *
 * 🔴 O QUE ESTE TESTE **NAO** PROVA, e a distincao custou uma sonda: ele nao
 * prova que o `security definer` do gatilho e necessario. MEDIDO em 21/09
 * (`migration-0069-sondas`, sonda S3): publicando o gatilho como INVOKER, a
 * trava CONTINUA pegando neste mesmo cenario, porque `titulo_baixas_select`
 * (0067:103-110) espelha a visibilidade de `transacoes` -- quem alcanca a linha
 * para edita-la enxerga o livro dela. O definer e a rede para o dia em que
 * `transacoes_update` e `transacoes_select` divergirem; quem o impoe e a
 * assercao M-D.
 */
test('0069 (item 79): a trava vale tambem para o membro de cargo `proprios`', async () => {
  const db = await bancoComMigrationsReais();
  const sufixo = randomUUID().slice(0, 8);
  const base = await espacoDeEmpresa(db, `Acme trava ${sufixo}`);
  const membro = await criarUsuario(db, { email: `membro-${sufixo}@f069.local` });
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'proprios',
             '{lancar,editar_proprio}'::public.permissao_cargo[])
     returning id`,
    [base.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1, $2, 'membro', $3)`,
    [base.espaco, membro, cg[0].id],
  );

  // O titulo e DO MEMBRO (ele o criou), e a baixa e do DONO.
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', 'Do membro', date '2026-09-30', false, $3)
     returning id`,
    [base.espaco, base.conta, membro],
  );
  await baixarDireto(db, { ...base, titulo: t[0].id }, { principal: 400 });

  await comoUsuario(db, membro, async () => {
    // ANCORA DA PREMISSA: ele ALCANCA a propria linha de `transacoes` -- sem
    // isto, o erro abaixo poderia ser a RLS recortando a linha, nao a trava.
    const { rows: minha } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.transacoes where id = $1',
      [t[0].id],
    );
    expect(minha[0].n).toBe(1);

    const erro = await erroDe(() =>
      db.query('update public.transacoes set valor = 100 where id = $1', [t[0].id]),
    );
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('400.00');
  });

  // Releitura como superusuario: nada mudou.
  const { rows } = await db.query<{ valor: string }>(
    'select valor::text as valor from public.transacoes where id = $1',
    [t[0].id],
  );
  expect(rows[0].valor).toBe('1000.00');
  await db.close();
});

// ── ITEM 67 -- `baixar_titulo` ──────────────────────────────────────────────

test('0069 (item 67): baixa com data FUTURA recusa; hoje e passado passam', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const hoje = await hojeNoEspaco(db, c.espaco);
  const ontem = await hojeMais(db, c.espaco, -1);
  const amanha = await hojeMais(db, c.espaco, 1);

  // ANCORA POSITIVA 1 -- ONTEM passa.
  const r1 = await baixar(db, c, c.dono, 100, ontem);
  expect(r1.saldo_restante).toBe(900);

  // ANCORA POSITIVA 2 -- HOJE passa (a fronteira e `>`, nao `>=`).
  const r2 = await baixar(db, c, c.dono, 100, hoje);
  expect(r2.saldo_restante).toBe(800);

  // ANCORA POSITIVA 3 -- a data NULA continua resolvendo por `hoje_no_espaco`.
  const r3 = await baixar(db, c, c.dono, 100, null);
  expect(r3.saldo_restante).toBe(700);
  const { rows: nula } = await db.query<{ d: string }>(
    'select data_baixa::text as d from public.titulo_baixas where id = $1',
    [r3.baixa_id],
  );
  expect(nula[0].d).toBe(hoje);

  // E AMANHA recusa.
  const erro = await erroDe(() => baixar(db, c, c.dono, 100, amanha));
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('data futura');

  // O saldo NAO andou -- releitura, nunca a ausencia de erro como prova.
  expect(await saldoDe(db, c.titulo)).toBe('700.00');
  await db.close();
});

test('0069 (item 67): baixa dentro de conciliacao FECHADA recusa; fora dela passa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const hoje = await hojeNoEspaco(db, c.espaco);
  const ontem = await hojeMais(db, c.espaco, -1);
  const anteontem = await hojeMais(db, c.espaco, -2);

  // O caixa foi conferido e fechado ATE anteontem.
  await fecharConciliacaoDireto(db, c, anteontem);

  // ANCORA POSITIVA 1 -- baixa DEPOIS do fechamento passa.
  const r1 = await baixar(db, c, c.dono, 100, ontem);
  expect(r1.saldo_restante).toBe(900);

  // ANCORA POSITIVA 2 -- e hoje tambem.
  const r2 = await baixar(db, c, c.dono, 100, hoje);
  expect(r2.saldo_restante).toBe(800);

  // E dentro do periodo fechado recusa. `>=` e o criterio LITERAL de
  // `estornar_baixa` (0067:412-418): o PROPRIO dia de referencia ja esta dentro.
  const noDia = await erroDe(() => baixar(db, c, c.dono, 100, anteontem));
  expect(noDia.code).toBe('55000');
  expect(noDia.message).toContain('ja foi fechada');

  const bemAntes = await hojeMais(db, c.espaco, -5);
  const antes = await erroDe(() => baixar(db, c, c.dono, 100, bemAntes));
  expect(antes.code).toBe('55000');

  expect(await saldoDe(db, c.titulo)).toBe('800.00');
  await db.close();
});

/**
 * 🔴 BAIXAR E ESTORNAR TEM DE TER A MESMA FRONTEIRA. Se a baixa aceitasse o dia
 * do fechamento e o estorno o recusasse, existiria uma baixa que ENTRA e NUNCA
 * MAIS SAI, dentro de um caixa que alguem ja assinou. Este teste prova a
 * simetria contra a funcao viva, nao contra o texto.
 */
test('0069 (item 67): a fronteira de periodo fechado e a MESMA em baixar e estornar', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const anteontem = await hojeMais(db, c.espaco, -2);
  const ontem = await hojeMais(db, c.espaco, -1);

  // Uma baixa gravada ANTES de o periodo fechar (escrita direta: a RPC ja
  // recusaria depois do fechamento, e o que se quer aqui e o estado herdado).
  const baixa = await baixarDireto(db, c, { principal: 100, data: anteontem });

  await fecharConciliacaoDireto(db, c, anteontem);

  const estorno = await erroDe(() =>
    comoUsuario(db, c.dono, () =>
      db.query('select public.estornar_baixa($1)', [baixa]),
    ),
  );
  const nova = await erroDe(() => baixar(db, c, c.dono, 100, anteontem));

  // AS DUAS recusam, com o MESMO codigo e a MESMA frase de dominio.
  expect(estorno.code).toBe('55000');
  expect(nova.code).toBe('55000');
  expect(nova.message).toBe(estorno.message);

  // ANCORA POSITIVA: fora do periodo as duas PASSAM.
  const r = await baixar(db, c, c.dono, 100, ontem);
  expect(r.saldo_restante).toBe(800);
  await comoUsuario(db, c.dono, () => db.query('select public.estornar_baixa($1)', [r.baixa_id]));
  expect(await saldoDe(db, c.titulo)).toBe('900.00');
  await db.close();
});

/**
 * 🔴 DUAS BAIXAS SIMULTANEAS -- o teste possivel aqui.
 *
 * O PGlite roda numa conexao so: nao ha como abrir duas transacoes de verdade e
 * medir o bloqueio. O que se prova entao e o que a briefing manda provar nesse
 * caso: que o `for update` esta NO CORPO da funcao viva, LINHA A LINHA e FORA DE
 * COMENTARIO -- porque ele some sem deixar erro nenhum (a funcao compila, roda e
 * devolve numero) e a PERNA 4 do gatilho de contencao volta a ser cega a
 * concorrencia.
 *
 * A ancora positiva e o `insert` no livro: sem ela, "nao tem for update"
 * tambem seria verdade para um corpo vazio.
 */
test('0069: `baixar_titulo` trava a linha do titulo (`for update`) no CODIGO', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ lock: boolean; insere: boolean; travado: boolean }>(
    `select
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'for update' and linha !~ '^\\s*--') as lock,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'insert into public\\.titulo_baixas' and linha !~ '^\\s*--') as insere,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'from public\\.transacoes t where t\\.id = p_transacao'
                  and linha !~ '^\\s*--') as travado
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'baixar_titulo'`,
  );
  // ANCORA POSITIVA: o corpo e o de verdade (le o titulo e escreve no livro).
  expect(rows[0].insere).toBe(true);
  expect(rows[0].travado).toBe(true);
  expect(rows[0].lock).toBe(true);

  //  E a PERNA 4 continua valendo dentro da transacao: duas baixas em sequencia
  // que somadas passam do valor de face sao recusadas. E o que o lock protege
  // em CONCORRENCIA -- aqui ele e provado em SERIE.
  const c = await semearTitulo(db, 1000);
  const hoje = await hojeNoEspaco(db, c.espaco);
  const r1 = await baixar(db, c, c.dono, 600, hoje);
  expect(r1.saldo_restante).toBe(400);
  const erro = await erroDe(() => baixar(db, c, c.dono, 600, hoje));
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('excede o saldo');
  expect(await saldoDe(db, c.titulo)).toBe('400.00');
  await db.close();
});

// ── ITEM 67 -- `transferir_entre_contas` e `pagar_fatura_de_cartao` ─────────

interface CenarioDeTransferencia {
  espaco: string;
  dono: string;
  banco: string;
  caixa: string;
}

async function espacoComDuasContas(db: PGlite): Promise<CenarioDeTransferencia> {
  const base = await espacoDeEmpresa(db, `Acme transf ${randomUUID().slice(0, 6)}`);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Caixa', 'carteira', 0) returning id`,
    [base.espaco],
  );
  return { espaco: base.espaco, dono: base.dono, banco: base.conta, caixa: rows[0].id };
}

const transferir = (db: PGlite, c: CenarioDeTransferencia, data: string) =>
  comoUsuario(db, c.dono, () =>
    db.query(
      `select public.transferir_entre_contas($1, $2, 100, $3::date, 'Aporte')`,
      [c.banco, c.caixa, data],
    ),
  );

test('0069 (item 67): transferencia com data FUTURA recusa; hoje e passado passam', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComDuasContas(db);

  // ANCORA POSITIVA: ontem e hoje passam, e as duas pernas nascem.
  await transferir(db, c, await hojeMais(db, c.espaco, -1));
  await transferir(db, c, await hojeNoEspaco(db, c.espaco));
  const { rows: pernas } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where transferencia_id is not null and espaco_id = $1',
    [c.espaco],
  );
  expect(pernas[0].n).toBe(4);

  const amanha = await hojeMais(db, c.espaco, 1);
  const erro = await erroDe(() => transferir(db, c, amanha));
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('data futura');

  // NENHUMA perna sobrou da tentativa recusada.
  const { rows: depois } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where transferencia_id is not null and espaco_id = $1',
    [c.espaco],
  );
  expect(depois[0].n).toBe(4);
  await db.close();
});

/**
 * 🔴 AS DUAS CONTAS, e nao so a origem: basta UMA delas estar dentro de um
 * fechamento assinado para o extrato conferido mudar depois de conferido.
 */
test('0069 (item 67): transferencia recusa periodo fechado em QUALQUER das duas contas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComDuasContas(db);
  const ontem = await hojeMais(db, c.espaco, -1);
  const anteontem = await hojeMais(db, c.espaco, -2);

  // ANCORA POSITIVA: sem conciliacao nenhuma, anteontem passa.
  await transferir(db, c, anteontem);

  // Fecha SO a conta de DESTINO.
  await fecharConciliacaoDireto(db, { espaco: c.espaco, conta: c.caixa, dono: c.dono }, anteontem);
  const peloDestino = await erroDe(() => transferir(db, c, anteontem));
  expect(peloDestino.code).toBe('55000');
  expect(peloDestino.message).toContain('ja foi fechada');

  // ANCORA POSITIVA 2: FORA do periodo fechado continua passando.
  await transferir(db, c, ontem);

  // E agora SO a de ORIGEM, num espaco novo -- a outra metade da guarda.
  const c2 = await espacoComDuasContas(db);
  const ante2 = await hojeMais(db, c2.espaco, -2);
  await fecharConciliacaoDireto(db, { espaco: c2.espaco, conta: c2.banco, dono: c2.dono }, ante2);
  const pelaOrigem = await erroDe(() => transferir(db, c2, ante2));
  expect(pelaOrigem.code).toBe('55000');

  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where transferencia_id is not null and espaco_id = $1',
    [c2.espaco],
  );
  expect(rows[0].n).toBe(0);
  await db.close();
});

/**
 * 🔴 `pagar_fatura_de_cartao` HERDA as duas guardas, porque delega a
 * `transferir_entre_contas` (0068:1092) -- a mesma heranca que ja lhe da a
 * alcada, a coerencia de espaco e a recusa do espaco pessoal. Este teste mede a
 * heranca, que e o que o briefing manda confirmar.
 */
test('0069 (item 67): pagar fatura de cartao herda data futura e periodo fechado', async () => {
  const db = await bancoComMigrationsReais();
  const base = await espacoDeEmpresa(db, `Acme pag ${randomUUID().slice(0, 6)}`);
  const { rows: cartao } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao Volt', 'cartao', 20, 10) returning id`,
    [base.espaco],
  );
  const ontem = await hojeMais(db, base.espaco, -1);
  const anteontem = await hojeMais(db, base.espaco, -2);
  const amanha = await hojeMais(db, base.espaco, 1);

  //  A COMPRA CAI NO DIA DO FECHAMENTO DO CICLO PEDIDO, e a data sai do BANCO
  // (`ciclo_do_cartao`), nunca de uma constante nem de `hoje - N`: a janela e
  // `(fechamento anterior, fechamento]`, e onde ela cai depende do dia do mes em
  // que a suite roda. Com a data errada a fatura nasce ZERADA e
  // `pagar_fatura_de_cartao` recusa com "fatura sem valor a pagar" ANTES de
  // chegar as guardas herdadas -- que sao o que este teste mede.
  const { rows: fech } = await db.query<{ d: string }>(
    `select public.ciclo_do_cartao(20::smallint, public.hoje_no_espaco($1))::text as d`,
    [base.espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 300, 'saida', $3::date, true, $4)`,
    [base.espaco, cartao[0].id, fech[0].d, base.dono],
  );
  //  A REFERENCIA VAI RESOLVIDA DE FORA: `hoje_no_espaco` esta REVOGADA de
  // `authenticated` (0064:4912) e chama-la dentro de `comoUsuario` da 42501.
  const hoje = await hojeNoEspaco(db, base.espaco);
  const fatura = await comoUsuario(db, base.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      'select public.gerar_fatura_de_cartao($1, $2::date) as id',
      [cartao[0].id, hoje],
    );
    return rows[0].id;
  });
  expect(fatura).toMatch(/^[0-9a-f-]{36}$/);

  const pagar = (data: string) =>
    comoUsuario(db, base.dono, () =>
      db.query('select public.pagar_fatura_de_cartao($1, $2, $3::date)', [
        fatura, base.conta, data,
      ]),
    );

  const futuro = await erroDe(() => pagar(amanha));
  expect(futuro.code).toBe('22023');
  expect(futuro.message).toContain('data futura');

  await fecharConciliacaoDireto(db, { espaco: base.espaco, conta: base.conta, dono: base.dono }, anteontem);
  const fechado = await erroDe(() => pagar(anteontem));
  expect(fechado.code).toBe('55000');
  expect(fechado.message).toContain('ja foi fechada');

  // A fatura NAO ficou carimbada por nenhuma das duas tentativas.
  const { rows: meio } = await db.query<{ paga: string | null }>(
    'select paga_em::text as paga from public.fatura_de_cartao where id = $1',
    [fatura],
  );
  expect(meio[0].paga).toBeNull();

  // ANCORA POSITIVA: ONTEM (fora do periodo fechado, nao futuro) PAGA.
  await pagar(ontem);
  const { rows: fim } = await db.query<{ paga: string | null; transf: string | null }>(
    `select paga_em::text as paga, transferencia_id::text as transf
       from public.fatura_de_cartao where id = $1`,
    [fatura],
  );
  expect(fim[0].paga).not.toBeNull();
  expect(fim[0].transf).not.toBeNull();
  await db.close();
});

// ── ITENS 72 e 74 -- a view e a publicacao ─────────────────────────────────

/**
 * 🔴 `criado_por` ENTRA NO FIM da lista, e a ordem das colunas antigas NAO muda:
 * `create or replace view` so aceita acrescentar ao fim, e o cliente le a view
 * por nome -- mas uma reordenacao silenciosa quebraria qualquer `select *`
 * posicional e o proprio comando abortaria com 42P16.
 */
test('0069 (item 72): `titulos_em_aberto` projeta `criado_por` como ULTIMA coluna', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ attname: string }>(
    `select a.attname
       from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
        and c.relkind = 'v' and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
  );
  // A LISTA INTEIRA, na ordem: a paridade cobre reordenacao e coluna perdida,
  // que uma checagem de "tem criado_por" nao cobriria.
  expect(rows.map((r) => r.attname)).toEqual([
    'id', 'espaco_id', 'setor_id', 'conta_id', 'tipo', 'data', 'descricao',
    'valor', 'saldo', 'efetivada', 'fornecedor_id', 'transferencia_id', 'criado_por',
  ]);

  // E `security_invoker` SOBREVIVEU ao `create or replace` -- sem ele a view
  // devolveria titulo de OUTRA empresa em silencio.
  const { rows: opt } = await db.query<{ invoker: boolean }>(
    `select exists (select 1 from unnest(c.reloptions) as o(opcao)
                     where o.opcao ~* '^security_invoker=(true|on|yes|1)$') as invoker
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'titulos_em_aberto'`,
  );
  expect(opt[0].invoker).toBe(true);
  await db.close();
});

/**
 * 🔴 O VALOR DA COLUNA E O AUTOR DE VERDADE, e a view continua recortada pela
 * RLS de `transacoes`: quem nao alcanca a linha nao ve `criado_por` nenhum.
 */
test('0069 (item 72): `criado_por` na view devolve o autor, e a RLS continua valendo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await semearTitulo(db, 1000, 'Acme 069 A');
  const b = await semearTitulo(db, 1000, 'Beta 069 B');

  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string; criado_por: string | null; saldo: string }>(
      'select id, criado_por, saldo::text as saldo from public.titulos_em_aberto order by id',
    );
    // ANCORA POSITIVA: ele ve a PROPRIA linha, com o autor e o saldo.
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(a.titulo);
    expect(rows[0].criado_por).toBe(a.dono);
    expect(rows[0].saldo).toBe('1000.00');
  });

  // E o dono do espaco B nao alcanca a linha do A -- nem para ler o autor dela.
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.titulos_em_aberto where id = $1',
      [a.titulo],
    );
    expect(rows[0].n).toBe(0);
  });
  await db.close();
});

test('0069 (item 74): `titulo_baixas` entra na publicacao do Realtime', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ tablename: string }>(
    `select t.tablename from pg_catalog.pg_publication_tables t
      where t.pubname = 'supabase_realtime' and t.schemaname = 'public'
      order by t.tablename`,
  );
  const nomes = rows.map((r) => r.tablename);
  expect(nomes).toContain('titulo_baixas');
  // ANCORA POSITIVA: a publicacao nao foi zerada nem recriada -- as tabelas que
  // a 0008/0019 ja publicavam continuam la.
  expect(nomes).toContain('transacoes');

  //  IDEMPOTENTE: a tabela entra UMA vez. `add table` repetido daria 42710 e
  // abortaria a migration; o `not exists` do bloco 7 e o que impede.
  expect(nomes.filter((n) => n === 'titulo_baixas')).toHaveLength(1);
  await db.close();
});

// ── O BLOCO M, medido do lado de FORA ──────────────────────────────────────

const FAMILIA_0069 = [
  'baixar_titulo', 'emitir_credito_de_fatura', 'gerar_fatura_de_cartao',
  'tg_transacoes_trava_com_baixa', 'transferir_entre_contas',
];

test('0069 (M-A/M-B): as 5 funcoes da familia tem UMA assinatura e o marcador `-- 0069 `', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string; n: number; marcada: boolean }>(
    `select p.proname, count(*)::int as n,
            bool_and(exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                              where linha ~ '^\\s*-- 0069 ')) as marcada
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      group by p.proname order by p.proname`,
    [FAMILIA_0069],
  );
  // ANCORA POSITIVA: as 5 EXISTEM.
  expect(rows.map((r) => r.proname)).toEqual([...FAMILIA_0069].sort());
  expect(rows.filter((r) => r.n !== 1)).toEqual([]);
  expect(rows.filter((r) => !r.marcada)).toEqual([]);

  // E NINGUEM FORA DA LISTA carrega o marcador.
  const { rows: todas } = await db.query<{ proname: string }>(
    `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                     where linha ~ '^\\s*-- 0069 ')
      order by p.proname`,
  );
  expect(todas.map((r) => r.proname)).toEqual([...FAMILIA_0069].sort());
  await db.close();
});

/**
 * 🔴 O MARCADOR ANTERIOR FICA. As assercoes que a 0067 e a 0068 ja publicaram
 * (e os specs delas) medem `prosrc like '%-- 0068 %'`: apagar a linha de
 * procedencia deixaria aquelas redes vermelhas sem nenhum defeito real.
 */
test('0069: a republicacao PRESERVA o marcador de procedencia (0067 / 0068)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string; m67: boolean; m68: boolean }>(
    `select p.proname,
            p.prosrc like '%-- 0067 %' as m67,
            p.prosrc like '%-- 0068 %' as m68
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [['baixar_titulo', 'emitir_credito_de_fatura', 'gerar_fatura_de_cartao', 'transferir_entre_contas']],
  );
  expect(rows).toEqual([
    { proname: 'baixar_titulo', m67: true, m68: false },
    { proname: 'emitir_credito_de_fatura', m67: true, m68: false },
    { proname: 'gerar_fatura_de_cartao', m67: false, m68: true },
    { proname: 'transferir_entre_contas', m67: false, m68: true },
  ]);
  await db.close();
});

test('0069 (M-D): o gatilho e `before update of valor, tipo`, `for each row`, definer', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{
    tgname: string; row: boolean; before: boolean; upd: boolean; cols: number;
    secdef: boolean; cfg: string | null;
  }>(
    `select g.tgname,
            (g.tgtype & 1) = 1   as row,
            (g.tgtype & 2) = 2   as before,
            (g.tgtype & 16) = 16 as upd,
            array_length(g.tgattr::int[], 1) as cols,
            p.prosecdef as secdef,
            array_to_string(p.proconfig, '|') as cfg
       from pg_trigger g
       join pg_class c on c.oid = g.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
       join pg_proc p on p.oid = g.tgfoid
      where n.nspname = 'public' and c.relname = 'transacoes'
        and not g.tgisinternal and g.tgname = 'tg_transacoes_trava_com_baixa'`,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ row: true, before: true, upd: true, cols: 2, secdef: true });
  expect(rows[0].cfg).toMatch(/^search_path=(|"")$/);

  //  AS DUAS COLUNAS SAO `valor` e `tipo`, pelo nome -- `cols: 2` sozinho
  // passaria com o par errado.
  const { rows: nomes } = await db.query<{ attname: string }>(
    `select a.attname
       from pg_trigger g
       join pg_class c on c.oid = g.tgrelid
       cross join lateral unnest(g.tgattr::int[]) as k(num)
       join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.num
      where c.relname = 'transacoes' and g.tgname = 'tg_transacoes_trava_com_baixa'
      order by a.attname`,
  );
  expect(nomes.map((r) => r.attname)).toEqual(['tipo', 'valor']);
  await db.close();
});

test('0069 (M-F): nenhuma funcao da 0069 tem execute para `anon` ou `PUBLIC`', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{
    proname: string; auth: boolean; anon: boolean; publico: boolean;
  }>(
    `select p.proname,
            has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
            has_function_privilege('anon', p.oid, 'EXECUTE')          as anon,
            exists (select 1
                      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE') as publico
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FAMILIA_0069],
  );
  expect(rows).toHaveLength(5);
  // ANCORA POSITIVA: as QUATRO RPCs SAO chamaveis por `authenticated`. Sem ela,
  // "ninguem tem execute" passaria com a funcao inteiramente inacessivel.
  expect(rows.filter((r) => r.proname !== 'tg_transacoes_trava_com_baixa').every((r) => r.auth))
    .toBe(true);
  // O gatilho nao recebe grant de ninguem -- e mesmo assim DISPARA (provado
  // pelos testes do item 79 acima): o privilegio e conferido no `create
  // trigger`, nunca no disparo.
  expect(rows.find((r) => r.proname === 'tg_transacoes_trava_com_baixa')?.auth).toBe(false);
  expect(rows.filter((r) => r.anon)).toEqual([]);
  expect(rows.filter((r) => r.publico)).toEqual([]);
  await db.close();
});

/**
 * 🔴 A DIVIDA 257 FECHADA: `emitir_credito_de_fatura` era a excecao explicita do
 * M-I da 0068 ("usa `current_date` de verdade, herdado da 0060/0062"). Linha a
 * linha e fora de comentario -- os corpos falam de `current_date` em COMENTARIO,
 * dizendo justamente para nao usa-la.
 */
test('0069 (M-G, divida 257): nenhuma funcao da 0069 usa `current_date` no codigo', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string; usa: boolean; cita: boolean }>(
    `select p.proname,
            exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                     where linha ~ 'current_date' and linha !~ '^\\s*--') as usa,
            exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                     where linha ~ 'hoje_no_espaco' and linha !~ '^\\s*--') as cita
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [['baixar_titulo', 'emitir_credito_de_fatura', 'transferir_entre_contas']],
  );
  // ANCORA POSITIVA: as tres CHAMAM `hoje_no_espaco` no codigo.
  expect(rows.filter((r) => !r.cita)).toEqual([]);
  expect(rows.filter((r) => r.usa)).toEqual([]);
  await db.close();
});
