import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';

/**
 * O BLOCO 8 da 0068 -- TRANSFERENCIA ENTRE CONTAS (12.5).
 *
 * 🔴 O ARQUIVO SE CHAMA `migration-0068-...` e nao `-0067-`: a 0067 foi aplicada
 * em producao em 17/09 e e imutavel desde entao (regra do projeto desde a 0052).
 * O que a 0067 deixou pronto e a COLUNA `transacoes.transferencia_id`
 * (`0067:23`, BLOCO 0, em producao) -- as duas funcoes moram na 0068.
 *
 * 🔴 POR QUE ELA EXISTE: hoje transferencia NAO existe, e por isso pagar a
 * fatura do cartao vira dois lancamentos soltos que se anulam -- dois numeros
 * que ninguem amarra, que a DRE conta como receita E como despesa, e que somem
 * do extrato de uma das contas se alguem apagar so um deles.
 */

interface CenarioDeTransferencia {
  espaco: string;
  dono: string;
  origem: string;
  destino: string;
}

/**
 * Espaco de empresa + DUAS contas. Reusa `espacoDeEmpresa` (que ja entrega o
 * dono e a conta 'Banco') em vez de recopiar a semeadura -- a segunda conta e a
 * unica coisa nova aqui, do mesmo jeito que `espacoComCartao` faz na T9.
 */
async function duasContas(db: PGlite, nome: string): Promise<CenarioDeTransferencia> {
  const base = await espacoDeEmpresa(db, nome);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Caixa', 'carteira', 1000) returning id`,
    [base.espaco],
  );
  await fixarPagoEm(db, base.espaco);
  return { espaco: base.espaco, dono: base.dono, origem: base.conta, destino: rows[0].id };
}

/**
 * 🔴 ADAPTADO PELA 0069. Os pagamentos deste arquivo usavam a data FIXA
 * `2026-10-10`, e a 0069 (item 67 da lista do dono) passou a RECUSAR
 * transferencia com data FUTURA -- guarda que `pagar_fatura_de_cartao` herda por
 * delegar a `transferir_entre_contas` (0068:1092). Contra o relogio de hoje
 * aquela data e futura, e os tres testes de pagamento passaram a morrer com "a
 * transferencia nao pode ter data futura".
 *
 * 🔴 O COMPORTAMENTO ANTIGO ERA O ERRADO, e por isso a adaptacao NAO afrouxa
 * nada: pagar uma fatura com data futura carimba `paga_em` sobre dinheiro que
 * ainda nao saiu. O que este arquivo mede continua igual -- o par de pernas, o
 * carimbo, a recusa do segundo pagamento, cartao que nao paga cartao --, so que
 * numa data que EXISTE.
 *
 * 🔴 E ELA VEM DO BANCO, nunca de `new Date()` do Node: a guarda compara com
 * `hoje_no_espaco`, que e o fuso do CALENDARIO do espaco. Ler o relogio do
 * processo faria o teste piscar na virada do dia em UTC.
 *  `hoje_no_espaco` esta REVOGADA de `authenticated` (0064:4912) -- por isso ela
 * e lida aqui, como superusuario, antes de qualquer `comoUsuario`.
 */
let PAGO_EM = `'2026-01-01'`;

async function fixarPagoEm(db: PGlite, espaco: string): Promise<void> {
  const { rows } = await db.query<{ d: string }>(
    'select public.hoje_no_espaco($1)::text as d',
    [espaco],
  );
  PAGO_EM = `'${rows[0].d}'`;
}

const gastoNa = (db: PGlite, c: { espaco: string; dono: string }, conta: string, valor: number, data: string) =>
  db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, $3, 'saida', $4::date, true, $5)`,
    [c.espaco, conta, valor, data, c.dono],
  );

test('12.5: transferir cria DUAS pernas amarradas pelo mesmo transferencia_id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      r: { transferencia_id: string; saida_id: string; entrada_id: string };
    }>(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento') as r`,
      [c.origem, c.destino],
    );
    const { transferencia_id, saida_id, entrada_id } = rows[0].r;
    expect(saida_id).not.toBe(entrada_id);

    const { rows: pernas } = await db.query<{
      id: string;
      tipo: string;
      conta_id: string;
      valor: string;
      efetivada: boolean;
      descricao: string;
    }>(
      `select id, tipo, conta_id, valor::text as valor, efetivada, descricao
         from public.transacoes
        where transferencia_id = $1 order by tipo`,
      [transferencia_id],
    );
    // ANCORA POSITIVA: as duas pernas existem, com o mesmo valor, e sao
    // exatamente as duas que a funcao devolveu.
    expect(pernas).toHaveLength(2);
    expect(pernas[0]).toMatchObject({
      id: entrada_id, tipo: 'entrada', conta_id: c.destino, valor: '250.00', efetivada: true,
    });
    expect(pernas[1]).toMatchObject({
      id: saida_id, tipo: 'saida', conta_id: c.origem, valor: '250.00', efetivada: true,
    });
    // A descricao do usuario chega nas DUAS pernas (e o que o extrato mostra).
    expect(pernas[0].descricao).toBe('Pagamento');
    expect(pernas[1].descricao).toBe('Pagamento');
  });
  await db.close();
});

test('12.5: sem descricao, as duas pernas nascem com o texto padrao -- nunca vazias', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', '   ') as r`,
      [c.origem, c.destino],
    );
    const { rows: d } = await db.query<{ descricao: string }>(
      'select distinct descricao from public.transacoes where transferencia_id = $1',
      [rows[0].r.transferencia_id],
    );
    expect(d).toHaveLength(1);
    expect(d[0].descricao).toBe('Transferencia entre contas');
  });
  await db.close();
});

test('12.5: transferir para a MESMA conta e recusado (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: entre contas diferentes, passa.
    const { rows: ok } = await db.query(
      `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'ok') as r`,
      [c.origem, c.destino],
    );
    expect(ok).toHaveLength(1);

    const erro = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $1, 10, date '2026-09-16', 'nao')`, [
        c.origem,
      ]),
    );
    expect(erro.code).toBe('22023');
    // A MENSAGEM distingue esta guarda da vizinha: as cinco saidas de dominio
    // desta funcao usam o MESMO 22023, e contar so o codigo nao prova qual
    // delas barrou (a licao das cinco assercoes indistinguiveis da Onda A).
    expect(erro.message).toContain('mesma conta');
  });
  await db.close();
});

test('12.5: transferir para conta de OUTRO espaco e recusado (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await duasContas(db, 'Acme transf A');
  const b = await duasContas(db, 'Beta transf B');
  await comoUsuario(db, a.dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'nao')`, [
        a.origem,
        b.destino,
      ]),
    );
    expect(erro.code).toBe('22023');
    expect(erro.message).toContain('espacos diferentes');
    // E NAO foi a RLS nem a FK: o erro e de DOMINIO, levantado pela porta.
    expect(erro.message).not.toContain('violates foreign key');

    // ANCORA POSITIVA: nenhuma perna sobrou de nenhum dos dois lados.
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id is not null',
    );
    expect(rows[0].n).toBe('0');
  });
  await db.close();
});

test('12.5: argumento nulo e valor nao-positivo sao recusados (22023) ANTES de qualquer insert', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    // 🔴 DOUTRINA DO NULO: comparacao com NULL devolve NULL e `if not NULL` nao
    // entra no ramo -- por isso a perna `is null` e EXPLICITA e vem PRIMEIRO.
    const nulo = await erroDe(() =>
      db.query(
        `select public.transferir_entre_contas($1, null::uuid, 10, date '2026-09-16', 'nao')`,
        [c.origem],
      ),
    );
    expect(nulo.code).toBe('22023');
    expect(nulo.message).toContain('origem, destino, valor e data');

    const zero = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $2, 0, date '2026-09-16', 'nao')`, [
        c.origem,
        c.destino,
      ]),
    );
    expect(zero.code).toBe('22023');
    expect(zero.message).toContain('valor positivo');
    // A guarda de valor e da PORTA, nao o `check (valor >= 0)` da coluna
    // (0003:72) -- que aceitaria zero sem reclamar.
    expect(zero.message).not.toContain('check constraint');

    const inexistente = await erroDe(() =>
      db.query(
        `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'nao')`,
        [c.origem, randomUUID()],
      ),
    );
    expect(inexistente.code).toBe('22023');
    expect(inexistente.message).toContain('conta inexistente');

    // ANCORA POSITIVA: nenhuma das quatro recusas deixou meia transferencia.
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where espaco_id = $1',
      [c.espaco],
    );
    expect(rows[0].n).toBe('0');
  });
  await db.close();
});

/**
 * 🔴 AS DUAS PERNAS NASCEM JUNTAS, e isto NAO e assercao de forma: o teste barra
 * a SEGUNDA perna com um gatilho e mede se a PRIMEIRA sobrou. Sem esta prova,
 * "as duas sao atomicas" seria uma frase de comentario -- o corpo plpgsql roda
 * dentro da transacao implicita do comando, e e isso que este teste verifica em
 * vez de assumir.
 *
 * ⚠️ Ele prova o INSERT, e so. O lado do DELETE e outro mecanismo e tem teste
 * proprio ("apagar UMA perna apaga a IRMA") -- a atomicidade do insert nao diz
 * nada sobre apagar depois, e por um tempo o comentario da funcao prometia as
 * duas coisas entregando so esta.
 */
test('12.5: as duas pernas nao NASCEM meio a meio -- com a entrada barrada, a saida nao sobra', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');

  // ANCORA POSITIVA, ANTES do gatilho: a transferencia passa e deixa 2 linhas.
  await comoUsuario(db, c.dono, () =>
    db.query(`select public.transferir_entre_contas($1, $2, 25, date '2026-09-16', 'antes')`, [
      c.origem,
      c.destino,
    ]),
  );
  const contar = async () => {
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where espaco_id = $1',
      [c.espaco],
    );
    return rows[0].n;
  };
  expect(await contar()).toBe('2');

  // O gatilho barra SO a perna de ENTRADA (a segunda a ser inserida).
  await db.exec(`
    create function public.__barrar_entrada_do_teste() returns trigger
    language plpgsql as $t$
    begin
      if new.tipo = 'entrada' and new.transferencia_id is not null then
        raise exception 'barrado pelo teste' using errcode = 'P0001';
      end if;
      return new;
    end;
    $t$;
    create trigger __barrar_entrada_do_teste before insert on public.transacoes
      for each row execute function public.__barrar_entrada_do_teste();`);

  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $2, 99, date '2026-09-16', 'depois')`, [
        c.origem,
        c.destino,
      ]),
    );
    expect(erro.message).toContain('barrado pelo teste');
  });

  // 🔴 A PROVA: continuam sendo 2 linhas -- a saida de 99 NAO existe. Se o
  // banco tivesse gravado a primeira perna e so falhado na segunda, aqui seriam 3.
  expect(await contar()).toBe('2');
  const { rows: sobrou } = await db.query<{ n: string }>(
    `select count(*)::text as n from public.transacoes
      where espaco_id = $1 and valor = 99`,
    [c.espaco],
  );
  expect(sobrou[0].n).toBe('0');

  await db.exec('drop trigger __barrar_entrada_do_teste on public.transacoes;');
  await db.close();
});

/**
 * 🔴🔴 ESCALONAMENTO DE PRIVILEGIO -- os cinco passos, e cada um deles tem regra
 * que o permite. O gatilho do par converte "0 linhas, a policy segurou" em
 * destruicao completa de linha alheia, se o cliente puder PLANTAR o
 * `transferencia_id`.
 *
 * O atacante e `membro`, cargo de escopo `proprios`, com `lancar` e
 * `apagar_lancamento` -- verbos ordinarios -- e SEM escopo `tudo`. O espaco nao
 * tem setor nenhum, que a 0031 chama de "o caminho PADRAO".
 *
 * A porta que ele usava e o `insert`: `transacoes_insert` (0032:304-313) NAO
 * olha `transferencia_id`, e o indice da coluna (0067:28-30) NAO e unique --
 * entao um TERCEIRO membro do "par" entrava. Quem fecha isso e o privilegio de
 * COLUNA do fim do BLOCO 8, molde da protecao de CPF da 0021.
 *
 * ⚠️ E a regra ja estava escrita, sem ninguem impor: `0067:25-26` diz "Quem
 * ESCREVE aqui e `transferir_entre_contas`, NUNCA o cliente". Regra que vive so
 * em comentario nao e regra.
 */
test('12.5: o cliente NAO planta transferencia_id -- a perna alheia nao e destruida por tabela', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme escalada');
  const sufixo = randomUUID().slice(0, 8);
  const atacante = await criarUsuario(db, { email: `atk-${sufixo}@tr068.local` });
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador proprio', 'proprios',
             '{lancar,apagar_lancamento}'::public.permissao_cargo[])
     returning id`,
    [c.espaco],
  );
  //  SEM setor -- o espaco nao tem nenhum, e e esse o caminho padrao da 0031.
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1, $2, 'membro', $3)`,
    [c.espaco, atacante, cg[0].id],
  );

  const transf = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'do dono') as r`,
      [c.origem, c.destino],
    );
    return rows[0].r.transferencia_id;
  });

  await comoUsuario(db, atacante, async () => {
    // PASSO 1 -- ele LE o discriminador do dono. Permitido (0032:285-296), e
    // continua permitido: o conserto e de ESCRITA, nao de leitura.
    const { rows: lido } = await db.query<{ transferencia_id: string }>(
      'select transferencia_id from public.transacoes where transferencia_id = $1 limit 1',
      [transf],
    );
    expect(lido[0].transferencia_id).toBe(transf);

    // PASSO 2 -- o delete DIRETO da linha alheia: a policy segura, 0 linhas.
    // ANCORA: e este zero que o resto do teste existe para manter honesto.
    const direto = await db.query('delete from public.transacoes where transferencia_id = $1', [
      transf,
    ]);
    expect(direto.affectedRows).toBe(0);

    // PASSO 3 -- a PLANTA: uma linha PROPRIA carregando o transferencia_id
    // alheio. E aqui que o ataque morre agora, no privilegio de COLUNA.
    const plantio = await erroDe(() =>
      db.query(
        `insert into public.transacoes
           (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, transferencia_id)
         values ($1, $2, 1, 'saida', 'plantada', date '2026-09-16', true, $3)`,
        [c.espaco, c.origem, transf],
      ),
    );
    expect(plantio.code).toBe('42501');
    expect(plantio.message).toContain('permission denied');
    // E NAO foi a RLS: a mensagem de policy e outra, e este teste morreria
    // igual se o insert tivesse sido barrado pelo motivo errado.
    expect(plantio.message).not.toContain('row-level security');

    // PASSO 3-bis -- a porta do UPDATE tambem fecha: ele lanca uma linha
    // LEGITIMA (sem a coluna) e depois tenta carimbar o par nela.
    const { rows: propria } = await db.query<{ id: string }>(
      `insert into public.transacoes
         (espaco_id, conta_id, valor, tipo, descricao, data, efetivada)
       values ($1, $2, 1, 'saida', 'legitima', date '2026-09-16', true)
       returning id`,
      [c.espaco, c.origem],
    );
    const carimbo = await erroDe(() =>
      db.query('update public.transacoes set transferencia_id = $2 where id = $1', [
        propria[0].id,
        transf,
      ]),
    );
    expect(carimbo.code).toBe('42501');
    expect(carimbo.message).toContain('permission denied');
    // Simetria com a perna do insert: violacao de `with check` TAMBEM e 42501,
    // e a mensagem dela e "new row violates row-level security policy" -- a
    // negacao explicita mantem as duas pernas medindo a mesma garantia.
    expect(carimbo.message).not.toContain('row-level security');
  });

  // 🔴 O ESTADO FINAL: as DUAS pernas do dono continuam vivas. Antes do
  // conserto, os passos 4 e 5 as destruiam -- o atacante apagava a linha
  // PROPRIA dele e o gatilho levava as do dono junto.
  const { rows: sobraram } = await db.query<{ n: string }>(
    'select count(*)::text as n from public.transacoes where transferencia_id = $1',
    [transf],
  );
  expect(sobraram[0].n).toBe('2');

  await db.close();
});

/**
 * 🔴 O LADO DO DELETE, que ate a rodada de conserto 1 NAO existia -- o bloco
 * prometia que as duas "morrem juntas" e entregava so IDENTIFICACAO. A perna
 * orfa e o pior dos dois mundos: carrega `transferencia_id`, entao some da DRE
 * pelo recorte, e continua somando no saldo da conta.
 */
test('12.5: apagar UMA perna apaga a IRMA -- transferencia nao vira meia linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  //  A LINHA COMUM QUE TEM DE SOBREVIVER: sem ela, "sobrou 0 linha" tambem
  // passaria se o gatilho apagasse tudo.
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 900, 'entrada', date '2026-09-16', true, $3)`,
    [c.espaco, c.origem, c.dono],
  );

  const pernas = async (transf: string) => {
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id = $1',
      [transf],
    );
    return rows[0].n;
  };

  const transf = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { transferencia_id: string; saida_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento') as r`,
      [c.origem, c.destino],
    );
    // ANCORA POSITIVA: as duas existiam ANTES do delete.
    expect(await pernas(rows[0].r.transferencia_id)).toBe('2');

    const r = await db.query('delete from public.transacoes where id = $1', [rows[0].r.saida_id]);
    // O delete alcancou UMA linha pelo caminho normal (RLS valendo, sem RPC).
    expect(r.affectedRows).toBe(1);
    return rows[0].r.transferencia_id;
  });

  // 🔴 A PROVA: a irma foi junto.
  expect(await pernas(transf)).toBe('0');
  // ANCORA POSITIVA: a linha comum continua la -- o gatilho so alcanca o par.
  const { rows: comuns } = await db.query<{ n: string; valor: string }>(
    `select count(*)::text as n, min(valor)::text as valor from public.transacoes
      where espaco_id = $1 and transferencia_id is null`,
    [c.espaco],
  );
  expect(comuns[0]).toMatchObject({ n: '1', valor: '900.00' });

  await db.close();
});

/**
 * ⚠️ A RECURSAO FOI MEDIDA, NAO PRESUMIDA, e este e o caso que derrubou
 * `pg_trigger_depth()` como trava: acao de FK TAMBEM e gatilho, entao o cascade
 * de `contas -> transacoes` ja entra com profundidade > 1 -- com aquela trava o
 * par ficaria sem limpeza justamente no caminho que mais apaga linha.
 */
test('12.5: apagar a CONTA leva a perna irma da outra conta junto (cascade)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  const transf = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento') as r`,
      [c.origem, c.destino],
    );
    return rows[0].r.transferencia_id;
  });
  const quantas = async () => {
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id = $1',
      [transf],
    );
    return rows[0].n;
  };
  expect(await quantas()).toBe('2'); // ancora

  // `transacoes.conta_id` e `on delete cascade` (medido em migration-0040):
  // apagar a conta de ORIGEM leva a perna de saida, e o gatilho leva a entrada,
  // que vive na OUTRA conta.
  await db.query('delete from public.contas where id = $1', [c.origem]);
  expect(await quantas()).toBe('0');

  await db.close();
});

/**
 * 🔴 UM COMANDO QUE ALCANCA AS DUAS PERNAS DO MESMO PAR -- o buraco que o
 * gatilho `before delete` da rodada 1 INTRODUZIU e que nenhum teste pegava.
 *
 * Num `before`, a irma e apagada por um comando SPI proprio; quando o comando
 * EXTERNO chega nela, o `cmax` ja e de outro command id e o Postgres levanta
 * `27000` (ERRCODE_TRIGGERED_DATA_CHANGE_VIOLATION), com o hint literal
 * "Consider using an AFTER trigger instead of a BEFORE trigger to propagate
 * changes to other rows". Por isso o gatilho e `after delete`.
 *
 * Os tres comandos abaixo sao os que quebravam, e cada um e um caminho REAL:
 * apagar a transferencia pelo discriminador (a porta de estorno que a Onda C
 * vai precisar), apagar o espaco (o contorno documentado em
 * `migration-0050.spec.ts`) e limpar as transacoes de um espaco.
 */
test('12.5: um comando que alcanca AS DUAS pernas do mesmo par nao quebra', async () => {
  const db = await bancoComMigrationsReais();

  const comPar = async (nome: string) => {
    const c = await duasContas(db, nome);
    const transf = await comoUsuario(db, c.dono, async () => {
      const { rows } = await db.query<{ r: { transferencia_id: string } }>(
        `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'par') as r`,
        [c.origem, c.destino],
      );
      return rows[0].r.transferencia_id;
    });
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id = $1',
      [transf],
    );
    // ANCORA POSITIVA: as duas pernas existem ANTES de cada comando.
    expect(rows[0].n).toBe('2');
    return { ...c, transf };
  };
  const restam = async (transf: string) => {
    const { rows } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id = $1',
      [transf],
    );
    return rows[0].n;
  };

  // (a) PELO DISCRIMINADOR -- e a forma da porta de estorno da Onda C.
  const a = await comPar('Acme par A');
  await db.query('delete from public.transacoes where transferencia_id = $1', [a.transf]);
  expect(await restam(a.transf)).toBe('0');

  // (b) APAGAR O ESPACO (cascade) -- o contorno documentado de
  // `migration-0050.spec.ts` desabilita DOIS gatilhos dentro da transacao, e
  // este nao esta na lista dele: se quebrasse aqui, quebraria la.
  const b = await comPar('Acme par B');
  await db.query('delete from public.espacos where id = $1', [b.espaco]);
  expect(await restam(b.transf)).toBe('0');

  // (c) LIMPAR AS TRANSACOES DE UM ESPACO.
  const d = await comPar('Acme par C');
  await db.query('delete from public.transacoes where espaco_id = $1', [d.espaco]);
  expect(await restam(d.transf)).toBe('0');

  await db.close();
});

/**
 * ⚠️ A trava de recursao e um marcador de TRANSACAO, nao de linha -- entao a
 * pergunta obvia e se ela "gruda" e deixa a segunda transferencia sem limpeza
 * quando um comando so alcanca as duas. Este teste mede, em vez de confiar no
 * `set_config(..., '')` do fim do gatilho.
 *
 * ⚠️ Ele NAO cobre o par inteiro num comando so -- ele recorta `tipo = 'saida'`,
 * entao alcanca duas pernas de transferencias DIFERENTES. Quem cobre aquilo e o
 * teste acima, e a distincao custou uma rodada de conserto.
 */
test('12.5: um delete que alcanca DUAS transferencias limpa as duas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'primeira')`,
      [c.origem, c.destino],
    );
    await db.query(
      `select public.transferir_entre_contas($1, $2, 90, date '2026-09-17', 'segunda')`,
      [c.origem, c.destino],
    );
  });
  const quantas = async () => {
    const { rows } = await db.query<{ n: string }>(
      `select count(*)::text as n from public.transacoes
        where espaco_id = $1 and transferencia_id is not null`,
      [c.espaco],
    );
    return rows[0].n;
  };
  expect(await quantas()).toBe('4'); // ancora: duas transferencias, quatro pernas

  //  UM comando que pega as DUAS pernas de SAIDA (as duas transferencias).
  await db.query(
    `delete from public.transacoes where espaco_id = $1 and tipo = 'saida'`,
    [c.espaco],
  );
  expect(await quantas()).toBe('0');

  await db.close();
});

test('12.5: as duas pernas NAO viram receita nem despesa -- elas carregam transferencia_id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 900, 'entrada', date '2026-09-16', true, $3)`,
    [c.espaco, c.origem, c.dono],
  );
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento')`,
      [c.origem, c.destino],
    );
    // ANCORA POSITIVA: sem recorte, a base tem 3 linhas e a receita "seria" 1150.
    const { rows: tudo } = await db.query<{ n: string; receita: string }>(
      `select count(*)::text as n,
              coalesce(sum(t.valor) filter (where t.tipo = 'entrada'), 0)::text as receita
         from public.transacoes t where t.espaco_id = $1`,
      [c.espaco],
    );
    expect(tudo[0].n).toBe('3');
    expect(tudo[0].receita).toBe('1150.00');

    // COM o recorte -- o mesmo `transferencia_id is null` que a DRE aplica --
    // sobra so a receita de verdade.
    const { rows } = await db.query<{ receita: string }>(
      `select coalesce(sum(t.valor), 0)::text as receita
         from public.transacoes t
        where t.espaco_id = $1 and t.tipo = 'entrada' and t.transferencia_id is null`,
      [c.espaco],
    );
    expect(rows[0].receita).toBe('900.00');

    // E o SALDO POR CONTA, que INCLUI as duas pernas, continua fechando: o
    // dinheiro andou de verdade entre as duas contas.
    const { rows: saldo } = await db.query<{ conta_id: string; saldo: string }>(
      `select t.conta_id,
              sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)::text as saldo
         from public.transacoes t where t.espaco_id = $1
        group by t.conta_id order by 2`,
      [c.espaco],
    );
    expect(saldo).toEqual([
      { conta_id: c.destino, saldo: '250.00' },
      { conta_id: c.origem, saldo: '650.00' },
    ]);
  });
  await db.close();
});

/**
 * 🔴 ESPACO PESSOAL FICA DE FORA NESTA FASE, e a razao MEDIDA nao e a que o
 * plano dizia. O plano alegava que o recorte novo "esconderia as linhas da
 * Carteira"; ele nao esconde -- `useCarteiraData` passa
 * `incluirTransferencias: true` desde esta mesma tarefa. O que acontece de
 * verdade e o contrario: `CarteiraPage` deriva `entradasMes`/`saidasMes` e o
 * fluxo mensal da MESMA lista, no proprio componente, sem passar pelo filtro --
 * entao uma transferencia pessoal seria contada como receita E como despesa do
 * mes, nos indicadores do app Pessoal, sem ninguem ter pedido nada.
 */
test('12.5: espaco PESSOAL nao transfere entre contas nesta fase', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: `pessoa-${randomUUID().slice(0, 8)}@tr068.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Pessoal 068', true) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const conta = async (nome: string) =>
    (
      await db.query<{ id: string }>(
        `insert into public.contas (espaco_id, nome, tipo) values ($1, $2, 'carteira') returning id`,
        [esp[0].id, nome],
      )
    ).rows[0].id;
  const origem = await conta('Carteira 068');
  const destino = await conta('Poupanca 068');

  await comoUsuario(db, dono, async () => {
    // ANCORA DA PREMISSA: ele PASSA na alcada -- e dono do proprio espaco. Sem
    // esta leitura, o 22023 abaixo poderia estar vindo da permissao.
    const { rows: alcada } = await db.query<{ pode: boolean }>(
      `select public.posso_no_setor($1, null, 'lancar'::public.permissao_cargo) as pode`,
      [esp[0].id],
    );
    expect(alcada[0].pode).toBe(true);

    const erro = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'nao')`, [
        origem,
        destino,
      ]),
    );
    expect(erro.code).toBe('22023');
    expect(erro.message).toContain('pessoal');
    // E NAO foi nenhuma das guardas vizinhas: as contas sao DIFERENTES e do
    // MESMO espaco.
    expect(erro.message).not.toContain('mesma conta');
    expect(erro.message).not.toContain('espacos diferentes');
  });

  // ANCORA POSITIVA: as MESMAS duas contas, num espaco de EMPRESA, transferem.
  const c = await duasContas(db, 'Acme transf');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'ok') as r`,
      [c.origem, c.destino],
    );
    expect(rows[0].r.transferencia_id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

test('12.5: quem NAO tem o verbo lancar e recusado ao transferir (42501)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  const sufixo = randomUUID().slice(0, 8);
  const semVerbo = await criarUsuario(db, { email: `obs-${sufixo}@tr068.local` });
  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`,
    [c.espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Observador', 'setor', '{anexar_nota}'::public.permissao_cargo[])
     returning id`,
    [c.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [c.espaco, semVerbo, cg[0].id, st[0].id],
  );

  await comoUsuario(db, semVerbo, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'nao')`, [
        c.origem,
        c.destino,
      ]),
    );
    expect(erro.code).toBe('42501');
    expect(erro.message).toContain('sem permissao para lancar');
    // A recusa e da GUARDA de dominio, nao do `permission denied` do Postgres
    // (a funcao e `security definer` e a tabela nao e selada para ele).
    expect(erro.message).not.toContain('permission denied');
  });

  // ANCORA POSITIVA: o dono do MESMO espaco, nas MESMAS contas, transfere.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ r: { saida_id: string } }>(
      `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'ok') as r`,
      [c.origem, c.destino],
    );
    expect(rows[0].r.saida_id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

/**
 * Uma conta de cartao com ciclo + uma compra dentro do ciclo que fecha em
 * 20/09. `valor = 0` monta o cartao SEM compra nenhuma (a fatura sai zerada).
 */
async function cartaoComGasto(
  db: PGlite,
  c: CenarioDeTransferencia,
  valor = 300,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 20, 10) returning id`,
    [c.espaco],
  );
  if (valor > 0) await gastoNa(db, c, rows[0].id, valor, '2026-09-05');
  return rows[0].id;
}

test('12.5: pagar a fatura do cartao E uma transferencia, e carimba a fatura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  const cartao = await cartaoComGasto(db, c);

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [cartao],
    );
    // ANCORA POSITIVA: a fatura nasce NAO paga, e com o total do ciclo.
    const { rows: antes } = await db.query<{ paga_em: string | null; total: string }>(
      'select paga_em, total::text as total from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(antes[0].paga_em).toBeNull();
    expect(antes[0].total).toBe('300.00');

    const { rows: pg } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM}) as r`,
      [f[0].id, c.origem],
    );
    const { rows: depois } = await db.query<{ paga_em: string | null; transferencia_id: string }>(
      'select paga_em, transferencia_id from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(depois[0].paga_em).not.toBeNull();
    expect(depois[0].transferencia_id).toBe(pg[0].r.transferencia_id);

    // E as duas pernas existem -- nunca dois lancamentos soltos que se anulam.
    const { rows: pernas } = await db.query<{ tipo: string; conta_id: string; valor: string }>(
      `select tipo, conta_id, valor::text as valor from public.transacoes
        where transferencia_id = $1 order by tipo`,
      [pg[0].r.transferencia_id],
    );
    expect(pernas).toEqual([
      // O dinheiro ENTRA no cartao (abate a divida) e SAI do banco.
      { tipo: 'entrada', conta_id: cartao, valor: '300.00' },
      { tipo: 'saida', conta_id: c.origem, valor: '300.00' },
    ]);

    // 🔴 E O PAGAMENTO NAO VOLTA NA PROXIMA FATURA: a perna
    // `and t.transferencia_id is null` de `gerar_fatura_de_cartao` (BLOCO 7) e
    // quem impede a empresa de pagar duas vezes o mesmo ciclo.
    const { rows: prox } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-10-16') as id`,
      [cartao],
    );
    const { rows: seguinte } = await db.query<{ total: string; fechamento: string }>(
      `select total::text as total, fechamento::text as fechamento
         from public.fatura_de_cartao where id = $1`,
      [prox[0].id],
    );
    expect(seguinte[0].fechamento).toBe('2026-10-20');
    expect(seguinte[0].total).toBe('0.00');
  });
  await db.close();
});

test('12.5: a mesma fatura nao e paga DUAS vezes (55000), e a primeira continua valendo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  const cartao = await cartaoComGasto(db, c);

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [cartao],
    );
    const { rows: pg } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM}) as r`,
      [f[0].id, c.origem],
    );

    const erro = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM})`, [
        f[0].id,
        c.origem,
      ]),
    );
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('ja foi paga');

    // ANCORA: a recusa NAO desfez nem duplicou nada -- continua UMA
    // transferencia, com as duas pernas, e o carimbo e o da primeira.
    const { rows: pernas } = await db.query<{ n: string }>(
      `select count(*)::text as n from public.transacoes where transferencia_id is not null`,
    );
    expect(pernas[0].n).toBe('2');
    const { rows: fat } = await db.query<{ transferencia_id: string }>(
      'select transferencia_id from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(fat[0].transferencia_id).toBe(pg[0].r.transferencia_id);
  });
  await db.close();
});

/**
 * 🔴 CARTAO NAO PAGA CARTAO, e o defeito que esta guarda fecha e de DINHEIRO:
 * a perna de SAIDA cairia dentro do cartao de origem, e `gerar_fatura_de_cartao`
 * recorta `and t.transferencia_id is null` -- entao ela nunca entraria em fatura
 * nenhuma dele e mesmo assim pesaria no saldo. E a premissa que torna aquele
 * recorte correto: a unica transferencia que toca um cartao e a ENTRADA do
 * proprio pagamento.
 */
test('12.5: a fatura de um cartao nao e paga com OUTRO cartao (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  const cartaoA = await cartaoComGasto(db, c);
  const { rows: b } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao B', 'cartao', 15, 5) returning id`,
    [c.espaco],
  );

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [cartaoA],
    );

    const erro = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM})`, [
        f[0].id,
        b[0].id,
      ]),
    );
    expect(erro.code).toBe('22023');
    expect(erro.message).toContain('nao e paga com outro cartao');
    // NAO foi a guarda de origem = destino: sao dois cartoes DIFERENTES.
    expect(erro.message).not.toContain('mesma conta');

    // ANCORA: a recusa nao deixou perna nenhuma solta no cartao B nem carimbou
    // a fatura -- que e exatamente o estado que o defeito produziria.
    const { rows: soltas } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes where transferencia_id is not null',
    );
    expect(soltas[0].n).toBe('0');
    const { rows: fat } = await db.query<{ paga_em: string | null }>(
      'select paga_em from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(fat[0].paga_em).toBeNull();

    // A OUTRA SAIDA DO MESMO `select`: conta de origem inexistente deixa
    // `v_tipo_origem` NULO, o `if` nao entra, e quem levanta e a guarda de
    // `transferir_entre_contas` -- com a mensagem DELA.
    const semConta = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM})`, [
        f[0].id,
        randomUUID(),
      ]),
    );
    expect(semConta.code).toBe('22023');
    expect(semConta.message).toContain('conta inexistente');

    // ANCORA POSITIVA: a MESMA fatura, paga pela conta de BANCO, passa.
    const { rows: pg } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM}) as r`,
      [f[0].id, c.origem],
    );
    expect(pg[0].r.transferencia_id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

test('12.5: pagar fatura inexistente ou sem valor e recusado (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db, 'Acme transf');
  // Cartao SEM gasto nenhum: a fatura nasce com total 0.
  const cartao = await cartaoComGasto(db, c, 0);

  await comoUsuario(db, c.dono, async () => {
    const nulo = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao(null::uuid, $1, date ${PAGO_EM})`, [
        c.origem,
      ]),
    );
    expect(nulo.code).toBe('22023');
    expect(nulo.message).toContain('fatura, conta de origem e data');

    const inexistente = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM})`, [
        randomUUID(),
        c.origem,
      ]),
    );
    expect(inexistente.code).toBe('22023');
    expect(inexistente.message).toContain('fatura de cartao inexistente');

    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [cartao],
    );
    // ANCORA POSITIVA: a fatura EXISTE e esta zerada -- e e por ser zerada, nao
    // por nao existir, que o pagamento e recusado.
    const { rows: zero } = await db.query<{ total: string }>(
      'select total::text as total from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(zero[0].total).toBe('0.00');

    const semValor = await erroDe(() =>
      db.query(`select public.pagar_fatura_de_cartao($1, $2, date ${PAGO_EM})`, [
        f[0].id,
        c.origem,
      ]),
    );
    expect(semValor.code).toBe('22023');
    expect(semValor.message).toContain('sem valor a pagar');
  });
  await db.close();
});

// ── a forma das duas funcoes novas ──────────────────────────────────────────

test('0068: as duas funcoes do bloco 8 tem UMA assinatura, carregam o marcador `-- 0068` e as guardas estao no CODIGO', async () => {
  const db = await bancoComMigrationsReais();
  //  `create or replace` com lista de tipos diferente cria SOBRECARGA VIVA em
  // vez de substituir -- e a chamada do PostgREST escolheria qualquer uma das
  // duas. Por isso a contagem.
  const { rows } = await db.query<{
    proname: string;
    n: number;
    definer: boolean;
    marcada: boolean;
    args: string;
  }>(
    `select p.proname,
            count(*)::int            as n,
            bool_and(p.prosecdef)    as definer,
            bool_and(p.prosrc like '%-- 0068 %') as marcada,
            min(pg_get_function_arguments(p.oid)) as args
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname in ('transferir_entre_contas', 'pagar_fatura_de_cartao')
      group by p.proname
      order by p.proname`,
  );
  //  🔴 A LISTA DE ARGUMENTOS E ASSERCAO DE DOMINIO, nao enfeite: ela prova que
  // NAO EXISTE `p_espaco` -- o `espaco_id` das duas pernas sai DAS CONTAS (molde
  // da PERNA 3 do gatilho de coerencia, `0067:214-219`). Uma versao que
  // aceitasse o espaco por parametro e por acaso recebesse o certo passaria em
  // todos os outros testes deste arquivo.
  expect(rows).toEqual([
    {
      proname: 'pagar_fatura_de_cartao',
      n: 1,
      definer: true,
      marcada: true,
      args: 'p_fatura uuid, p_conta_origem uuid, p_data date',
    },
    {
      proname: 'transferir_entre_contas',
      n: 1,
      definer: true,
      marcada: true,
      args: 'p_origem uuid, p_destino uuid, p_valor numeric, p_data date, p_descricao text',
    },
  ]);

  //  O PAR `revoke`/`grant` DE CADA FUNCAO, medido no catalogo: sem ele a funcao
  // fica com o `execute` que PUBLIC ganha por padrao -- o que inclui `anon`.
  const { rows: privs } = await db.query<{ f: string; anon: boolean; auth: boolean }>(
    `select f as f,
            has_function_privilege('anon', f, 'execute')          as anon,
            has_function_privilege('authenticated', f, 'execute') as auth
       from unnest(array['public.transferir_entre_contas(uuid,uuid,numeric,date,text)',
                         'public.pagar_fatura_de_cartao(uuid,uuid,date)']) as f`,
  );
  expect(privs).toEqual([
    { f: 'public.transferir_entre_contas(uuid,uuid,numeric,date,text)', anon: false, auth: true },
    { f: 'public.pagar_fatura_de_cartao(uuid,uuid,date)', anon: false, auth: true },
  ]);

  //  🔴🔴 BUSCA EM `prosrc` MEDE COMENTARIO JUNTO DO CODIGO -- foi o sexto verde
  // falso desta fase (T8), e os comentarios DESTE bloco citam as duas guardas
  // abaixo LITERALMENTE, de proposito. Por isso toda busca por CODIGO recorta
  // linha a linha e descarta as que comecam com `--`.
  const { rows: guardas } = await db.query<{
    pessoal: boolean;
    pessoal_comentario: boolean;
    derivado: boolean;
  }>(
    `select
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'coalesce\\(v_pessoal, true\\)'
                  and linha !~ '^\\s*--')                                  as pessoal,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'infla os dois lados'
                  and linha !~ '^\\s*--')                                  as pessoal_comentario,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'from public\\.contas c where c\\.id = p_origem'
                  and linha !~ '^\\s*--')                                  as derivado
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'transferir_entre_contas'`,
  );
  //  ANCORA QUE PROVA O RECORTE: "infla os dois lados" EXISTE no corpo (esta
  // num comentario desta mesma funcao) e mesmo assim volta FALSO. Sem esta
  // metade, os dois `true` acima poderiam estar medindo documentacao.
  expect(guardas).toEqual([{ pessoal: true, pessoal_comentario: false, derivado: true }]);

  //  🔴 O `for update` do pagamento: sem ele, dois pagadores simultaneos passam
  // OS DOIS pela guarda `v_paga is not null` e a empresa paga a mesma fatura
  // duas vezes. E a licao que `fechar_conciliacao` (BLOCO 6) ja pagou nesta
  // fase -- e o `ilike '%for update%'` que a T8 tentou primeiro ficava VERDE com
  // o `for update` REMOVIDO, casando o comentario. Por isso, linha a linha.
  //  E A TRAVA TEM DE ESTAR NA *LEITURA* DA FATURA, nao em qualquer linha do
  // corpo: um `for update` solto noutro comando passaria num `exists` por
  // linha. Por isso o corpo e remontado SEM as linhas de comentario e a busca
  // exige a sequencia inteira -- a fatura, o `where` dela e a trava.
  const { rows: trava } = await db.query<{ codigo: boolean; so_comentario: boolean }>(
    `with corpo as (
       select (select string_agg(l.linha, E'\\n' order by l.ord)
                 from regexp_split_to_table(p.prosrc, E'\\n')
                        with ordinality as l(linha, ord)
                where l.linha !~ '^\\s*--') as sem_comentario
         from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'public' and p.proname = 'pagar_fatura_de_cartao')
     select sem_comentario ~
              'from public\\.fatura_de_cartao f\\s+where f\\.id = p_fatura\\s+for update;' as codigo,
            sem_comentario ~ 'dois pagadores'                                   as so_comentario
       from corpo`,
  );
  expect(trava).toEqual([{ codigo: true, so_comentario: false }]);

  //  🔴 A GUARDA "CARTAO NAO PAGA CARTAO", no CODIGO. O comentario dela cita
  // `transferencia_id is null` e a palavra rotativo -- a ancora de baixo procura
  // "rotativo" no mesmo corpo remontado e exige `false`.
  const { rows: cartao } = await db.query<{ codigo: boolean; so_comentario: boolean }>(
    `with corpo as (
       select (select string_agg(l.linha, E'\\n' order by l.ord)
                 from regexp_split_to_table(p.prosrc, E'\\n')
                        with ordinality as l(linha, ord)
                where l.linha !~ '^\\s*--') as sem_comentario
         from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'public' and p.proname = 'pagar_fatura_de_cartao')
     select sem_comentario ~ 'if v_tipo_origem = ''cartao'' then' as codigo,
            sem_comentario ~ 'rotativo'                           as so_comentario
       from corpo`,
  );
  expect(cartao).toEqual([{ codigo: true, so_comentario: false }]);

  //  O GATILHO QUE FAZ AS DUAS MORREREM JUNTAS -- lido da DEFINICAO, nao de
  // `pg_proc`: uma funcao de gatilho existir nao prova que alguem a ligou na
  // tabela, e `after delete` + `for each row` sao o que a torna capaz de
  // alcancar a irma SEM brigar com o comando externo.
  // ⚠️ Este comentario ja disse o CONTRARIO ("before delete ... antes de a
  // linha sumir"), 19 linhas acima da assercao que PROIBE `before` -- retratado
  // aqui de proposito, porque comentario que contradiz a assercao e o convite
  // para o proximo leitor reabrir a decisao. O `before` morre com 27000 em todo
  // comando que alcance as duas pernas.
  const { rows: gatilho } = await db.query<{ def: string; definer: boolean; marcada: boolean }>(
    `select lower(pg_get_triggerdef(t.oid)) as def,
            p.prosecdef                     as definer,
            (p.prosrc like '%-- 0068 %')    as marcada
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace ns on ns.oid = c.relnamespace
       join pg_proc p on p.oid = t.tgfoid
      where ns.nspname = 'public' and c.relname = 'transacoes'
        and t.tgname = 'tg_transferencia_morre_em_par'`,
  );
  expect(gatilho).toHaveLength(1);
  expect(gatilho[0].definer).toBe(true);
  expect(gatilho[0].marcada).toBe(true);
  // 🔴 `after`, e a palavra importa: com `before`, um comando externo que
  // alcance as DUAS pernas morre com 27000 (medido). Por isso a assercao nega
  // a forma errada explicitamente.
  expect(gatilho[0].def).toContain('after delete on public.transacoes');
  expect(gatilho[0].def).not.toContain('before delete');
  expect(gatilho[0].def).toContain('for each row');

  //  A COLUNA DO DISCRIMINADOR E DA 0067 (BLOCO 0), nao deste bloco -- e o
  // indice dela tambem. Recria-los aqui daria 42P07 e abortaria a migration.
  const { rows: coluna } = await db.query<{ col: number; idx: number }>(
    `select (select count(*)::int from information_schema.columns
              where table_schema = 'public' and table_name = 'transacoes'
                and column_name = 'transferencia_id')                      as col,
            (select count(*)::int from pg_indexes
              where schemaname = 'public' and indexname = 'idx_transacoes_transferencia') as idx`,
  );
  expect(coluna).toEqual([{ col: 1, idx: 1 }]);

  await db.close();
});
