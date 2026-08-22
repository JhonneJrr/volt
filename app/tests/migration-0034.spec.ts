/**
 * 0034 -- backfill do primeiro setor (Task 7, secao 1 do brief -- correcao
 * com precedencia sobre a secao do plano).
 *
 * A policy `transacoes_select` (0032) so mostra `setor_id is null` a QUALQUER
 * membro do espaco enquanto `espacos_sem_setor()` devolver aquele espaco --
 * isto e, enquanto ele nao tiver setor nenhum. No instante em que o primeiro
 * setor nasce, essa perna morre, e o banco deixa de distinguir o nulo
 * ESTRUTURAL (empresa sem setor ainda) do nulo de AUTOR SEM SETOR (o dono).
 * O gatilho desta migration carimba as linhas estruturais com o id do
 * PRIMEIRO setor no exato instante em que ele nasce -- o unico momento em
 * que a distincao ainda existe.
 *
 * COBERTURA:
 *  1. Positivo -- 3 transacoes de setor_id nulo, cria o primeiro setor, as 3
 *     ganham o setor_id dele.
 *  2. Negativo que prova o "primeiro" -- cria um SEGUNDO setor depois, nada
 *     e remexido (nem as ja carimbadas, nem uma transacao nova sem setor).
 *  3. Prova por mutacao, uma de cada vez, com veredito: (a) apagar o UPDATE
 *     do corpo da funcao; (b) apagar a checagem do "primeiro" (o `not
 *     exists`). As duas mutacoes ficam registradas no relatorio da Task 7,
 *     nao neste arquivo -- rodadas manualmente via sed, nunca com
 *     `git checkout --`.
 *  4. Espaco pessoal NAO e afetado -- mesmo que um setor seja inserido nele
 *     (o RLS permite: `setores_insert` so exige ser dono, e o dono de um
 *     espaco pessoal e dono dele), a funcao tem uma guarda explicita
 *     (`if coalesce(v_pessoal, true) then return new`) que a impede de
 *     carimbar qualquer transacao.
 */
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';

type Db = PGlite;

/** Um espaco de empresa com um dono, e N transacoes com setor_id nulo. */
async function espacoComTransacoesSemSetor(
  db: Db,
  quantidade: number,
): Promise<{ espaco: string; dono: string; conta: string; transacoes: string[] }> {
  const dono = await criarUsuario(db, { email: `dono-${Math.random().toString(36).slice(2)}@teste.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: contaRows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`,
    [espaco],
  );
  const conta = contaRows[0].id;

  const transacoes: string[] = [];
  for (let i = 0; i < quantidade; i += 1) {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.transacoes (espaco_id, conta_id, criado_por, tipo, valor, descricao, data)
       values ($1,$2,$3,'saida',100,'lancamento','2026-08-22')
       returning id`,
      [espaco, conta, dono],
    );
    transacoes.push(rows[0].id);
  }

  return { espaco, dono, conta, transacoes };
}

async function setoresNulosDoEspaco(db: Db, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: string }>(
    `select count(*)::text as n from public.transacoes where espaco_id = $1 and setor_id is null`,
    [espaco],
  );
  return Number(rows[0].n);
}

test('positivo: 3 transacoes de setor_id nulo ganham o setor_id do PRIMEIRO setor criado', async () => {
  const db = await bancoComMigrationsReais();
  const { espaco, transacoes } = await espacoComTransacoesSemSetor(db, 3);

  expect(await setoresNulosDoEspaco(db, espaco)).toBe(3);

  const { rows: setor } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`,
    [espaco],
  );
  const idPrimeiroSetor = setor[0].id;

  const { rows: transacoesDepois } = await db.query<{ id: string; setor_id: string | null }>(
    `select id, setor_id from public.transacoes where espaco_id = $1 order by id`,
    [espaco],
  );
  expect(transacoesDepois).toHaveLength(3);
  for (const t of transacoesDepois) {
    expect(transacoes).toContain(t.id);
    expect(t.setor_id).toBe(idPrimeiroSetor);
  }
  expect(await setoresNulosDoEspaco(db, espaco)).toBe(0);
});

test('negativo que prova o "primeiro": criar o SEGUNDO setor nao remexe em nada', async () => {
  const db = await bancoComMigrationsReais();
  const { espaco } = await espacoComTransacoesSemSetor(db, 2);

  const { rows: setor1 } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`,
    [espaco],
  );
  const idPrimeiroSetor = setor1[0].id;
  expect(await setoresNulosDoEspaco(db, espaco)).toBe(0); // ja carimbadas pelo primeiro

  // Uma transacao NOVA, deliberadamente sem setor (simula um lancamento cujo
  // autor nao tem setor -- caso 2, o dono).
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, criado_por, tipo, valor, descricao, data, setor_id)
     values ($1,(select id from public.contas where espaco_id=$1 limit 1),
             (select usuario_id from public.espaco_membros where espaco_id=$1 limit 1),
             'saida',50,'pro-labore','2026-08-22',null)`,
    [espaco],
  );
  expect(await setoresNulosDoEspaco(db, espaco)).toBe(1);

  await db.query(`insert into public.setores (espaco_id, nome) values ($1,'Logistica')`, [espaco]);

  // Nada mudou: as 2 antigas continuam com o setor do PRIMEIRO, e a nova
  // (nulo de autor) continua nula -- o segundo setor nao tocou em nada.
  const { rows } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where espaco_id = $1 order by criado_em`,
    [espaco],
  );
  expect(rows[0].setor_id).toBe(idPrimeiroSetor);
  expect(rows[1].setor_id).toBe(idPrimeiroSetor);
  expect(rows[2].setor_id).toBeNull();
  expect(await setoresNulosDoEspaco(db, espaco)).toBe(1);
});

test('espaco pessoal NAO e afetado: o insert em setores nao carimba lancamento nenhum (Importante 1 da revisao)', async () => {
  const db = await bancoComMigrationsReais();
  // `criarUsuario` dispara o gatilho REAL de signup (`handle_new_user`), que
  // ja cria o espaco PESSOAL (id = uid), o vinculo de dono, 12 categorias e a
  // conta "Carteira" sozinho -- nao precisa (nem pode: duplicaria a PK de
  // `espacos`) montar nada disso a mao aqui.
  const dono = await criarUsuario(db, { email: 'pessoa@teste.local' });
  const espaco = dono; // pessoal = true, id = uid (0022, backfill).
  const { rows: contaRows } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`,
    [espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, criado_por, tipo, valor, descricao, data)
     values ($1,$2,$3,'saida',30,'cafe','2026-08-22')`,
    [espaco, contaRows[0].id, dono],
  );

  expect(await setoresNulosDoEspaco(db, espaco)).toBe(1);

  // Espaco pessoal nunca recebe setor pela UI, mas nada no RLS IMPEDE o
  // insert (`setores_insert`, 0030, so exige `espacos_meus_como_dono()`, que
  // o dono do proprio espaco pessoal satisfaz). SE o gatilho carimbasse aqui,
  // um segundo membro de um espaco pessoal COMPARTILHADO (feature
  // `compartilhar`) -- que enxerga o lancamento do dono pela perna
  // `setor_id is null and espaco_id in espacos_sem_setor()` de
  // `transacoes_select`, 0032 -- perderia essa visibilidade. Por isso a
  // funcao tem a guarda `if coalesce(v_pessoal, true) then return new`, e o
  // `setor_id` da transacao PERMANECE nulo depois do insert.
  await db.query(
    `insert into public.setores (espaco_id, nome) values ($1,'Unico') returning id`,
    [espaco],
  );
  const { rows: depois } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where espaco_id = $1`,
    [espaco],
  );
  expect(depois[0].setor_id).toBeNull();
  expect(await setoresNulosDoEspaco(db, espaco)).toBe(1);
});
