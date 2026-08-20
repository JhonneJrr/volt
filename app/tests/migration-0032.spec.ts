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

// Achado C1 da revisao de 2026-08-20 (CRITICO): a forma original de
// `or setor_id is null` no SELECT expunha TODO lancamento sem setor do dono
// (pro-labore, folha, fornecedor -- 0031:126-129 explica por que o dono nunca
// tem setor) a QUALQUER funcionario, inclusive escopo 'proprios', cuja
// promessa inteira e "so ve os proprios". O gate `espacos_sem_setor()` so
// libera esse ramo quando o nulo e ESTRUTURAL (empresa que ainda nao criou
// setor nenhum -- caso 3 do cabecalho da 0031), nao quando e nulo de AUTOR
// SEM SETOR (caso 2). Os dois testes abaixo provam os dois sentidos.
test('escopo proprios NAO ve o lancamento de setor nulo do dono, numa empresa QUE TEM setores', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',30,'pro-labore',current_date)`, [c.espaco, c.conta],
    );
  });
  const uid = await c.pessoaCom('vaza@acme.local', c.comercial, 'proprios', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(0);
  });
});

test('numa empresa SEM NENHUM setor cadastrado, o setor nulo do dono continua visivel a quem nao e o autor', async () => {
  const db = await bancoComMigrationsReais(32);
  const dono = await criarUsuario(db, { email: 'dona@semsetor.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetor', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [espaco],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  const funcionario = await criarUsuario(db, { email: 'func@semsetor.local' });
  const { rows: c } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Qualquer','proprios'::public.escopo_cargo,'{lancar}'::public.permissao_cargo[]) returning id`,
    [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
    [espaco, funcionario, c[0].id],
  );

  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',30,'pro-labore',current_date)`, [espaco, conta[0].id],
    );
  });

  await comoUsuario(db, funcionario, async () => {
    const { rows } = await db.query<{ descricao: string }>(`select descricao from public.transacoes`);
    expect(rows.map((r) => r.descricao)).toEqual(['pro-labore']);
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

// Achado I2 (item 2) da revisao de 2026-08-20: a clausula de setor do INSERT
// (`setor_id is not distinct from meu_setor_no(espaco_id)`) nunca era
// exercitada por nenhum teste, porque o gatilho da 0031 sempre preenche
// `setor_id` com o do PROPRIO autor quando a coluna vem omitida -- o caminho
// so aparece quando o app manda `setor_id` EXPLICITO e alheio.
test('insert com setor_id explicito e ALHEIO ao autor e recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('so-comercial@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data, setor_id)
         values ($1,$2,'saida',5,'tentando logistica',current_date,$3)`, [c.espaco, c.conta, c.logistica],
      ),
    );
    expect(erro.code).toBe('42501');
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

// Achado I1 da revisao de 2026-08-20: `editar_alheio` era INERTE para quem
// nao tem escopo 'tudo' -- a perna de movimentacao do WITH CHECK exigia
// `criado_por = auth.uid()`, e o proprio CASO DE USO do verbo (supervisor de
// setor editando a linha do colega) nunca e o autor. A correcao tira a
// exigencia de autoria dessa perna -- autoria ja e governada pelo USING via
// editar_proprio/editar_alheio -- e deixa so a trava de destino do setor.
test('editar_alheio com escopo SETOR edita a linha do colega do MESMO setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('supervisor@acme.local', c.comercial, 'setor', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.transacoes set valor = 55 where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(1);
  });
  const { rows } = await c.db.query<{ valor: string }>(
    `select valor from public.transacoes where descricao = 'do comercial'`,
  );
  expect(Number(rows[0].valor)).toBe(55);
});

// Achado "Importante" da re-revisao de 2026-08-20: o `USING` novo do UPDATE
// (perna de setor, achado critico acima) ficou MAIS ESTREITO que
// `transacoes_select`, que tem uma quarta perna para o nulo ESTRUTURAL
// (`setor_id is null and espaco_id in espacos_sem_setor()`, achado C1). Sem
// espelhar essa perna, o ator VIA a linha do colega (numa empresa sem
// nenhum setor -- "o caminho PADRAO" ate a Task 9, per 0031) e a escrita
// devolvia ZERO linhas em SILENCIO -- o defeito do I1 verbatim, so mudado
// de lugar.
test('numa empresa SEM NENHUM setor cadastrado, editar_alheio com escopo SETOR edita a linha do colega', async () => {
  const db = await bancoComMigrationsReais(32);
  const dono = await criarUsuario(db, { email: 'dona@semsetor2.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetor2', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [espaco],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  const colega = await criarUsuario(db, { email: 'colega@semsetor2.local' });
  const { rows: cColega } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Colega','proprios'::public.escopo_cargo,'{lancar}'::public.permissao_cargo[]) returning id`,
    [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
    [espaco, colega, cColega[0].id],
  );

  const supervisor = await criarUsuario(db, { email: 'supervisor@semsetor2.local' });
  const { rows: cSupervisor } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Supervisor','setor'::public.escopo_cargo,'{editar_alheio}'::public.permissao_cargo[]) returning id`,
    [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
    [espaco, supervisor, cSupervisor[0].id],
  );

  await comoUsuario(db, colega, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'do colega',current_date)`, [espaco, conta[0].id],
    );
  });

  await comoUsuario(db, supervisor, async () => {
    const { rows: visivel } = await db.query<{ descricao: string }>(`select descricao from public.transacoes`);
    expect(visivel.map((r) => r.descricao)).toEqual(['do colega']); // o SELECT ja liberava

    const { rows } = await db.query<{ id: string }>(
      `update public.transacoes set valor = 99 where descricao = 'do colega' returning id`,
    );
    expect(rows).toHaveLength(1); // a escrita tem de acompanhar a leitura
  });
});

// Achado I2 (item 3): a trava de movimentacao continua valendo mesmo depois
// do fix do I1 -- ela so parou de exigir autoria, nao parou de existir. Quem
// nao tem escopo 'tudo' continua sem poder mover a linha para outro setor,
// mesmo tendo o verbo para editar a linha. Este teste (editar_alheio sobre a
// linha do COLEGA) prova a propriedade fim-a-fim, mas NAO isola a mutacao:
// como o colega nao e o autor, mover a linha para 'logistica' TAMBEM a
// esconderia de `transacoes_select` (pos-Postgres: "se um UPDATE usa um
// SELECT -- aqui, o WHERE precisa LER a linha -- as policies de SELECT
// TAMBEM se aplicam"). As duas policies bloqueiam ao mesmo tempo, entao
// mutar SO a trava de `transacoes_update` nao muda o resultado deste teste
// -- medido, nao suposto (ver o relatorio). O teste abaixo isola a trava de
// verdade.
test('quem NAO tem escopo tudo nao move a linha do COLEGA para outro setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('supervisor2@acme.local', c.comercial, 'setor', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `update public.transacoes set setor_id = $1 where descricao = 'do comercial'`, [c.logistica],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

// Este e o teste que ISOLA a trava de movimentacao de `transacoes_update`,
// sem a confusao de `transacoes_select` acima: o ator e o PROPRIO autor da
// linha (`editar_proprio`), entao `criado_por = auth.uid()` mantem a linha
// visivel em `transacoes_select` NAO IMPORTA o setor -- so a trava do
// `transacoes_update` pode bloquear esta mutacao, e e essa que a mutacao 3
// (Step 6) prova isolada.
test('quem tem so editar_proprio (escopo setor) nao move a PROPRIA linha para outro setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('autor-proprio@acme.local', c.comercial, 'setor', ['lancar', 'editar_proprio']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'minha propria',current_date)`, [c.espaco, c.conta],
    );
    const erro = await erroDe(() =>
      c.db.query(
        `update public.transacoes set setor_id = $1 where descricao = 'minha propria'`, [c.logistica],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

// Achado CRITICO da re-revisao de 2026-08-20: o `USING` de `transacoes_update`
// da a QUALQUER linha do espaco para quem tem `editar_alheio` -- sem nenhum
// recorte de setor -- porque nem `espacos_meus()` nem `espacos_onde_posso()`
// olham `setor_id`. Antes da correcao do I1, a perna 3 do `WITH CHECK`
// (`criado_por = auth.uid()`) barrava esse alcance por acidente; tirar essa
// exigencia (I1) reabriu o buraco. E a MESMA classe do achado A4 (a razao de
// `transacoes_delete` ter a segunda perna): uma instrucao SEM `where` e SEM
// `returning` nao LE nenhuma coluna da linha, entao `transacoes_select`
// nunca entra em jogo (a regra do Postgres "se um UPDATE/DELETE usa um
// SELECT, as policies de SELECT tambem se aplicam" so vale quando ha algo a
// LER) -- e o `USING` do UPDATE, sozinho, nao tinha recorte nenhum. Um ator
// com `editar_alheio` e escopo 'setor' rodando `update ... set valor = 0`
// (sem where) atualizaria TODAS as linhas do espaco, inclusive a do dono.
// A correcao espelha a perna do A4 para dentro do `USING`.
test('editar_alheio com escopo SETOR: UPDATE CEGO (sem where, sem returning) fica preso ao proprio setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  // dono lanca um pro-labore SEM setor (autor sem setor -- caso 2 do
  // cabecalho da 0031), o mesmo dado que o achado C1 fechou.
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',30,'pro-labore',current_date)`, [c.espaco, c.conta],
    );
  });
  const uid = await c.pessoaCom('cego@acme.local', c.comercial, 'setor', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    // O ATAQUE: instrucao deliberadamente SEM where e SEM returning, para
    // nao acionar `transacoes_select` de jeito nenhum.
    await c.db.query(`update public.transacoes set valor = 0`);
  });
  // Confere via SUPERUSER (bypassa RLS) o que realmente foi tocado.
  const { rows } = await c.db.query<{ descricao: string; valor: string }>(
    `select descricao, valor from public.transacoes order by descricao`,
  );
  const porDescricao = Object.fromEntries(rows.map((r) => [r.descricao, Number(r.valor)]));
  expect(porDescricao['do comercial']).toBe(0);    // do PROPRIO setor: podia mudar
  expect(porDescricao['da logistica']).toBe(20);   // de OUTRO setor: nao podia mudar
  expect(porDescricao['pro-labore']).toBe(30);     // do DONO, sem setor: nao podia mudar
});

// Mesmo ataque, mas movendo `setor_id` -- o caminho que a re-revisao mediu
// levar ate o pro-labore do dono ficar LEGIVEL (setor_id deixa de ser nulo).
test('editar_alheio com escopo SETOR: UPDATE CEGO de setor_id nao rebatiza linhas alheias nem revela o pro-labore', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',30,'pro-labore',current_date)`, [c.espaco, c.conta],
    );
  });
  const uid = await c.pessoaCom('cego2@acme.local', c.comercial, 'setor', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(`update public.transacoes set setor_id = $1`, [c.comercial]); // sem where/returning
  });
  const { rows } = await c.db.query<{ descricao: string; setor_id: string | null }>(
    `select descricao, setor_id from public.transacoes order by descricao`,
  );
  const porDescricao = Object.fromEntries(rows.map((r) => [r.descricao, r.setor_id]));
  expect(porDescricao['do comercial']).toBe(c.comercial); // ja era o dele -- sem mudanca visivel
  expect(porDescricao['da logistica']).toBe(c.logistica); // NAO foi rebatizada
  expect(porDescricao['pro-labore']).toBeNull();           // NAO foi rebatizada -- continua invisivel
  // e o ator, numa consulta seguinte, continua sem ver o pro-labore do dono.
  await comoUsuario(c.db, uid, async () => {
    const { rows: visivel } = await c.db.query<{ descricao: string }>(`select descricao from public.transacoes`);
    expect(visivel.map((r) => r.descricao)).not.toContain('pro-labore');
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

// Achado I2 (item 4): a segunda perna de `transacoes_delete`
// (`criado_por = auth.uid() OR espaco_id in espacos_escopo_tudo()`) nunca
// era exercitada -- nenhum teste tinha o verbo `apagar_lancamento` E tentava
// apagar uma linha que NAO e sua. E a defesa central do achado A4 (0032:272-
// 278): sem essa perna, quem tem o verbo apagaria o que nao pode nem ver.
// Escopo 'proprios' aqui NUNCA enxerga a linha do dono via
// `transacoes_select` (nem `setor_id in meus_setores()`, que exige escopo
// 'setor'), entao esta prova, por si so, e AMBIGUA sobre qual policy barrou
// -- Postgres aplica a policy de SELECT tambem quando um DELETE precisa LER
// a linha para o WHERE (aqui, `descricao`), entao as duas travas empilham.
test('apagar_lancamento com escopo proprios: apagar a linha do DONO devolve ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('so-apaga-o-meu@acme.local', c.comercial, 'proprios', ['apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(0);
  });
  const { rows } = await c.db.query(`select id from public.transacoes where descricao = 'do comercial'`);
  expect(rows).toHaveLength(1);
});

// Este ISOLA a segunda perna de `transacoes_delete`, sem a confusao acima:
// escopo 'setor' no MESMO setor da linha do dono ('comercial') a mantem
// VISIVEL em `transacoes_select` via `setor_id in meus_setores()` -- entao
// so a trava de autoria/escopo_tudo do `transacoes_delete` pode devolver
// zero. Medido igual ao caso analogo do UPDATE (I2 item 3): rodar esta
// mutacao contra o teste ACIMA (escopo proprios) NAO vira vermelho, porque a
// policy de SELECT ja bloqueia por conta propria -- so este teste, isolado,
// prova a perna de verdade.
test('apagar_lancamento com escopo SETOR (mesmo setor, nao autor): apagar a linha do DONO devolve ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ve-mas-nao-apaga@acme.local', c.comercial, 'setor', ['apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(0);
  });
  const { rows } = await c.db.query(`select id from public.transacoes where descricao = 'do comercial'`);
  expect(rows).toHaveLength(1);
});

// Varredura da classe do achado critico acima (USING sem recorte de linha),
// pedida pela re-revisao de 2026-08-20: DELETE tambem e comando que NAO le
// coluna nenhuma quando roda sem `where`/`returning`, entao a MESMA pergunta
// vale para `transacoes_delete`. Diferente do UPDATE, o `USING` do DELETE
// (0032, Bloco B, ultima policy) NUNCA deu acesso a linha do colega -- a
// unica perna alem do verbo e `criado_por = auth.uid() OR espaco_id in
// espacos_escopo_tudo()`, sem ramo de setor -- entao nao ha correcao a
// fazer aqui; este teste so CONFIRMA que uma instrucao cega continua presa
// as proprias linhas (e as do dono, se ele tiver escopo_tudo, o que ele
// sempre tem). `INSERT` fica de fora da varredura por construcao: ele nao
// SELECIONA linha nenhuma para decidir o alvo -- cada INSERT especifica os
// proprios valores, e o WITH CHECK avalia so a linha sendo criada.
test('apagar_lancamento com escopo SETOR: DELETE CEGO (sem where, sem returning) so apaga a PROPRIA linha', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('cego-apaga@acme.local', c.comercial, 'setor', ['lancar', 'apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'minha para apagar',current_date)`, [c.espaco, c.conta],
    );
    await c.db.query(`delete from public.transacoes`); // sem where, sem returning -- de proposito
  });
  const { rows } = await c.db.query<{ descricao: string }>(`select descricao from public.transacoes order by descricao`);
  // sobra tudo, MENOS a propria linha que o ator apagou
  expect(rows.map((r) => r.descricao)).toEqual(['da logistica', 'do comercial']);
});

// Achado CRITICO da re-revisao de 2026-08-20 -- mas NAO causado por nenhuma
// correcao desta fase: e o desenho ORIGINAL da 0032 (medido identico nos
// commits ef6a4b1, d053562 e e4dddb3). A perna do A4 em `transacoes_delete`
// (`criado_por = auth.uid() OR espaco_id in espacos_escopo_tudo()`) admite a
// linha QUANDO o predicado vira verdade -- e quem tem `editar_alheio` pode
// FABRICAR essa precondicao escrevendo em `criado_por` antes de apagar. A
// licao: nao basta perguntar "existe forma cega deste verbo" -- tambem
// "outro verbo consegue fabricar a precondicao que este verbo confere".
// Prova a escalada INTEIRA em tres instrucoes, e que o gatilho
// `trg_autoria_imutavel` a fecha na instrucao do meio (nao na policy --
// `WITH CHECK` nao enxerga a linha OLD para saber que a autoria mudou).
test('escalada de autoria: delete direto falha, roubo de criado_por e recusado pelo gatilho, delete depois continua falhando', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ladrao@acme.local', c.comercial, 'setor', ['editar_alheio', 'apagar_lancamento']);
  await comoUsuario(c.db, uid, async () => {
    // 1. delete direto na linha do dono: a policy segura -- nao e o autor,
    // nao tem escopo_tudo.
    const deleteDireto = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'do comercial' returning id`,
    );
    expect(deleteDireto.rows).toHaveLength(0);

    // 2. o roubo de autoria: o GATILHO recusa (nao a policy -- USING deixa
    // a linha ser candidata, porque o ator tem editar_alheio no proprio
    // setor; e o BEFORE UPDATE que aborta antes do WITH CHECK).
    const erro = await erroDe(() =>
      c.db.query(`update public.transacoes set criado_por = $1 where descricao = 'do comercial'`, [uid]),
    );
    expect(erro.code).toBe('42501');

    // 3. delete depois: como o roubo foi recusado, criado_por NAO mudou --
    // continua falhando pela MESMA razao do passo 1. Sem o gatilho, este
    // delete devolveria 1 linha (a escalada completa).
    const deleteDepois = await c.db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'do comercial' returning id`,
    );
    expect(deleteDepois.rows).toHaveLength(0);
  });
  const { rows } = await c.db.query<{ criado_por: string }>(
    `select criado_por from public.transacoes where descricao = 'do comercial'`,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].criado_por).toBe(c.dono); // a autoria sobreviveu inteira -- 0031:64-65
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

// Mesmo molde para a funcao nova da 4a rodada. Ela e a UNICA das cinco cujo
// `and m.ativo` nao teria observador nenhum: a perna que a usa so acende em
// empresa sem setor, e um desligado ja perde tudo antes por `espacos_meus()`.
test('membro desligado some de espacos_escopo_setor(), mesmo chamando a funcao direto', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex-escopo@acme.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select * from public.espacos_escopo_setor() as t(espaco_id)`);
    expect(rows).toHaveLength(1); // sanity: ATIVO, o espaco aparece
  });
  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select * from public.espacos_escopo_setor() as t(espaco_id)`);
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

// ---------------------------------------------------------------------------
// Achado CRITICO da revisao de 2026-08-20 (4a rodada): o gatilho
// `trg_autoria_imutavel` barrava a ACAO REFERENCIAL da FK
// `criado_por -> auth.users ON DELETE SET NULL` (0023:42) -- porque essa acao
// E um `update transacoes set criado_por = null`. Resultado medido: apagar a
// conta de QUALQUER pessoa que ja tivesse lancado alguma coisa estourava
// 42501, no app pessoal que esta NO AR inclusive. A garantia da 0023:11-13
// ("apagar a propria conta nao apaga o historico do espaco") nao ficava
// enfraquecida -- ficava INVERTIDA: "nao da para apagar a conta".
//
// ⚠️ Estes dois testes asseram FORA de `comoUsuario` DE PROPOSITO, e nao e o
// defeito que o resto do arquivo evita: apagar linha de `auth.users` e o
// caminho do GoTrue/`auth.admin.deleteUser`/painel do Supabase, que roda como
// servico -- nunca como `authenticated`. Rodar isso dentro de `comoUsuario`
// mediria uma coisa que nao existe em producao. O que se afere aqui e a acao
// referencial e o gatilho, nao policy nenhuma.
test('apagar a conta de quem JA LANCOU: o delete passa e o historico do espaco fica, com autoria nula', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const funcionario = await c.pessoaCom('sai@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, funcionario, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'do funcionario',current_date)`, [c.espaco, c.conta],
    );
  });

  // o DONO encerra a conta -- 2 lancamentos com a autoria dele
  await c.db.query(`delete from auth.users where id = $1`, [c.dono]);
  // e o funcionario tambem
  await c.db.query(`delete from auth.users where id = $1`, [funcionario]);

  const { rows } = await c.db.query<{ descricao: string; criado_por: string | null }>(
    `select descricao, criado_por from public.transacoes where espaco_id = $1 order by descricao`, [c.espaco],
  );
  // as tres linhas SOBREVIVEM -- e so a autoria some (on delete set null)
  expect(rows.map((r) => r.descricao)).toEqual(['da logistica', 'do comercial', 'do funcionario']);
  expect(rows.map((r) => r.criado_por)).toEqual([null, null, null]);
});

test('APP PESSOAL: apagar a propria conta passa, e o lancamento fica com autoria nula', async () => {
  const db = await bancoComMigrationsReais(32);
  const pessoa = await criarUsuario(db, { email: 'vou-sair@pessoal.local' });
  const { rows: conta } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`, [pessoa],
  );
  await comoUsuario(db, pessoa, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',7,'meu cafe',current_date)`, [pessoa, conta[0].id],
    );
  });

  await db.query(`delete from auth.users where id = $1`, [pessoa]);

  const { rows } = await db.query<{ descricao: string; criado_por: string | null }>(
    `select descricao, criado_por from public.transacoes where espaco_id = $1`, [pessoa],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].criado_por).toBeNull();
});

// O outro lado da excecao do gatilho: ela vale SO para a transicao a nulo
// vinda de gatilho aninhado (a acao referencial). O usuario continua sem
// conseguir apagar autoria de proposito -- se so a transicao a nulo fosse
// excecionada, um `editar_alheio` destruiria em silencio o registro que
// `0031:64-65` promete que sobrevive ao desligamento.
test('o USUARIO nao apaga a autoria de proposito: set criado_por = null continua 42501, cego ou com where', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('apagador@acme.local', c.comercial, 'setor', ['lancar', 'editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    const comWhere = await erroDe(() =>
      c.db.query(`update public.transacoes set criado_por = null where descricao = 'do comercial'`),
    );
    expect(comWhere.code).toBe('42501');
    const cego = await erroDe(() => c.db.query(`update public.transacoes set criado_por = null`));
    expect(cego.code).toBe('42501');
  });
  const { rows } = await c.db.query<{ criado_por: string }>(
    `select criado_por from public.transacoes where descricao = 'do comercial'`,
  );
  expect(rows[0].criado_por).toBe(c.dono);
});

// ---------------------------------------------------------------------------
// Achado IMPORTANTE da mesma revisao: a quarta perna do `USING` de
// `transacoes_update` foi espelhada de `transacoes_select` (achado C1) com a
// justificativa "a perna nao acrescenta leitura nenhuma" -- verdadeira, e
// sobre LEITURA. Num `USING` de UPDATE ela acrescenta ESCRITA, e
// `espacos_sem_setor()` vale para QUALQUER membro: um ator de escopo
// `proprios` passava a sobrescrever a linha do dono e do colega. A perna
// agora exige tambem `espacos_escopo_setor()`.
//
// Os dois testes abaixo cobrem os DOIS sentidos para o ator `proprios`; o
// sentido positivo do escopo `setor` (a razao de a perna existir) e o teste
// `numa empresa SEM NENHUM setor cadastrado, editar_alheio com escopo SETOR
// edita a linha do colega`, que continua verde.

/** Empresa SEM nenhum setor cadastrado -- "o caminho PADRAO" ate a Task 9 (0031:20-21). */
async function empresaSemSetor(db: Db, prefixo: string) {
  const dono = await criarUsuario(db, { email: `dona@${prefixo}.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [prefixo],
  );
  const espaco = esp[0].id;
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [espaco],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  async function membro(email: string, escopo: string, permissoes: string[]) {
    const uid = await criarUsuario(db, { email });
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1,$2,$3::public.escopo_cargo,$4::public.permissao_cargo[]) returning id`,
      [espaco, `cargo-${email}`, escopo, `{${permissoes.join(',')}}`],
    );
    await db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
      [espaco, uid, c[0].id],
    );
    return uid;
  }

  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',30,'pro-labore',current_date)`, [espaco, conta[0].id],
    );
  });

  return { espaco, dono, conta: conta[0].id, membro };
}

test('empresa SEM setor: escopo proprios com editar_alheio NAO toca a linha do dono -- nem com where, nem cego', async () => {
  const db = await bancoComMigrationsReais(32);
  const e = await empresaSemSetor(db, 'semsetor3');
  const uid = await e.membro('proprios@semsetor3.local', 'proprios', ['lancar', 'editar_alheio', 'apagar_lancamento']);

  await comoUsuario(db, uid, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'minha',current_date)`, [e.espaco, e.conta],
    );
    // o SELECT MOSTRA a linha do dono (nulo estrutural -- achado C1, de
    // proposito): e por isso que so a escrita distingue os dois casos.
    const { rows: visivel } = await db.query<{ descricao: string }>(
      `select descricao from public.transacoes order by descricao`,
    );
    expect(visivel.map((r) => r.descricao)).toEqual(['minha', 'pro-labore']);

    // com where: zero linhas
    const { rows } = await db.query<{ id: string }>(
      `update public.transacoes set valor = 999 where descricao = 'pro-labore' returning id`,
    );
    expect(rows).toHaveLength(0);

    // CEGO (sem where, sem returning): so a propria linha muda
    await db.query(`update public.transacoes set valor = 111`);

    // e o DELETE nao escala junto
    const { rows: apagadas } = await db.query<{ id: string }>(
      `delete from public.transacoes where descricao = 'pro-labore' returning id`,
    );
    expect(apagadas).toHaveLength(0);
  });

  const { rows } = await db.query<{ descricao: string; valor: string }>(
    `select descricao, valor from public.transacoes where espaco_id = $1 order by descricao`, [e.espaco],
  );
  expect(rows.map((r) => [r.descricao, Number(r.valor)])).toEqual([['minha', 111], ['pro-labore', 30]]);
});

test('empresa SEM setor: escopo proprios EDITA a propria linha (a perna estreitada nao virou inercia)', async () => {
  const db = await bancoComMigrationsReais(32);
  const e = await empresaSemSetor(db, 'semsetor4');
  const uid = await e.membro('dono-de-si@semsetor4.local', 'proprios', ['lancar', 'editar_proprio']);

  await comoUsuario(db, uid, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'minha',current_date)`, [e.espaco, e.conta],
    );
    const { rows } = await db.query<{ id: string }>(
      `update public.transacoes set valor = 42 where descricao = 'minha' returning id`,
    );
    expect(rows).toHaveLength(1);
  });
  const { rows } = await db.query<{ valor: string }>(
    `select valor from public.transacoes where descricao = 'minha'`,
  );
  expect(Number(rows[0].valor)).toBe(42);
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
