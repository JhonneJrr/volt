/**
 * Prende o fechamento do I3 da revisao final da Fase Empresa 5: a 0040 gateou
 * a escrita de `categorias` SO por escopo (`0040:253-303`), sem nenhuma perna
 * de verbo, contra a decisao f do SS7 do spec da Fase 5. Qualquer membro com
 * escopo `setor` ou `tudo` criava e apagava categoria do setor, mesmo sem
 * nenhum verbo administrativo. A 0043 exige `gerir_categorias` JUNTO do
 * escopo.
 *
 * Os testes de `migration-0040.spec.ts` que provam o comportamento antigo
 * continuam corretos e NAO foram alterados: eles chamam
 * `bancoComMigrationsReais(40)`, que fixa a epoca do banco na 40 e nunca
 * enxerga esta migration.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/**
 * Empresa com dono, setor Comercial, e DOIS membros de escopo `setor` no
 * Comercial: um SEM `gerir_categorias` (`semVerbo`) e um COM (`comVerbo`).
 * A diferenca entre os dois e exatamente o que a 0043 introduz.
 */
async function cenarioVerboNaCategoria(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`, [espaco],
  );
  const setor = set[0].id;
  const { rows: cgSem } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','setor','{lancar}') returning id`, [espaco],
  );
  const { rows: cgCom } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Coordenador','setor','{lancar,gerir_categorias}') returning id`, [espaco],
  );
  const semVerbo = await criarUsuario(db, { email: 'sem@acme.local' });
  const comVerbo = await criarUsuario(db, { email: 'com@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4), ($1,$5,'lancador',$6,$4)`,
    [espaco, semVerbo, cgSem[0].id, setor, comVerbo, cgCom[0].id],
  );
  return { dono, espaco, setor, semVerbo, comVerbo };
}

test('escopo SETOR sem gerir_categorias NAO cria categoria do proprio setor (I3 fechado)', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.semVerbo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]));
    expect(erro.code).toBe('42501');
  });
});

test('escopo SETOR COM gerir_categorias cria categoria do proprio setor', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});

test('escopo SETOR sem o verbo NAO apaga categoria do setor -- prova por CONTAGEM', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2) returning id`, [c.espaco, c.setor]);
  await comoUsuario(db, c.semVerbo, async () => {
    // DELETE barrado pelo `using` da policy NAO levanta erro -- volta zero
    // linhas em silencio. Um teste que so esperasse excecao passaria verde
    // contra um buraco aberto.
    await db.query(`delete from public.categorias where id = $1`, [cat[0].id]);
  });
  const { rows } = await db.query(`select id from public.categorias where id = $1`, [cat[0].id]);
  expect(rows.length, 'o delete cego de quem nao tem o verbo nao pode ter pegado a categoria').toBe(1);
});

test('categoria BASICA continua dono-only, mesmo com gerir_categorias -- nao-regressao', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.comVerbo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Nova basica','tag','#6d5efc','despesa')`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('o rollback da 0043 devolve a policy da 0040 -- escopo sozinho volta a bastar', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await db.exec(arquivoRollback('0043_down.sql'));
  await comoUsuario(db, c.semVerbo, async () => {
    // Depois do rollback o I3 volta -- prova que o rollback restaurou a
    // expressao VELHA, nao uma intermediaria.
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});
