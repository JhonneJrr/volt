import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Db = Awaited<ReturnType<typeof bancoComMigrationsReais>>;

/**
 * COBERTURA DESTA SUITE.
 *
 * Os 9 testes do brief da Task 3 provam os quatro verbos (`lancar`,
 * `editar_proprio`, `editar_alheio`, e o recorte por escopo em `transacoes`),
 * o desligamento imediato, e que o app pessoal nao muda.
 *
 * Os testes ADICIONAIS abaixo fecham seis buracos que o brief nao cobre
 * (tabela "Correcoes da auditoria a aplicar DENTRO de cada Task" do plano):
 *
 *  1. Dois POSITIVOS que faltavam: escopo `proprios` lancando e vendo a
 *     PROPRIA linha (nao so o caso "zero", que passa por vacuidade se o ramo
 *     `criado_por = auth.uid()` for apagado do SELECT); e `editar_proprio`
 *     editando de fato a propria linha (o brief so prova que ele NAO edita a
 *     alheia -- nunca que ele EDITA a propria).
 *  2. `apagar_lancamento` em espaco de EMPRESA, nos dois sentidos -- o unico
 *     DELETE que o brief testa e o do app pessoal, que entra pelo
 *     curto-circuito de `dono` (0022/backfill) e nunca prova o verbo.
 *  3. O desligado tem de ter LANCADO ANTES de ser desligado (senao a
 *     assercao de zero passa por vacuidade) e a assercao de zero cobre
 *     `contas` tambem -- `ativo` entra em `espacos_meus()`, que governa as
 *     6 tabelas financeiras, nao so `transacoes`.
 *  4/5. A mutacao "apagar `and m.ativo`" do Step 6 do brief testava as TRES
 *     funcoes de uma vez (`espacos_onde_posso`, `espacos_escopo_tudo`,
 *     `meus_setores`) contra o cenario do desligado. Isolando cada uma:
 *     `espacos_onde_posso` fica provada pelo INSERT recusado (ela e a
 *     PRIMEIRA condicao da policy de insert, sem gate por cima). Mas
 *     `espacos_escopo_tudo` e `meus_setores` sao usadas SO dentro do OR de
 *     `transacoes_select`, atras de `espaco_id in (select espacos_meus())`
 *     -- que JA filtra `ativo` na mesma linha. Ou seja: com o desligado
 *     comum, essas duas clausulas de `ativo` sao logicamente inalcancaveis
 *     e qualquer mutacao nelas fica MASCARADA. Os dois testes "chamada
 *     direta" abaixo contornam isso chamando a funcao em si (nao a policy),
 *     o que de fato observa a clausula. `espacos_meus()` ganha sua PROPRIA
 *     mutacao (item 5) -- e essa e a que o teste do desligado (item 3, com
 *     `contas`) prova.
 *
 * Alem disso, a suite prova `contas_delete` (decisao 3 do brief): a policy
 * passa a exigir DONO por causa do `on delete cascade` de `transacoes.conta_id`
 * -- um funcionario de escopo `proprios`, que nao ve o lancamento dos outros,
 * apagaria o historico inteiro da empresa apagando so a conta.
 */

/** Uma empresa com dois setores e um lancamento em cada. */
async function cenario(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: s } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial'),($1,'Logistica') returning id`, [espaco],
  );
  const [comercial, logistica] = [s[0].id, s[1].id];
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [espaco],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  async function pessoaCom(email: string, setor: string, escopo: string, permissoes: string[]) {
    const uid = await criarUsuario(db, { email });
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1,$2,$3::public.escopo_cargo,$4::public.permissao_cargo[]) returning id`,
      [espaco, `cargo-${email}`, escopo, `{${permissoes.join(',')}}`],
    );
    await db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id, cargo_id)
       values ($1,$2,'membro',$3,$4)`, [espaco, uid, setor, c[0].id],
    );
    return uid;
  }

  // Lancamentos: um em cada setor, ambos autoria do dono.
  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data, setor_id)
       values ($1,$2,'saida',10,'do comercial',current_date,$3)`, [espaco, conta[0].id, comercial],
    );
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data, setor_id)
       values ($1,$2,'saida',20,'da logistica',current_date,$3)`, [espaco, conta[0].id, logistica],
    );
  });

  return { db, espaco, dono, comercial, logistica, conta: conta[0].id, pessoaCom };
}

test('escopo tudo VE os dois setores', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('tudo@acme.local', c.comercial, 'tudo', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(2);
  });
});

test('escopo setor ve SO o proprio setor -- e recebe ZERO do outro', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('setor@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ descricao: string }>(`select descricao from public.transacoes`);
    expect(rows.map((r) => r.descricao)).toEqual(['do comercial']);
  });
});

test('escopo proprios nao ve lancamento de outro autor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('proprios@acme.local', c.comercial, 'proprios', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(0);
  });
});

// Requisito adicional 1 (primeiro POSITIVO): o teste "ZERO linhas" acima
// passaria mesmo se o ramo `criado_por = auth.uid()` do SELECT fosse apagado
// -- ele nunca lanca nada, so olha o que o dono lancou. Este aqui lanca com o
// PROPRIO cargo (escopo proprios) e prova que a linha aparece para o autor e
// so para ele -- as dos outros dois setores continuam fora.
test('escopo proprios LANCA e VE a propria linha, continuando sem ver a do dono', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('so-o-meu@acme.local', c.comercial, 'proprios', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'meu proprio',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query<{ descricao: string }>(
      `select descricao from public.transacoes order by descricao`,
    );
    expect(rows.map((r) => r.descricao)).toEqual(['meu proprio']);
  });
});

test('sem o verbo lancar, o INSERT e recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('mudo@acme.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
         values ($1,$2,'saida',5,'nao devia',current_date)`, [c.espaco, c.conta],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

test('com o verbo lancar, o INSERT passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('voz@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'meu',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query(`select id from public.transacoes where descricao = 'meu'`);
    expect(rows).toHaveLength(1);
  });
});

test('editar_proprio NAO deixa editar o dos outros', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('so-meu@acme.local', c.comercial, 'tudo', ['lancar', 'editar_proprio']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ rowCount: number }>(
      `update public.transacoes set valor = 999 where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(0);   // policy nao levanta erro no UPDATE: filtra a linha
  });
  const { rows } = await c.db.query<{ valor: string }>(
    `select valor from public.transacoes where descricao = 'do comercial'`,
  );
  expect(Number(rows[0].valor)).toBe(10);
});

// Requisito adicional 1 (segundo POSITIVO): o teste acima so prova que
// `editar_proprio` NAO deixa editar o alheio. Nenhum teste do brief prova que
// ele DEIXA editar o proprio -- este fecha esse buraco com 1 linha em
// RETURNING, e confirma o valor persistido.
test("['lancar','editar_proprio'] edita o PROPRIO com 1 linha em RETURNING", async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('edita-o-meu@acme.local', c.comercial, 'proprios', ['lancar', 'editar_proprio']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'vou editar',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query<{ id: string }>(
      `update public.transacoes set valor = 42 where descricao = 'vou editar' returning id`,
    );
    expect(rows).toHaveLength(1);
    const { rows: conferido } = await c.db.query<{ valor: string }>(
      `select valor from public.transacoes where descricao = 'vou editar'`,
    );
    expect(Number(conferido[0].valor)).toBe(42);
  });
});

test('editar_alheio deixa', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('chefe@acme.local', c.comercial, 'tudo', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(
      `update public.transacoes set valor = 999 where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(1);
  });
});

// Requisito adicional 2 (1/2): unico DELETE que o brief prova e o do app
// pessoal, que passa pelo curto-circuito de `dono` sem nunca encostar no
// verbo `apagar_lancamento`. Este prova o lado que PASSA em espaco de
// EMPRESA: com o verbo, a pessoa apaga a PROPRIA linha.
test('apagar_lancamento em espaco de EMPRESA: com o verbo, apaga o proprio', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('apaga-o-meu@acme.local', c.comercial, 'proprios', ['lancar', 'apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'vou apagar',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'vou apagar' returning id`,
    );
    expect(rows).toHaveLength(1);
  });
});

// Requisito adicional 2 (2/2): o lado que RECUSA -- sem o verbo, zero linhas
// (a policy filtra, nao levanta erro em DELETE).
test('apagar_lancamento em espaco de EMPRESA: sem o verbo, recebe ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('nao-apaga@acme.local', c.comercial, 'proprios', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'nao vou apagar',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'nao vou apagar' returning id`,
    );
    expect(rows).toHaveLength(0);
    const { rows: sobrou } = await c.db.query(
      `select id from public.transacoes where descricao = 'nao vou apagar'`,
    );
    expect(sobrou).toHaveLength(1);
  });
});

// Requisito adicional 3: refeito para LANCAR ANTES de ser desligado (senao a
// assercao de zero passa por vacuidade -- ninguem nunca teve nada para
// perder) e para assertar zero TAMBEM em `contas`, porque `ativo` entra em
// `espacos_meus()`, que governa as 6 tabelas financeiras, nao so
// `transacoes`.
test('MEMBRO DESLIGADO perde tudo na hora: zero leitura (transacoes E contas) e insert recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex@acme.local', c.comercial, 'tudo', ['lancar']);

  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'lancado antes de sair',current_date)`, [c.espaco, c.conta],
    );
    const { rows: antes } = await c.db.query(`select id from public.transacoes`);
    expect(antes.length).toBeGreaterThan(0); // sanity: tinha algo para perder
  });

  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);

  await comoUsuario(c.db, uid, async () => {
    const { rows: transacoes } = await c.db.query(`select id from public.transacoes`);
    expect(transacoes).toHaveLength(0);

    const { rows: contas } = await c.db.query(`select id from public.contas`);
    expect(contas).toHaveLength(0);

    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
         values ($1,$2,'saida',5,'zumbi',current_date)`, [c.espaco, c.conta],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

// Requisitos adicionais 4/5, e um TERCEIRO buraco achado durante a propria
// prova por mutacao (nao estava no plano -- apareceu ao isolar a mutacao 3
// linha por linha, exatamente o que o requisito 4 pede para fazer).
//
// `espacos_escopo_tudo()` e `meus_setores()` so aparecem no OR de
// `transacoes_select`, atras de `espaco_id in (select espacos_meus())` -- que
// JA filtra `ativo` na MESMA linha de `espaco_membros`: mutar o `ativo`
// dessas duas nunca vira vermelho por ali.
//
// `espacos_onde_posso()` PARECIA coberta pelo INSERT recusado do teste do
// desligado -- mas NAO esta: o WITH CHECK de `transacoes_insert` tem uma
// SEGUNDA perna (`espaco_id in espacos_escopo_tudo() OR setor_id is not
// distinct from meu_setor_no(espaco_id)`) que TAMBEM filtra `ativo`
// (`meu_setor_no`, sem mutar), e essa perna sozinha ja barra o insert do
// desligado. Rodei a mutacao isolada em `espacos_onde_posso()` e o teste do
// desligado continuou TODO verde -- medido, nao suposto (ver o relatorio).
//
// As TRES funcoes ficam provadas chamando a funcao DIRETAMENTE -- contorna
// todo gate de policy, o que torna a clausula `and m.ativo` de cada uma
// observavel isoladamente.
test('membro desligado some de espacos_onde_posso(), mesmo chamando a funcao direto', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex-posso@acme.local', c.comercial, 'tudo', ['lancar']);
  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(
      `select * from public.espacos_onde_posso('lancar'::public.permissao_cargo) as t(espaco_id)`,
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro desligado some de espacos_escopo_tudo(), mesmo chamando a funcao direto', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex-tudo@acme.local', c.comercial, 'tudo', []);
  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select * from public.espacos_escopo_tudo() as t(espaco_id)`);
    expect(rows).toHaveLength(0);
  });
});

test('membro desligado some de meus_setores(), mesmo chamando a funcao direto', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex-setor@acme.local', c.comercial, 'setor', []);
  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select * from public.meus_setores() as t(setor_id)`);
    expect(rows).toHaveLength(0);
  });
});

// Decisao 3 do brief: `contas_delete` passa a exigir DONO. Nao e sobre
// visibilidade -- `transacoes.conta_id` tem `on delete cascade`, que roda em
// trigger de integridade referencial com row security DESLIGADA. Sem isso, um
// funcionario de escopo `proprios` (que nao ve o lancamento dos outros)
// apagaria uma conta e levaria o historico inteiro da empresa junto.
// A conta e escopada por `espaco_id = c.espaco` de proposito: `criarUsuario`
// dispara o gatilho de signup, que da a CADA pessoa (dono e funcionario) o
// PROPRIO espaco pessoal com a PROPRIA conta "Carteira" -- e nele, todo mundo
// e dono. Um `delete from public.contas` sem WHERE apagaria essa conta
// pessoal (RLS legitimamente deixa), e o teste mediria a coisa errada.
test('contas_delete: funcionario que NAO e dono recebe ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('nao-e-dono@acme.local', c.comercial, 'tudo', ['lancar', 'apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.contas where espaco_id = $1 returning id`, [c.espaco],
    );
    expect(rows).toHaveLength(0);
    const { rows: sobrou } = await c.db.query(
      `select id from public.contas where espaco_id = $1`, [c.espaco],
    );
    expect(sobrou).toHaveLength(1);
  });
});

test('contas_delete: o DONO apaga a conta', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.contas where espaco_id = $1 returning id`, [c.espaco],
    );
    expect(rows).toHaveLength(1);
  });
});

test('O APP PESSOAL NAO MUDA: dono do proprio espaco ve e lanca como sempre', async () => {
  const db = await bancoComMigrationsReais(32);
  const pessoa = await criarUsuario(db, { email: 'eu@pessoal.local' });
  const { rows: conta } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`, [pessoa],
  );
  await comoUsuario(db, pessoa, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',7,'meu cafe',current_date)`, [pessoa, conta[0].id],
    );
    const { rows } = await db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(1);
    const ed = await db.query(`update public.transacoes set valor = 8 returning id`);
    expect(ed.rows).toHaveLength(1);
    const del = await db.query(`delete from public.transacoes returning id`);
    expect(del.rows).toHaveLength(1);
  });
});
