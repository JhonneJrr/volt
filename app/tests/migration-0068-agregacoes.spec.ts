// app/tests/migration-0068-agregacoes.spec.ts
//
// As tres agregacoes do Financeiro (0068, BLOCO 8B): `posicao_de_caixa`,
// `titulos_por_faixa` e `projecao_de_caixa`. Elas sao `security definer` --
// rodam como dono, SEM RLS -- entao o que prova que elas nao vazam e
// COMPORTAMENTO: um usuario que a policy de `transacoes_select` recorta tem de
// receber da agregacao exatamente o que a policy lhe mostraria.
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Cenario = {
  espaco: string; dono: string; funcionario: string;
  conta: string; fora: string; setorA: string; setorB: string;
};

/** Dono (escopo tudo) + funcionario de escopo SETOR no setor B -- e o par que
 *  prova que a agregacao `security definer` nao vaza. */
async function cenario(db: PGlite, nomeEspaco = 'Acme agg'): Promise<Cenario> {
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@agg068.local` });
  const funcionario = await criarUsuario(db, { email: `func-${sufixo}@agg068.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nomeEspaco],
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const setor = async (nome: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`, [espaco, nome],
    );
    return rows[0].id;
  };
  const setorA = await setor('Vendas');
  const setorB = await setor('Logistica');
  const { rows: cg } = await db.query<{ id: string }>(
    //  `ver_contas` ENTROU AQUI NA 0071 (BLOCO D): as tres agregacoes passaram a
    // cobrar o verbo do modulo Contas no corpo, porque `security definer` roda
    // com a RLS fora do caminho. O cargo do cenario ganha o verbo -- o que este
    // arquivo prova e o RECORTE POR SETOR, e sem o verbo ele nem chegaria la.
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio,ver_contas}'::public.permissao_cargo[])
     returning id`, [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`, [espaco, funcionario, cg[0].id, setorB],
  );
  const conta = async (nome: string, incluir: boolean) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral)
       values ($1, $2, 'banco', 1000, $3) returning id`, [espaco, nome, incluir],
    );
    return rows[0].id;
  };
  return {
    espaco, dono, funcionario, setorA, setorB,
    conta: await conta('Banco', true),
    fora: await conta('Reserva', false),
  };
}

/** Titulo do setor A, criado pelo DONO -- invisivel a quem so alcanca o B.
 *  `setor: null` grava setor NULO de verdade (o `??` so cobre `undefined`). */
async function titulo(
  db: PGlite, c: Cenario,
  o: {
    valor: number; tipo: 'entrada' | 'saida'; data: string; efetivada?: boolean;
    setor?: string | null; autor?: string; conta?: string;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, setor_id)
     values ($1, $2, $3, $4::public.tipo_transacao, $5::date, $6, $7, $8) returning id`,
    [
      c.espaco, o.conta ?? c.conta, o.valor, o.tipo, o.data, o.efetivada ?? false, o.autor ?? c.dono,
      o.setor === undefined ? c.setorA : o.setor,
    ],
  );
  return rows[0].id;
}

/**
 * 🔴 ADAPTADO PELA 0069 -- UMA BAIXA COM DATA FUTURA, GRAVADA DIRETO.
 *
 * A 0069 (item 67 da lista do dono) fez `baixar_titulo` RECUSAR data futura, e
 * quatro testes deste arquivo passavam pela RPC para semear exatamente isso:
 * eles medem a PERNA (3) de `projecao_de_caixa` -- "baixa com `data_baixa`
 * FUTURA entra como fluxo na semana da baixa".
 *
 * 🔴 O COMPORTAMENTO ANTIGO DA RPC ERA O ERRADO, e a perna (3) CONTINUA CERTA.
 * As duas coisas convivem: a PORTA fechou, mas o LIVRO pode ter linha de data
 * futura gravada ANTES da 0069 -- e em producao tem, porque a tela permitia. A
 * perna (3) e a rede que impede esse dinheiro de sumir dos dois lados. Apagar
 * estes testes esconderia uma regra viva; troca-los por baixa PASSADA mediria
 * outra perna. Entao o que muda e so o CAMINHO da semeadura.
 *
 * 🔴 ESCRITA DIRETA, COMO SUPERUSUARIO, e por isso FORA de `comoUsuario`:
 * `titulo_baixas` e SELADA para `authenticated` (0067:114). O gatilho de
 * contencao e o de projecao rodam igual -- a linha semeada e uma linha legitima
 * do livro, so que sem passar pela alcada e pelas guardas de data da porta.
 */
async function baixaFuturaDireta(
  db: PGlite, c: Cenario, titulo: string, valor: number, data: string, conta?: string,
): Promise<void> {
  await db.query(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, conta_id, origem, criado_por)
     values ($1, $2, $3::date, $4, $5, 'manual', $6)`,
    [c.espaco, titulo, data, valor, conta ?? c.conta, c.dono],
  );
}

/** `hoje_no_espaco + n`, resolvido FORA do `set role` (a funcao e revogada de
 *  `authenticated` -- chama-la dentro de `comoUsuario` da 42501). */
async function dia(db: PGlite, espaco: string, n: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (public.hoje_no_espaco($1) + $2::int)::text as d`, [espaco, n],
  );
  return rows[0].d;
}

/** O que a POLICY mostra: soma do saldo dos titulos pendentes que o usuario
 *  corrente enxerga consultando `transacoes` direto, com RLS valendo. E a regua
 *  contra a qual a agregacao `security definer` e medida. */
async function saldoPelaPolicy(db: PGlite, espaco: string, tipo: 'entrada' | 'saida'): Promise<number> {
  const { rows } = await db.query<{ s: string }>(
    `select coalesce(sum(public.saldo_do_titulo(t.id)), 0)::text as s
       from public.transacoes t
      where t.espaco_id = $1 and t.tipo = $2::public.tipo_transacao
        and not t.efetivada and t.transferencia_id is null`,
    [espaco, tipo],
  );
  return Number(rows[0].s);
}

async function totalPorFaixa(db: PGlite, espaco: string, tipo: 'entrada' | 'saida'): Promise<number> {
  const { rows } = await db.query<{ total: string }>(
    `select total from public.titulos_por_faixa($1, $2::public.tipo_transacao)`, [espaco, tipo],
  );
  return rows.reduce((s, r) => s + Number(r.total), 0);
}

async function entradasProjetadas(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ entradas: string }>(
    'select entradas from public.projecao_de_caixa($1, 13)', [espaco],
  );
  return rows.reduce((s, r) => s + Number(r.entradas), 0);
}

async function projetadoDoBanco(db: PGlite, espaco: string): Promise<string | undefined> {
  const { rows } = await db.query<{ nome: string; saldo_projetado: string }>(
    'select nome, saldo_projetado from public.posicao_de_caixa($1)', [espaco],
  );
  return rows.find((r) => r.nome === 'Banco')?.saldo_projetado;
}

test('12.5: posicao_de_caixa devolve uma linha por conta, com entra_no_total', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 300, tipo: 'entrada', data: '2026-09-10', efetivada: true });

  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      conta_id: string; nome: string; saldo_efetivado: string;
      saldo_projetado: string; entra_no_total: boolean;
    }>('select * from public.posicao_de_caixa($1) order by nome', [c.espaco]);
    // ANCORA POSITIVA: as duas contas aparecem.
    expect(rows).toHaveLength(2);
    const banco = rows.find((r) => r.nome === 'Banco')!;
    expect(banco.conta_id).toBe(c.conta);
    expect(banco.saldo_efetivado).toBe('1300.00');   // 1000 inicial + 300
    expect(banco.entra_no_total).toBe(true);
    expect(rows.find((r) => r.nome === 'Reserva')!.entra_no_total).toBe(false);
  });
  await db.close();
});

test('12.5: posicao_de_caixa INCLUI transferencia -- o dinheiro andou de verdade', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes da transferencia, as duas contas tem 1000.
    const { rows: antes } = await db.query<{ nome: string; saldo_efetivado: string }>(
      'select nome, saldo_efetivado from public.posicao_de_caixa($1) order by nome', [c.espaco],
    );
    expect(antes.map((r) => r.saldo_efetivado)).toEqual(['1000.00', '1000.00']);

    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'teste')`,
      [c.conta, c.fora],
    );
    const { rows } = await db.query<{ nome: string; saldo_efetivado: string }>(
      'select nome, saldo_efetivado from public.posicao_de_caixa($1) order by nome', [c.espaco],
    );
    expect(rows.find((r) => r.nome === 'Banco')!.saldo_efetivado).toBe('750.00');
    expect(rows.find((r) => r.nome === 'Reserva')!.saldo_efetivado).toBe('1250.00');
  });
  await db.close();
});

test('12.5: posicao_de_caixa projeta pelo SALDO do titulo pendente, nao pelo valor de face', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const t = await titulo(db, c, { valor: 400, tipo: 'entrada', data: await dia(db, c.espaco, 10) });
  await titulo(db, c, { valor: 150, tipo: 'saida', data: await dia(db, c.espaco, 10) });
  const hoje = await dia(db, c.espaco, 0);

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: 1000 + 400 - 150.
    expect(await projetadoDoBanco(db, c.espaco)).toBe('1250.00');
    await db.query(`select public.baixar_titulo($1, 100, $2::date, $3)`, [t, hoje, c.conta]);
    // A baixa de 100 ENTRA no efetivado e SAI do pendente: o projetado nao muda.
    // Pelo valor de face, ele subiria para 1350 (os 100 contados duas vezes).
    const { rows } = await db.query<{ nome: string; saldo_efetivado: string; saldo_projetado: string }>(
      'select nome, saldo_efetivado, saldo_projetado from public.posicao_de_caixa($1)', [c.espaco],
    );
    const banco = rows.find((r) => r.nome === 'Banco')!;
    expect(banco.saldo_efetivado).toBe('1100.00');
    expect(banco.saldo_projetado).toBe('1250.00');
  });
  await db.close();
});

test('12.1/12.3: titulos_por_faixa usa as CINCO faixas de aging.ts e o SALDO, nao o valor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  expect(await dia(db, c.espaco, 0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);   // ancora: a data existe

  const aVencer = await titulo(db, c, { valor: 100, tipo: 'entrada', data: await dia(db, c.espaco, 30) });
  await titulo(db, c, { valor: 200, tipo: 'entrada', data: await dia(db, c.espaco, 3) });
  await titulo(db, c, { valor: 400, tipo: 'entrada', data: await dia(db, c.espaco, -10) });
  await titulo(db, c, { valor: 800, tipo: 'entrada', data: await dia(db, c.espaco, -100) });

  // A data de hoje e resolvida AQUI FORA, como superusuario: `hoje_no_espaco`
  // esta revogada de `authenticated` (0064:4912) e daria 42501 dentro do
  // `comoUsuario`.
  const hojeNoEspaco = await dia(db, c.espaco, 0);

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: as quatro faixas povoadas aparecem, na ordem de urgencia.
    const { rows } = await db.query<{ faixa: string; quantidade: number; total: string }>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows.map((r) => r.faixa)).toEqual([
      'vencido_60_mais', 'vencido_30', 'vence_em_5', 'a_vencer',
    ]);
    expect(rows.find((r) => r.faixa === 'a_vencer')).toMatchObject({
      quantidade: 1, total: '100.00',
    });

    // E O SALDO MANDA, nao o valor de face: baixa parcial move o numero.
    await db.query(
      `select public.baixar_titulo($1, 60, $2::date, $3)`,
      [aVencer, hojeNoEspaco, c.conta],
    );
    const { rows: depois } = await db.query<{ faixa: string; total: string }>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(depois.find((r) => r.faixa === 'a_vencer')!.total).toBe('40.00');
  });
  await db.close();
});

test('12.1: titulos_por_faixa corta nos MESMOS limites de faixaDe (5, 0, -30, -60)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // Um titulo em cada lado de cada corte de `faixaDe` (app/src/lib/aging.ts).
  const casos: [number, number][] = [
    [6, 1], [5, 2], [0, 4], [-1, 8], [-30, 16], [-31, 32], [-60, 64], [-61, 128],
  ];
  for (const [n, valor] of casos) {
    await titulo(db, c, { valor, tipo: 'entrada', data: await dia(db, c.espaco, n) });
  }
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ faixa: string; quantidade: number; total: string }>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    // Os valores sao potencias de 2: cada total diz QUAIS titulos cairam ali.
    expect(rows).toEqual([
      { faixa: 'vencido_60_mais', quantidade: 1, total: '128.00' }, // -61
      { faixa: 'vencido_60', quantidade: 2, total: '96.00' },       // -31, -60
      { faixa: 'vencido_30', quantidade: 2, total: '24.00' },       // -1, -30
      { faixa: 'vence_em_5', quantidade: 2, total: '6.00' },        // 5, 0
      { faixa: 'a_vencer', quantidade: 1, total: '1.00' },          // 6
    ]);
  });
  await db.close();
});

test('12.1: titulos_por_faixa separa a pagar de a receber pelo p_tipo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const d = await dia(db, c.espaco, 30);
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: d });
  await titulo(db, c, { valor: 700, tipo: 'saida', data: d });

  await comoUsuario(db, c.dono, async () => {
    const { rows: rec } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    const { rows: pag } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'saida')`, [c.espaco],
    );
    expect(rec[0].total).toBe('100.00');    // ancora positiva dos dois lados
    expect(pag[0].total).toBe('700.00');
  });
  await db.close();
});

test('12.5: a agregacao NAO vaza -- o funcionario de escopo setor nao ve o setor alheio', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: await dia(db, c.espaco, 30), setor: c.setorA });

  // ANCORA POSITIVA: o DONO (escopo tudo) soma os 100.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows[0].total).toBe('100.00');
  });

  // E o funcionario do setor B nao ve NADA.
  await comoUsuario(db, c.funcionario, async () => {
    const { rows } = await db.query(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.5: a agregacao NAO vaza a linha SEM SETOR num espaco que tem setores -- a perna que posso_no_setor abriria', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // Titulo do dono SEM setor, num espaco que JA TEM setores: a policy o esconde
  // de quem so alcanca o setor B (a perna `setor_id is null` so vale em espaco
  // sem setor nenhum). `posso_no_setor` responderia VERDADEIRO para ele.
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: await dia(db, c.espaco, 7), setor: null });

  // ANCORA POSITIVA: o dono ve os 100 nas tres agregacoes.
  await comoUsuario(db, c.dono, async () => {
    expect(await saldoPelaPolicy(db, c.espaco, 'entrada')).toBe(100);
    expect(await totalPorFaixa(db, c.espaco, 'entrada')).toBe(100);
    expect(await entradasProjetadas(db, c.espaco)).toBe(100);
    expect(await projetadoDoBanco(db, c.espaco)).toBe('1100.00');
  });

  await comoUsuario(db, c.funcionario, async () => {
    // A regua: a POLICY esconde a linha dele.
    expect(await saldoPelaPolicy(db, c.espaco, 'entrada')).toBe(0);
    // E as tres agregacoes batem com a policy, nao com o dono.
    expect(await totalPorFaixa(db, c.espaco, 'entrada')).toBe(0);
    expect(await entradasProjetadas(db, c.espaco)).toBe(0);
    expect(await projetadoDoBanco(db, c.espaco)).toBe('1000.00');
  });
  await db.close();
});

test('12.5: o funcionario soma o PROPRIO setor e o que ELE criou -- as pernas meus_setores e criado_por', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const d = await dia(db, c.espaco, 7);
  await titulo(db, c, { valor: 1, tipo: 'entrada', data: d, setor: c.setorA });                    // invisivel
  await titulo(db, c, { valor: 10, tipo: 'entrada', data: d, setor: c.setorB });                   // meus_setores
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: d, setor: c.setorA, autor: c.funcionario }); // criado_por
  await titulo(db, c, { valor: 1000, tipo: 'entrada', data: d, setor: null });                     // invisivel

  await comoUsuario(db, c.dono, async () => {
    // ANCORA: o dono ve as quatro.
    expect(await totalPorFaixa(db, c.espaco, 'entrada')).toBe(1111);
    expect(await entradasProjetadas(db, c.espaco)).toBe(1111);
  });
  await comoUsuario(db, c.funcionario, async () => {
    expect(await saldoPelaPolicy(db, c.espaco, 'entrada')).toBe(110);
    expect(await totalPorFaixa(db, c.espaco, 'entrada')).toBe(110);
    expect(await entradasProjetadas(db, c.espaco)).toBe(110);
    expect(await projetadoDoBanco(db, c.espaco)).toBe('1110.00');
  });
  await db.close();
});

test('12.5: em espaco SEM setor nenhum, a linha sem setor do dono APARECE para o funcionario -- a perna espacos_sem_setor', async () => {
  const db = await bancoComMigrationsReais();
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-ss-${sufixo}@agg068.local` });
  const func = await criarUsuario(db, { email: `func-ss-${sufixo}@agg068.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Sem setor', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'proprios', '{lancar,ver_contas}'::public.permissao_cargo[]) returning id`, [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1, $2, 'membro', $3)`, [espaco, func, cg[0].id],
  );
  const { rows: ct } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1, 'Banco', 'banco', 0) returning id`,
    [espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, setor_id)
     values ($1, $2, 250, 'entrada', public.hoje_no_espaco($1) + 7, false, $3, null)`,
    [espaco, ct[0].id, dono],
  );

  await comoUsuario(db, func, async () => {
    // A regua: a policy MOSTRA a linha (espaco sem setor, nulo estrutural).
    expect(await saldoPelaPolicy(db, espaco, 'entrada')).toBe(250);
    // Uma agregacao SEM a perna `espacos_sem_setor` esconderia o que a policy mostra.
    expect(await totalPorFaixa(db, espaco, 'entrada')).toBe(250);
    expect(await entradasProjetadas(db, espaco)).toBe(250);
    expect(await projetadoDoBanco(db, espaco)).toBe('250.00');
  });
  await db.close();
});

test('12.5: o dono do espaco Y nao soma NADA do espaco X, nas tres agregacoes', async () => {
  const db = await bancoComMigrationsReais();
  const x = await cenario(db, 'Acme X');
  const y = await cenario(db, 'Beta Y');
  await titulo(db, x, { valor: 500, tipo: 'entrada', data: await dia(db, x.espaco, 7) });
  await titulo(db, x, { valor: 300, tipo: 'entrada', data: '2026-09-01', efetivada: true });

  // ANCORA POSITIVA: o dono de X ve tudo de X.
  await comoUsuario(db, x.dono, async () => {
    const { rows } = await db.query('select * from public.posicao_de_caixa($1)', [x.espaco]);
    expect(rows).toHaveLength(2);
    expect(await totalPorFaixa(db, x.espaco, 'entrada')).toBe(500);
    expect(await entradasProjetadas(db, x.espaco)).toBe(500);
  });

  //  MUDANCA DE COMPORTAMENTO, 0071 (BLOCO D) -- e ela ENDURECE, nao afrouxa.
  // Antes as tres devolviam VAZIO (ou semanas zeradas) para quem olhava a
  // empresa alheia; agora a guarda de `ver_contas` levanta 42501 antes de somar
  // qualquer coisa -- `espacos_onde_posso` nunca devolve o espaco de outro dono.
  // A intencao do caso e a mesma e continua provada: o dono de Y NAO soma nada
  // de X. Expectativa trocada de "zero linha" para "42501", registrada no
  // relatorio da Task 6 como mudanca de comportamento.
  await comoUsuario(db, y.dono, async () => {
    for (const [sql, params] of [
      ['select * from public.posicao_de_caixa($1)', [x.espaco]],
      [`select * from public.titulos_por_faixa($1, 'entrada')`, [x.espaco]],
      ['select entradas, saldo_acumulado from public.projecao_de_caixa($1, 13)', [x.espaco]],
    ] as [string, unknown[]][]) {
      const erro = await erroDe(() => db.query(sql, params));
      expect(erro.code, sql).toBe('42501');
      expect(erro.message, sql).toContain('ver_contas');
    }
  });
  await db.close();
});

test('12.5: projecao_de_caixa devolve p_semanas linhas e ACUMULA a partir do caixa de hoje', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 500, tipo: 'entrada', data: await dia(db, c.espaco, 7) });
  await titulo(db, c, { valor: 200, tipo: 'saida', data: await dia(db, c.espaco, 14) });

  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      semana_inicio: string; entradas: string; saidas: string; saldo_acumulado: string;
    }>('select * from public.projecao_de_caixa($1, 13)', [c.espaco]);
    // ANCORA POSITIVA: sao 13 semanas, na ordem.
    expect(rows).toHaveLength(13);
    expect(rows[0].semana_inicio < rows[12].semana_inicio).toBe(true);

    // Caixa de hoje = 1000 (so `Banco` entra no total; `Reserva` tem
    // incluir_no_saldo_geral = false). +500 na semana do dia +7, -200 depois.
    expect(rows[0].saldo_acumulado).toBe('1000.00');
    const comEntrada = rows.find((r) => r.entradas !== '0.00')!;
    expect(comEntrada.entradas).toBe('500.00');
    expect(rows[12].saldo_acumulado).toBe('1300.00');
  });
  await db.close();
});

test('12.5: projecao_de_caixa EXCLUI transferencia -- ela nao e entrada nem saida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 500, tipo: 'entrada', data: await dia(db, c.espaco, 7) });

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: com um titulo so, a semana soma 500.
    const { rows: antes } = await db.query<{ entradas: string; saidas: string }>(
      'select entradas, saidas from public.projecao_de_caixa($1, 13)', [c.espaco],
    );
    expect(antes.reduce((s, r) => s + Number(r.entradas), 0)).toBe(500);

    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'teste')`,
      [c.conta, c.fora],
    );
    const { rows } = await db.query<{ entradas: string; saidas: string }>(
      'select entradas, saidas from public.projecao_de_caixa($1, 13)', [c.espaco],
    );
    // Sem o recorte, a transferencia inflaria OS DOIS lados em 250.
    expect(rows.reduce((s, r) => s + Number(r.entradas), 0)).toBe(500);
    expect(rows.reduce((s, r) => s + Number(r.saidas), 0)).toBe(0);
  });
  await db.close();
});

test('12.5: projecao_de_caixa e titulos_por_faixa EXCLUEM a perna de transferencia mesmo PENDENTE', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // Transferencia nasce efetivada; esta linha forja uma perna PENDENTE para
  // provar que o recorte e por `transferencia_id`, e nao por acaso de `efetivada`.
  await db.query(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, setor_id, transferencia_id)
     values ($1, $2, 70, 'entrada', public.hoje_no_espaco($1) + 7, false, $3, $4, gen_random_uuid())`,
    [c.espaco, c.conta, c.dono, c.setorA],
  );
  await titulo(db, c, { valor: 5, tipo: 'entrada', data: await dia(db, c.espaco, 7) });
  await comoUsuario(db, c.dono, async () => {
    // ANCORA: o titulo comum aparece.
    expect(await totalPorFaixa(db, c.espaco, 'entrada')).toBe(5);
    expect(await entradasProjetadas(db, c.espaco)).toBe(5);
  });
  await db.close();
});

test('12.5: parametro nulo e recusado com 22023 nas tres -- nunca vira vazio silencioso', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: com parametros validos as tres respondem.
    const { rows } = await db.query('select * from public.projecao_de_caixa($1, 4)', [c.espaco]);
    expect(rows).toHaveLength(4);

    const chamadas: [string, unknown[]][] = [
      ['select * from public.posicao_de_caixa($1)', [null]],
      [`select * from public.titulos_por_faixa($1, 'entrada')`, [null]],
      ['select * from public.titulos_por_faixa($1, $2::public.tipo_transacao)', [c.espaco, null]],
      ['select * from public.projecao_de_caixa($1, 13)', [null]],
      ['select * from public.projecao_de_caixa($1, $2::integer)', [c.espaco, null]],
      ['select * from public.projecao_de_caixa($1, 0)', [c.espaco]],
      ['select * from public.projecao_de_caixa($1, 105)', [c.espaco]],
    ];
    for (const [sql, params] of chamadas) {
      const erro = await erroDe(() => db.query(sql, params));
      expect(erro.code, sql).toBe('22023');
    }
  });
  await db.close();
});

test('12.5: as tres sao security definer, sem posso_no_setor e sem current_date no codigo', async () => {
  const db = await bancoComMigrationsReais();
  //  O MARCADOR AGORA E `-- 0071 `, e nao `-- 0068 `: a 0071 (BLOCO D) republica
  // as tres com a guarda de `ver_contas`. Trocar o numero aqui NAO afrouxa a
  // assercao -- ela continua exigindo UM marcador, e um corpo que voltasse ao da
  // 0068 (sem guarda) ficaria vermelho aqui e no `migration-0071-rpcs.spec.ts`.
  const { rows } = await db.query<{ proname: string; definer: boolean; marcador: boolean; proibido: boolean }>(`
    select p.proname,
           p.prosecdef as definer,
           p.prosrc like '%-- 0071 %' as marcador,
           exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                    where linha ~ '(posso_no_setor|current_date)' and linha !~ '^\\s*--') as proibido
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('posicao_de_caixa', 'titulos_por_faixa', 'projecao_de_caixa')
     order by p.proname
  `);
  // ANCORA POSITIVA: as tres existem.
  expect(rows.map((r) => r.proname)).toEqual(['posicao_de_caixa', 'projecao_de_caixa', 'titulos_por_faixa']);
  for (const r of rows) {
    expect(r, r.proname).toMatchObject({ definer: true, marcador: true, proibido: false });
  }
  // `authenticated` executa; `anon` nao.
  const { rows: g } = await db.query<{ proname: string; auth: boolean; anon: boolean }>(`
    select p.proname,
           has_function_privilege('authenticated', p.oid, 'execute') as auth,
           has_function_privilege('anon', p.oid, 'execute') as anon
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('posicao_de_caixa', 'titulos_por_faixa', 'projecao_de_caixa')
  `);
  expect(g).toHaveLength(3);
  for (const r of g) expect(r, r.proname).toMatchObject({ auth: true, anon: false });
  await db.close();
});

// ---------------------------------------------------------------------------
// RODADA 1 -- cartao no vencimento da fatura, coerencia de contas e data futura.
// ---------------------------------------------------------------------------

type Semana = { semana_inicio: string; entradas: string; saidas: string; saldo_acumulado: string };

async function projecao(db: PGlite, espaco: string): Promise<Semana[]> {
  const { rows } = await db.query<Semana>(
    `select semana_inicio::text as semana_inicio, entradas::text as entradas,
            saidas::text as saidas, saldo_acumulado::text as saldo_acumulado
       from public.projecao_de_caixa($1, 13)`, [espaco],
  );
  return rows;
}

const somar = (rows: Semana[], k: 'entradas' | 'saidas') =>
  Math.round(rows.reduce((s, r) => s + Number(r[k]) * 100, 0)) / 100;

/** Cartao que fecha dia 28 e vence dia 10 (do mes seguinte ao fechamento).
 *  Fora do total, como o cartao nasce no app. */
async function cartao(db: PGlite, c: Cenario): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas
       (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 0, false, 28, 10) returning id`, [c.espaco],
  );
  return rows[0].id;
}

/** Fechamento e segunda-feira da semana do vencimento do ciclo que contem HOJE,
 *  pela mesma regra de `gerar_fatura_de_cartao` -- calculados aqui, fora do
 *  `set role`, porque `hoje_no_espaco` e revogada de `authenticated`. */
async function cicloDeHoje(db: PGlite, espaco: string): Promise<{ fech: string; semanaVenc: string; hoje: string }> {
  const { rows } = await db.query<{ fech: string; semana: string; hoje: string }>(
    `with h as (select public.hoje_no_espaco($1) as d),
          f as (select case when h.d <= public.ciclo_do_cartao(28::smallint, h.d)
                            then public.ciclo_do_cartao(28::smallint, h.d)
                            else public.ciclo_do_cartao(28::smallint, (h.d + interval '1 month')::date) end as fech
                  from h),
          v as (select public.ciclo_do_cartao(10::smallint, (f.fech + interval '1 month')::date) as venc from f)
     select f.fech::text as fech,
            (v.venc - (extract(isodow from v.venc)::int - 1))::text as semana,
            (select d from h)::text as hoje
       from f, v`, [espaco],
  );
  return { fech: rows[0].fech, semanaVenc: rows[0].semana, hoje: rows[0].hoje };
}

test('12.5 R1: compra de cartao entra na semana do VENCIMENTO da fatura, efetivada ou nao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  await titulo(db, c, { valor: 300, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card });
  await titulo(db, c, { valor: 50, tipo: 'saida', data: ciclo.hoje, efetivada: false, conta: card });

  await comoUsuario(db, c.dono, async () => {
    const rows = await projecao(db, c.espaco);
    // ANCORA POSITIVA: a semana do vencimento existe na janela.
    const venc = rows.find((r) => r.semana_inicio === ciclo.semanaVenc);
    expect(venc).toBeDefined();
    expect(venc!.saidas).toBe('350.00');
    // E so ela: a semana da compra nao desconta nada.
    expect(somar(rows, 'saidas')).toBe(350);
    expect(rows[0].saidas).toBe('0.00');
    // O cartao nao entra no caixa inicial: o saldo dele e divida.
    expect(rows[0].saldo_acumulado).toBe('1000.00');
    expect(rows[12].saldo_acumulado).toBe('650.00');
  });
  await db.close();
});

test('12.5 R1: fatura PAGA sai da projecao -- o pagamento ja esta no caixa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  await titulo(db, c, { valor: 300, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card });

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes de pagar, a fatura esta na projecao.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(300);

    const { rows: f } = await db.query<{ id: string }>(
      'select public.gerar_fatura_de_cartao($1, $2::date) as id', [card, ciclo.fech],
    );
    // Gerar a fatura (sem pagar) nao muda nada.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(300);
    await db.query('select public.pagar_fatura_de_cartao($1, $2, $3::date)', [f[0].id, c.conta, ciclo.hoje]);

    const rows = await projecao(db, c.espaco);
    expect(somar(rows, 'saidas')).toBe(0);
    // O dinheiro NAO sumiu: saiu do caixa de hoje pela transferencia.
    expect(rows[0].saldo_acumulado).toBe('700.00');
    expect(rows[12].saldo_acumulado).toBe('700.00');
  });
  await db.close();
});

test('12.5 R1: a fatura NAO vaza -- o funcionario do setor B nao ve compra sem setor nem do setor A no cartao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  await titulo(db, c, { valor: 100, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card, setor: null });
  await titulo(db, c, { valor: 10, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card, setor: c.setorA });
  await titulo(db, c, {
    valor: 1, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card, setor: c.setorB, autor: c.funcionario,
  });
  // A fatura existe e o TOTAL dela soma as tres compras (111) -- e o numero
  // que NAO pode chegar ao funcionario.
  await comoUsuario(db, c.dono, async () => {
    await db.query('select public.gerar_fatura_de_cartao($1, $2::date)', [card, ciclo.fech]);
  });
  const { rows: tot } = await db.query<{ total: string }>(
    'select total::text as total from public.fatura_de_cartao where conta_id = $1', [card],
  );
  expect(tot[0].total).toBe('111.00');

  // ANCORA POSITIVA: o dono ve as tres.
  await comoUsuario(db, c.dono, async () => {
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(111);
  });
  await comoUsuario(db, c.funcionario, async () => {
    // A regua: a policy de `transacoes` mostra a ele so a compra DELE.
    const { rows: pol } = await db.query<{ s: string }>(
      'select coalesce(sum(valor), 0)::text as s from public.transacoes where conta_id = $1', [card],
    );
    expect(Number(pol[0].s)).toBe(1);
    // ANCORA POSITIVA dele: a propria compra aparece -- e so ela.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(1);
  });
  await db.close();
});

test('12.5 R1: caixa inicial e fluxo cobrem o MESMO conjunto -- titulo da Reserva (fora do total) nao entra', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const d = await dia(db, c.espaco, 7);
  await titulo(db, c, { valor: 5, tipo: 'entrada', data: d });
  await titulo(db, c, { valor: 999, tipo: 'entrada', data: d, conta: c.fora });

  await comoUsuario(db, c.dono, async () => {
    const rows = await projecao(db, c.espaco);
    // ANCORA POSITIVA: o titulo do Banco entra; o caixa inicial so tem o Banco.
    expect(somar(rows, 'entradas')).toBe(5);
    expect(rows[0].saldo_acumulado).toBe('1000.00');
    expect(rows[12].saldo_acumulado).toBe('1005.00');
  });
  await db.close();
});

test('12.5 R1: efetivado com data FUTURA nao some -- fica fora do efetivado de hoje e entra no fluxo da semana dele', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 200, tipo: 'saida', data: await dia(db, c.espaco, 14), efetivada: true });

  await comoUsuario(db, c.dono, async () => {
    const { rows: pos } = await db.query<{ nome: string; saldo_efetivado: string; saldo_projetado: string }>(
      'select nome, saldo_efetivado, saldo_projetado from public.posicao_de_caixa($1)', [c.espaco],
    );
    const banco = pos.find((r) => r.nome === 'Banco')!;
    // ANCORA: o efetivado continua cortando em HOJE...
    expect(banco.saldo_efetivado).toBe('1000.00');
    // ...e o projetado ja conta a saida futura.
    expect(banco.saldo_projetado).toBe('800.00');

    const rows = await projecao(db, c.espaco);
    expect(somar(rows, 'saidas')).toBe(200);
    expect(rows[0].saldo_acumulado).toBe('1000.00');
    expect(rows[12].saldo_acumulado).toBe('800.00');
  });
  await db.close();
});

test('12.5 R1: baixa com data FUTURA volta ao projetado e sai como fluxo na semana da baixa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const t = await titulo(db, c, { valor: 400, tipo: 'entrada', data: await dia(db, c.espaco, 21) });
  const dBaixa = await dia(db, c.espaco, 10);
  const { rows: sem } = await db.query<{ s: string }>(
    `select ($1::date - (extract(isodow from $1::date)::int - 1))::text as s`, [dBaixa],
  );

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes da baixa, 400 projetados.
    expect(await projetadoDoBanco(db, c.espaco)).toBe('1400.00');
  });

  // 🔴 ADAPTADO PELA 0069: ver o docblock de `baixaFuturaDireta`. A porta
  // (`baixar_titulo`) passou a recusar data futura; a PERNA (3) que este teste
  // mede continua valendo para a linha ja gravada no livro.
  await baixaFuturaDireta(db, c, t, 150, dBaixa);

  await comoUsuario(db, c.dono, async () => {
    const { rows: pos } = await db.query<{ nome: string; saldo_efetivado: string; saldo_projetado: string }>(
      'select nome, saldo_efetivado, saldo_projetado from public.posicao_de_caixa($1)', [c.espaco],
    );
    const banco = pos.find((r) => r.nome === 'Banco')!;
    expect(banco.saldo_efetivado).toBe('1000.00');   // corta em hoje
    expect(banco.saldo_projetado).toBe('1400.00');   // os 150 nao sumiram

    const rows = await projecao(db, c.espaco);
    expect(rows.find((r) => r.semana_inicio === sem[0].s)!.entradas).toBe('150.00');
    expect(somar(rows, 'entradas')).toBe(400);
    expect(rows[12].saldo_acumulado).toBe('1400.00');
  });
  await db.close();
});

test('12.5 R1: CONSERVACAO -- caixa de hoje + fluxo das 13 semanas fecha com o que de fato vai existir', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  await titulo(db, c, { valor: 500, tipo: 'entrada', data: await dia(db, c.espaco, 7) });                    // pendente
  await titulo(db, c, { valor: 200, tipo: 'saida', data: await dia(db, c.espaco, 14), efetivada: true });    // efetivado futuro
  const t = await titulo(db, c, { valor: 400, tipo: 'entrada', data: await dia(db, c.espaco, 21) });         // baixa futura
  await titulo(db, c, { valor: 999, tipo: 'entrada', data: await dia(db, c.espaco, 7), conta: c.fora });    // fora do total
  await titulo(db, c, { valor: 300, tipo: 'saida', data: ciclo.hoje, efetivada: true, conta: card });        // cartao
  await titulo(db, c, { valor: 40, tipo: 'saida', data: '2026-09-01', efetivada: true });                   // passado
  const dBaixa = await dia(db, c.espaco, 10);
  const dTransf = await dia(db, c.espaco, 20);

  // 🔴 ADAPTADO PELA 0069 (item 67): as DUAS semeaduras futuras deste teste
  // passavam pelas portas, e as duas portas passaram a recusar data futura.
  // Elas viram escrita DIRETA, como superusuario, pelo motivo do docblock de
  // `baixaFuturaDireta`: o que se mede aqui sao as pernas (2) e (3) de
  // `projecao_de_caixa`, que continuam certas e continuam tendo de valer para a
  // linha gravada antes da 0069.
  await baixaFuturaDireta(db, c, t, 150, dBaixa);
  //  A TRANSFERENCIA FUTURA do Banco (no caixa) para a Reserva (fora dele):
  // dinheiro que sai do caixa de verdade. As DUAS pernas nascem juntas e com o
  // MESMO `transferencia_id`, como `transferir_entre_contas` as cria -- e
  // `transacoes.transferencia_id` e coluna FECHADA para `authenticated`
  // (0068:1923-1945), o que e mais uma razao de a semeadura ser superusuario.
  const par = randomUUID();
  for (const [conta, tipo] of [[c.conta, 'saida'], [c.fora, 'entrada']] as const) {
    await db.query(
      `insert into public.transacoes
         (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, transferencia_id)
       values ($1, $2, 100, $3::public.tipo_transacao, 'reserva', $4::date, true, $5, $6)`,
      [c.espaco, conta, tipo, dTransf, c.dono, par],
    );
  }

  await comoUsuario(db, c.dono, async () => {
    const rows = await projecao(db, c.espaco);
    const { rows: pos } = await db.query<{ nome: string; saldo_efetivado: string; saldo_projetado: string }>(
      'select nome, saldo_efetivado, saldo_projetado from public.posicao_de_caixa($1)', [c.espaco],
    );
    const banco = pos.find((r) => r.nome === 'Banco')!;

    // ANCORA: o ponto de partida e o efetivado de HOJE do Banco (1000 - 40).
    expect(banco.saldo_efetivado).toBe('960.00');
    expect(Number(rows[0].saldo_acumulado)).toBe(960 + Number(rows[0].entradas) - Number(rows[0].saidas));

    // O QUE VAI EXISTIR: o projetado do Banco (tudo o que vai ter andado nele
    // + pendentes) menos a fatura do cartao em aberto.
    // 1000 - 40 + 500 - 200 + 150 + 250 - 100 = 1560; - 300 do cartao = 1260.
    expect(banco.saldo_projetado).toBe('1560.00');
    expect(rows[12].saldo_acumulado).toBe('1260.00');
    expect(Number(rows[12].saldo_acumulado)).toBe(Number(banco.saldo_projetado) - 300);
    // E o fluxo e exatamente a diferenca: nada contado duas vezes, nada sumido.
    expect(Math.round((somar(rows, 'entradas') - somar(rows, 'saidas')) * 100) / 100).toBe(1260 - 960);
  });
  await db.close();
});

// ---------------------------------------------------------------------------
// RODADA 2 -- baixa de compra de cartao, vazamento das pernas 2 e 3, e o ciclo
// vencido mais recente.
// ---------------------------------------------------------------------------

test('12.5 R2: compra de cartao baixada pelo Banco com data PASSADA nao sai de novo na fatura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  const t = await titulo(db, c, { valor: 300, tipo: 'saida', data: ciclo.hoje, conta: card });
  const ontem = await dia(db, c.espaco, -1);

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: sem baixa, os 300 saem no vencimento da fatura.
    const antes = await projecao(db, c.espaco);
    expect(somar(antes, 'saidas')).toBe(300);
    expect(antes[12].saldo_acumulado).toBe('700.00');

    await db.query('select public.baixar_titulo($1, 300, $2::date, $3)', [t, ontem, c.conta]);
    const rows = await projecao(db, c.espaco);
    // O dinheiro ja saiu do caixa de hoje pela baixa...
    expect(rows[0].saldo_acumulado).toBe('700.00');
    // ...e a fatura nao o desconta de novo.
    expect(somar(rows, 'saidas')).toBe(0);
    expect(rows[12].saldo_acumulado).toBe('700.00');
  });
  await db.close();
});

test('12.5 R2: compra de cartao baixada pelo Banco com data FUTURA sai UMA vez, na semana da baixa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const card = await cartao(db, c);
  const ciclo = await cicloDeHoje(db, c.espaco);
  const t = await titulo(db, c, { valor: 300, tipo: 'saida', data: ciclo.hoje, conta: card });
  const futuro = await dia(db, c.espaco, 10);

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: sem baixa, os 300 saem uma vez.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(300);
  });

  // 🔴 ADAPTADO PELA 0069 (item 67): ver o docblock de `baixaFuturaDireta`.
  await baixaFuturaDireta(db, c, t, 300, futuro);

  await comoUsuario(db, c.dono, async () => {
    const rows = await projecao(db, c.espaco);
    expect(rows[0].saldo_acumulado).toBe('1000.00');   // ainda nao saiu
    expect(somar(rows, 'saidas')).toBe(300);            // pela baixa, e so por ela
    expect(rows[12].saldo_acumulado).toBe('700.00');
  });
  await db.close();
});

test('12.5 R2: a perna do EFETIVADO FUTURO nao vaza -- setor A e sem setor ficam fora para o funcionario do setor B', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const d = await dia(db, c.espaco, 14);
  await titulo(db, c, { valor: 10, tipo: 'saida', data: d, efetivada: true, setor: c.setorA });
  await titulo(db, c, { valor: 100, tipo: 'saida', data: d, efetivada: true, setor: null });
  await titulo(db, c, { valor: 1, tipo: 'saida', data: d, efetivada: true, setor: c.setorB, autor: c.funcionario });

  // ANCORA POSITIVA: o dono ve as tres.
  await comoUsuario(db, c.dono, async () => {
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(111);
  });
  await comoUsuario(db, c.funcionario, async () => {
    // A regua: a policy mostra a ele so a DELE.
    const { rows: pol } = await db.query<{ s: string }>(
      'select coalesce(sum(valor), 0)::text as s from public.transacoes where conta_id = $1 and efetivada', [c.conta],
    );
    expect(Number(pol[0].s)).toBe(1);
    // ANCORA POSITIVA dele: a propria aparece -- e so ela.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(1);
  });
  await db.close();
});

test('12.5 R2: a perna da BAIXA FUTURA nao vaza -- setor A e sem setor ficam fora para o funcionario do setor B', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const venc = await dia(db, c.espaco, 21);
  const dBaixa = await dia(db, c.espaco, 10);
  const a = await titulo(db, c, { valor: 10, tipo: 'entrada', data: venc, setor: c.setorA });
  const n = await titulo(db, c, { valor: 100, tipo: 'entrada', data: venc, setor: null });
  const b = await titulo(db, c, { valor: 1, tipo: 'entrada', data: venc, setor: c.setorB, autor: c.funcionario });

  //  Baixa INTEGRAL e futura: o saldo zera, a perna (1) nao ve nada, e o
  // dinheiro so aparece pela perna (3).
  // 🔴 ADAPTADO PELA 0069 (item 67): ver o docblock de `baixaFuturaDireta`.
  for (const [id, v] of [[a, 10], [n, 100], [b, 1]] as const) {
    await baixaFuturaDireta(db, c, id, v, dBaixa);
  }

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: o dono ve as tres baixas.
    expect(somar(await projecao(db, c.espaco), 'entradas')).toBe(111);
  });
  await comoUsuario(db, c.funcionario, async () => {
    // A regua: pela policy, ele alcanca so o titulo DELE.
    const { rows: pol } = await db.query<{ s: string }>(
      'select coalesce(sum(valor), 0)::text as s from public.transacoes where conta_id = $1', [c.conta],
    );
    expect(Number(pol[0].s)).toBe(1);
    // ANCORA POSITIVA dele: a propria baixa aparece -- e so ela.
    expect(somar(await projecao(db, c.espaco), 'entradas')).toBe(1);
  });
  await db.close();
});

test('12.5 R2: o ciclo vencido MAIS RECENTE, nao pago e nunca emitido, entra na semana corrente; o anterior fica fora', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // Dias do cartao escolhidos a partir de HOJE para que o ultimo vencimento caia
  // pelo menos 10 dias atras (antes da semana corrente, qualquer que seja o dia).
  const { rows: dd } = await db.query<{ dv: number; df: number; fech_last: string; fech_prev: string; venc: string }>(
    `with h as (select public.hoje_no_espaco($1) as d),
          p as (select least(extract(day from (h.d - 10))::int, 28) as dv, h.d from h),
          q as (select p.dv, case when p.dv > 15 then p.dv - 15 else p.dv + 10 end as df,
                       make_date(extract(year from p.d - 10)::int, extract(month from p.d - 10)::int, p.dv) as venc
                  from p),
          r as (select q.*, case when q.df < q.dv then q.venc - (q.dv - q.df)
                                 else public.ciclo_do_cartao(q.df::smallint, (q.venc - interval '1 month')::date)
                            end as fech_last
                  from q)
     select r.dv, r.df, r.venc::text as venc, r.fech_last::text as fech_last,
            public.ciclo_do_cartao(r.df::smallint, (r.fech_last - interval '1 month')::date)::text as fech_prev
       from r`, [c.espaco],
  );
  const { dv, df, fech_last, fech_prev } = dd[0];
  const { rows: ct } = await db.query<{ id: string }>(
    `insert into public.contas
       (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao velho', 'cartao', 0, false, $2, $3) returning id`, [c.espaco, df, dv],
  );
  const card = ct[0].id;
  await titulo(db, c, { valor: 70, tipo: 'saida', data: fech_last, efetivada: true, conta: card });
  await titulo(db, c, { valor: 500, tipo: 'saida', data: fech_prev, efetivada: true, conta: card });
  // Nenhuma fatura emitida para este cartao.
  const { rows: fx } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.fatura_de_cartao where conta_id = $1', [card],
  );
  expect(fx[0].n).toBe(0);

  await comoUsuario(db, c.dono, async () => {
    const rows = await projecao(db, c.espaco);
    // ANCORA POSITIVA: o atraso do ultimo ciclo cai na semana corrente.
    expect(rows[0].saidas).toBe('70.00');
    // E o ciclo anterior (historico) nao e despejado junto.
    expect(somar(rows, 'saidas')).toBe(70);
    expect(rows[12].saldo_acumulado).toBe('930.00');
  });
  await db.close();
});

// ---------------------------------------------------------------------------
// RODADA 3 -- fatura EMITIDA, vencida e nao paga entra, seja qual for o ciclo.
// ---------------------------------------------------------------------------

/** Cartao com o ultimo vencimento pelo menos 10 dias atras, e os fechamentos
 *  dos tres ultimos ciclos vencidos: `ultimo`, `penultimo` e `antepenultimo`. */
async function cartaoVelho(db: PGlite, c: Cenario): Promise<{
  card: string; ultimo: string; penultimo: string; antepenultimo: string;
}> {
  const { rows } = await db.query<{ dv: number; df: number; ultimo: string; penultimo: string; antepenultimo: string }>(
    `with h as (select public.hoje_no_espaco($1) as d),
          p as (select least(extract(day from (h.d - 10))::int, 28) as dv, h.d from h),
          q as (select p.dv, case when p.dv > 15 then p.dv - 15 else p.dv + 10 end as df,
                       make_date(extract(year from p.d - 10)::int, extract(month from p.d - 10)::int, p.dv) as venc
                  from p),
          r as (select q.*, case when q.df < q.dv then q.venc - (q.dv - q.df)
                                 else public.ciclo_do_cartao(q.df::smallint, (q.venc - interval '1 month')::date)
                            end as fech
                  from q)
     select r.dv, r.df, r.fech::text as ultimo,
            public.ciclo_do_cartao(r.df::smallint, (r.fech - interval '1 month')::date)::text as penultimo,
            public.ciclo_do_cartao(r.df::smallint, (r.fech - interval '2 months')::date)::text as antepenultimo
       from r`, [c.espaco],
  );
  const { dv, df, ultimo, penultimo, antepenultimo } = rows[0];
  const { rows: ct } = await db.query<{ id: string }>(
    `insert into public.contas
       (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao velho', 'cartao', 0, false, $2, $3) returning id`, [c.espaco, df, dv],
  );
  return { card: ct[0].id, ultimo, penultimo, antepenultimo };
}

async function faturasDoCartao(db: PGlite, card: string): Promise<{ fechamento: string; paga: boolean }[]> {
  const { rows } = await db.query<{ fechamento: string; paga: boolean }>(
    `select fechamento::text as fechamento, paga_em is not null as paga
       from public.fatura_de_cartao where conta_id = $1 order by fechamento`, [card],
  );
  return rows;
}

test('12.5 R3: fatura EMITIDA antiga, vencida e nao paga entra na semana corrente', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const k = await cartaoVelho(db, c);
  await titulo(db, c, { valor: 70, tipo: 'saida', data: k.ultimo, efetivada: true, conta: k.card });
  await titulo(db, c, { valor: 500, tipo: 'saida', data: k.antepenultimo, efetivada: true, conta: k.card });

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: sem fatura, so o ultimo ciclo entra.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(70);

    // Emite a fatura do ANTEPENULTIMO ciclo -- e ela nao e paga.
    await db.query('select public.gerar_fatura_de_cartao($1, $2::date)', [k.card, k.antepenultimo]);
    expect(await faturasDoCartao(db, k.card)).toEqual([{ fechamento: k.antepenultimo, paga: false }]);

    const rows = await projecao(db, c.espaco);
    expect(rows[0].saidas).toBe('570.00');
    expect(somar(rows, 'saidas')).toBe(570);
  });
  await db.close();
});

test('12.5 R3: ciclo antigo SEM fatura emitida nao entra', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const k = await cartaoVelho(db, c);
  await titulo(db, c, { valor: 70, tipo: 'saida', data: k.ultimo, efetivada: true, conta: k.card });
  await titulo(db, c, { valor: 500, tipo: 'saida', data: k.penultimo, efetivada: true, conta: k.card });
  await titulo(db, c, { valor: 900, tipo: 'saida', data: k.antepenultimo, efetivada: true, conta: k.card });

  await comoUsuario(db, c.dono, async () => {
    // Emite SO o penultimo: o antepenultimo continua sem fatura.
    await db.query('select public.gerar_fatura_de_cartao($1, $2::date)', [k.card, k.penultimo]);
    expect(await faturasDoCartao(db, k.card)).toEqual([{ fechamento: k.penultimo, paga: false }]);

    const rows = await projecao(db, c.espaco);
    // ANCORA POSITIVA: o ultimo (70) e o emitido (500) entram...
    expect(rows[0].saidas).toBe('570.00');
    // ...e o antepenultimo, nunca emitido, nao.
    expect(somar(rows, 'saidas')).toBe(570);
  });
  await db.close();
});

test('12.5 R3: o ciclo que e o mais recente E emitido conta UMA vez', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const k = await cartaoVelho(db, c);
  await titulo(db, c, { valor: 70, tipo: 'saida', data: k.ultimo, efetivada: true, conta: k.card });

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: sem fatura, o ultimo ciclo ja entra com 70.
    expect(somar(await projecao(db, c.espaco), 'saidas')).toBe(70);

    await db.query('select public.gerar_fatura_de_cartao($1, $2::date)', [k.card, k.ultimo]);
    expect(await faturasDoCartao(db, k.card)).toEqual([{ fechamento: k.ultimo, paga: false }]);

    const rows = await projecao(db, c.espaco);
    expect(rows[0].saidas).toBe('70.00');
    expect(somar(rows, 'saidas')).toBe(70);
  });
  await db.close();
});
