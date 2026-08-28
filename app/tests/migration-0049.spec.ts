import { expect, test } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * A guarda de SERVIDOR contra apagar setor em uso (0049, Tarefa 1 do plano
 * A2). Antes desta migration, `apagarSetor` (app/src/lib/services/
 * hierarquia.ts) tinha SÓ a contagem do cliente -- sem chamador nenhum ainda,
 * mas o botão de apagar setor (Tarefas 2-5) não pode nascer antes desta rede
 * existir de verdade.
 *
 * COBERTURA: as CINCO tabelas que apontam para `setor_id` -- cada uma pina
 * SOZINHA (setor com uso em UMA tabela só, as outras quatro vazias), para que
 * enfraquecer qualquer um dos cinco `select count(*)` do trigger faça SÓ o
 * teste dela cair -- mesmo padrão de "cada FK com seu próprio teste de
 * tenancy cruzada" da suíte da 0031. Mais: setor sem uso nenhum apaga limpo,
 * o rollback devolve o buraco (delete silencioso via `on delete set null`), e
 * o dono do QUE FICA em `security definer` -- o trigger vê uso que o RLS
 * esconderia de um chamador comum.
 */

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

async function espacoComSetor(db: PGlite) {
  const dono = await criarUsuario(db, { email: `dona-${Date.now()}-${Math.random()}@setor049.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 049', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Comercial') returning id`,
    [espaco],
  );
  const setor = set[0].id;
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`,
    [espaco],
  );
  // Categoria SEM setor -- alvo de FK para transacao/orcamento quando o teste
  // não é sobre a tabela `categorias` em si (não pode contar para o uso dela).
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Genérica','tag','#666666','despesa') returning id`,
    [espaco],
  );
  return { dono, espaco, setor, conta: conta[0].id, categoriaGenerica: cat[0].id };
}

async function contagemDeSetores(db: PGlite, id: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.setores where id = $1`,
    [id],
  );
  return rows[0].n;
}

test('setor SEM uso nenhum apaga limpo -- a guarda nao bloqueia o caso normal', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`delete from public.setores where id = $1`, [c.setor]);
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(0);
});

test('espaco_membros em uso bloqueia -- errcode 55000, setor sobrevive', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  const funcionario = await criarUsuario(db, { email: 'func@setor049.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id) values ($1,$2,'membro',$3)`,
    [c.espaco, funcionario, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('pessoa');
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(1);
});

test('transacoes em uso bloqueia -- errcode 55000, setor sobrevive', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, categoria_id, tipo, valor, descricao, data, setor_id)
     values ($1,$2,$3,'saida',42.00,'gasto do setor',current_date,$4)`,
    [c.espaco, c.conta, c.categoriaGenerica, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('lancamento');
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(1);
});

test('categorias em uso bloqueia -- errcode 55000, setor sobrevive', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Aluguel do setor','house','#123456','despesa',$2)`,
    [c.espaco, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('categoria');
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(1);
});

test('orcamentos em uso bloqueia -- errcode 55000, setor sobrevive', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
     values ($1,$2,'2026-08',500,$3)`,
    [c.espaco, c.categoriaGenerica, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('orcamento');
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(1);
});

test('metas em uso bloqueia -- errcode 55000, setor sobrevive', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await db.query(
    `insert into public.metas (espaco_id, nome, valor_alvo, setor_id) values ($1,'Meta do setor',1000,$2)`,
    [c.espaco, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('meta');
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(1);
});

test('a mensagem agrega MAIS de uma tabela quando mais de uma esta em uso', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  await db.query(
    `insert into public.metas (espaco_id, nome, valor_alvo, setor_id) values ($1,'Meta',1000,$2)`,
    [c.espaco, c.setor],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, categoria_id, tipo, valor, descricao, data, setor_id)
     values ($1,$2,$3,'saida',10,'gasto',current_date,$4)`,
    [c.espaco, c.conta, c.categoriaGenerica, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('lancamento');
    expect(erro.message).toContain('meta');
  });
});

test('esvaziar as cinco tabelas libera o apagar -- a guarda mede uso, nao carimba o setor', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  const { rows: meta } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, nome, valor_alvo, setor_id) values ($1,'Meta',1000,$2) returning id`,
    [c.espaco, c.setor],
  );
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
  });
  await db.query(`delete from public.metas where id = $1`, [meta[0].id]);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`delete from public.setores where id = $1`, [c.setor]);
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(0);
});

test('espaco_membros de OUTRA pessoa tambem conta -- a contagem do trigger nao e por autoria', async () => {
  // NOME HONESTO (achado Minor 3 da revisao): este teste roda o delete como
  // o DONO (`comoUsuario(db, c.dono, ...)`), que ja enxerga qualquer membro
  // do proprio espaco de qualquer forma -- entao ele NAO prova a vantagem de
  // `security definer` sobre a contagem do CLIENTE filtrada por RLS. Na
  // pratica ele so confirma que a linha de OUTRA pessoa (nao quem esta
  // apagando) conta -- a mesma propriedade que o teste
  // "espaco_membros em uso bloqueia" acima ja cobre, com um autor diferente.
  //
  // A propriedade REAL de "security definer enxerga o que a RLS esconderia
  // do chamador" (o item que o docblock de `impedir_apagar_setor_em_uso`,
  // migration 0049, promete) e HOJE INTESTAVEL: `setores_delete` (0030:
  // 133-136) e dono-so, e o dono esta em `espacos_escopo_tudo()` -- ele ve
  // tudo, entao nao existe cenario em que a contagem do cliente ficaria cega
  // e a do trigger nao. Se `setores_delete` for alargada um dia (um gerente
  // de escopo 'setor', por exemplo), ESTE teste precisa ser reescrito para
  // rodar como esse gerente e provar a diferenca de verdade.
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  const outraPessoa = await criarUsuario(db, { email: 'outra@setor049.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id) values ($1,$2,'membro',$3)`,
    [c.espaco, outraPessoa, c.setor],
  );
  // Confere que a linha de espaco_membros inserida acima -- a de OUTRA
  // pessoa, nao do dono -- de fato usa o setor antes de tentar apagar.
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.espaco_membros where setor_id = $1`,
    [c.setor],
  );
  expect(rows[0].n).toBe(1);
  await comoUsuario(db, c.dono, async () => {
    const erro = await erroDe(() => db.query(`delete from public.setores where id = $1`, [c.setor]));
    expect(erro.code).toBe('55000');
  });
});

test('o rollback da 0049 devolve o buraco -- apagar setor em uso volta a SET NULL em silencio', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await espacoComSetor(db);
  const { rows: trans } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, categoria_id, tipo, valor, descricao, data, setor_id)
     values ($1,$2,$3,'saida',10,'gasto',current_date,$4) returning id`,
    [c.espaco, c.conta, c.categoriaGenerica, c.setor],
  );

  await db.exec(arquivoRollback('0049_down.sql'));

  await comoUsuario(db, c.dono, async () => {
    // Sem o trigger, a FK `on delete set null (setor_id)` (0031) e o UNICO
    // mecanismo -- o delete passa, e a transacao fica com setor_id nulo.
    await db.query(`delete from public.setores where id = $1`, [c.setor]);
  });
  expect(await contagemDeSetores(db, c.setor)).toBe(0);
  const { rows: depois } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where id = $1`,
    [trans[0].id],
  );
  expect(depois[0].setor_id, 'o centro de custo do lancamento historico sumiu em silencio').toBeNull();
});
