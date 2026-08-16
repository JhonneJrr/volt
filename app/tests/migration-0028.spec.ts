/**
 * 0028 — mensagens do banco param de citar o convite (dívida da T4b).
 *
 * A assinatura de `criar_espaco_empresa` é `(p_nome text, p_cnpj text default
 * null)` — SEM `razao_social` (conferida em `0024_rechave_espacos.sql`, bloco
 * F; `razao_social` só chega pela Edge Function da T9 e a função sempre grava
 * `null` nessa coluna). A função não exige CPF definido antes: o único check
 * de autenticação é `auth.uid() is not null`, então `definir_cpf` não entra
 * aqui.
 *
 * O CNPJ usado (`33000167000101`) é o mesmo da bateria de `migration-0022.spec.ts`
 * (`CNPJ_PETROBRAS`) — dígito verificador módulo 11 válido. Um CNPJ "de
 * exemplo" como `12345678000190` NÃO passa em `cnpj_dv_valido` (o segundo DV
 * bate errado), e o teste erraria de motivo: falharia em "CNPJ inválido."
 * antes de chegar na colisão que este arquivo quer provar.
 *
 * Rodada de correção 1 (revisão da task 4b):
 *  · o teste 1 casa a string INTEIRA com `toBe`, não mais dois `toContain` —
 *    um escape Unicode errado (ex.: `\00E9` no lugar de `\00EA`) também fica
 *    vermelho agora;
 *  · a mensagem mudou de novo (M4): "para criar um acesso para você" prometia
 *    uma tela do admin master que ainda não existe (chega numa tarefa
 *    posterior). "Fale com... para receber acesso" descreve o RESULTADO, não
 *    o mecanismo — verdadeiro hoje e continua verdadeiro depois;
 *  · teste novo prova o ROLLBACK de verdade (I1: o cabeçalho do
 *    `0028_down.sql` dizia "provado" sem nenhum teste aplicar o arquivo);
 *  · o teste do corpo foi reescrito (I2): agora casa com o INSERT inteiro
 *    (`insert into public.contas`), não com a palavra solta `'contas'` —
 *    que também aparece dentro da categoria `'Aluguel e contas'` e deixaria
 *    o teste verde mesmo com o seed da conta Caixa apagado;
 *  · o teste dos comentários (I3) agora varre comentário de COLUNA, de
 *    TABELA e de FUNÇÃO — a versão antiga só pegava coluna, e o próprio
 *    `comment on function` da 0028 citava "convite" e passava despercebido;
 *  · teste novo de cobertura: chama `criar_espaco_empresa` com TODAS as
 *    migrations aplicadas (nenhum outro spec faz isso — `migration-0024.spec.ts`
 *    fixa a época em 24) e confere que o espaço nasce com as 7 categorias e a
 *    conta Caixa.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

const CNPJ_VALIDO = '33000167000101';

const MENSAGEM_COLISAO_NOVA =
  'Essa empresa já está cadastrada no Volt. Fale com quem administra a conta para receber acesso.';
const MENSAGEM_COLISAO_ANTIGA =
  'Essa empresa já está no Volt — peça o código de convite a quem a cadastrou.';

/** Mesmo padrão de `migration-0026.spec.ts:10` e `migration-0024.spec.ts:71`. */
function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

test('a colisão de CNPJ não manda mais pedir código de convite', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { nome: 'Dona' });
  const outro = await criarUsuario(db, { nome: 'Outro' });

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme', CNPJ_VALIDO]);
  });

  const erro = await comoUsuario(db, outro, () =>
    erroDe(() => db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme 2', CNPJ_VALIDO])),
  );

  // `toBe` na string INTEIRA, não dois `toContain`: um escape Unicode errado
  // (ex.: `\00E9` em vez de `\00EA`) também derruba este teste.
  expect(erro.message).toBe(MENSAGEM_COLISAO_NOVA);
});

test('o rollback (0028_down.sql) devolve a mensagem antiga de colisão', async () => {
  // I1: o cabeçalho do rollback afirmava "provado no PGlite" sem nenhum teste
  // jamais ter aplicado o arquivo. Este teste torna a frase verdadeira.
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { nome: 'Dona Rollback' });
  const outro = await criarUsuario(db, { nome: 'Outro Rollback' });

  await db.exec(arquivoRollback('0028_down.sql'));

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme RB', CNPJ_VALIDO]);
  });

  const erro = await comoUsuario(db, outro, () =>
    erroDe(() =>
      db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme RB 2', CNPJ_VALIDO]),
    ),
  );

  expect(erro.message).toBe(MENSAGEM_COLISAO_ANTIGA);
});

test('nenhum comentário de coluna, tabela ou função cita convite', async () => {
  // I3: a consulta original só cobria comentário de COLUNA (join com
  // pg_attribute). Comentário de TABELA e de FUNÇÃO escapavam — e o
  // `comment on function` da própria 0028 citava "convite" e passava verde.
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ obj: string; texto: string }>(
    `with comentarios as (
       -- comentarios de COLUNA (comment on column ...)
       select c.relname || '.' || a.attname as obj, d.description as texto
         from pg_description d
         join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass
         join pg_namespace n on n.oid = c.relnamespace
         join pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid
        where n.nspname = 'public' and d.objsubid <> 0
       union all
       -- comentarios de TABELA/VIEW (comment on table ...)
       select c.relname as obj, d.description as texto
         from pg_description d
         join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and d.objsubid = 0
       union all
       -- comentarios de FUNCAO (comment on function ...) -- o furo do I3
       select p.proname as obj, d.description as texto
         from pg_description d
         join pg_proc p on p.oid = d.objoid and d.classoid = 'pg_proc'::regclass
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
     )
     select obj, texto from comentarios where texto ilike '%convite%'`,
  );
  expect(rows, `comentários citando convite: ${JSON.stringify(rows)}`).toHaveLength(0);
});

test('a criar_espaco_empresa preserva assinatura única, segurança, grants e o seed completo', async () => {
  // I2: o teste antigo (`toContain('contas')`) era satisfeito pela categoria
  // 'Aluguel e contas' — apagar o insert da conta Caixa deixava esse teste
  // verde. Este aqui casa com o INSERT inteiro e conta as 7 linhas de
  // verdade, além de conferir forma (security definer, search_path) e
  // privilégio (grants) — tudo que o `create or replace` poderia ter perdido.
  const db = await bancoComMigrationsReais();

  const { rows } = await db.query<{
    corpo: string;
    prosecdef: boolean;
    proconfig: string[] | null;
  }>(
    `select prosrc as corpo, prosecdef, proconfig
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'criar_espaco_empresa'`,
  );

  // Assinatura duplicada (uma segunda função convivendo com a antiga) não é
  // pega por nenhum outro teste, porque `rows[0]` ignoraria o resto.
  expect(rows, 'só pode haver UMA criar_espaco_empresa no catálogo').toHaveLength(1);
  const fn = rows[0]!;
  const corpo = fn.corpo;

  expect(fn.prosecdef, 'security definer sobreviveu ao create or replace').toBe(true);
  expect(
    (fn.proconfig ?? []).join('|'),
    'set search_path sobreviveu ao create or replace',
  ).toContain('search_path');

  const priv = await db.query<{ p_authenticated: boolean; p_anon: boolean }>(
    `select has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') as p_authenticated,
            has_function_privilege('anon', 'public.criar_espaco_empresa(text,text)', 'execute') as p_anon`,
  );
  expect(priv.rows[0]?.p_authenticated, 'grant execute to authenticated sobreviveu').toBe(true);
  expect(priv.rows[0]?.p_anon, 'revoke from anon sobreviveu').toBe(false);

  // Casa com o INSERT inteiro, não com a palavra solta: 'Aluguel e contas'
  // (uma CATEGORIA) contém a substring "contas" e passaria mesmo que o
  // insert em public.contas (a conta Caixa) tivesse sumido do corpo.
  expect(corpo, 'insert em espaco_membros (o criador vira dono)').toContain(
    'insert into public.espaco_membros',
  );
  expect(corpo, 'insert na conta Caixa').toContain('insert into public.contas');
  expect(corpo, 'a conta Caixa em si').toContain("'Caixa'");

  // Conta as linhas de verdade DENTRO do bloco de categorias, não só a
  // palavra "categorias" aparecendo em algum lugar do corpo.
  const blocoCategorias = corpo.split('insert into public.categorias')[1]?.split(';')[0] ?? '';
  const linhas = blocoCategorias.match(/\(v_id,/g) ?? [];
  expect(linhas, 'as 7 categorias do seed PJ (2 receitas + 5 despesas)').toHaveLength(7);
});

test('criar_espaco_empresa semeia as 7 categorias PJ e a conta Caixa (cobertura que faltava desde a 0024)', async () => {
  // Nenhum outro spec chama criar_espaco_empresa com TODAS as migrations
  // aplicadas: migration-0022.spec.ts fixa a época em 22 (sem seed — a v1
  // nasceu sem seed) e migration-0024.spec.ts fixa em 24. Hoje, apagar o seed
  // inteiro da função em produção não deixaria nenhum teste vermelho.
  const db = await bancoComMigrationsReais();
  const fundadora = await criarUsuario(db, { nome: 'Fundadora' });

  const espacoId = await comoUsuario(db, fundadora, async () => {
    const r = await db.query<{ id: string }>(
      `select public.criar_espaco_empresa($1, $2) as id`,
      ['Padaria Nova', CNPJ_VALIDO],
    );
    return r.rows[0]!.id;
  });

  const cats = await db.query<{ nome: string; tipo: string }>(
    `select nome, tipo from public.categorias where espaco_id = $1 order by nome`,
    [espacoId],
  );
  expect(cats.rows, 'as 7 categorias do seed PJ').toHaveLength(7);
  expect(cats.rows.filter((c) => c.tipo === 'receita'), '2 receitas').toHaveLength(2);
  expect(cats.rows.filter((c) => c.tipo === 'despesa'), '5 despesas').toHaveLength(5);

  const contas = await db.query<{ nome: string; tipo: string }>(
    `select nome, tipo from public.contas where espaco_id = $1`,
    [espacoId],
  );
  expect(contas.rows, 'só a conta Caixa nasce com a empresa').toHaveLength(1);
  expect(contas.rows[0]?.nome).toBe('Caixa');
  expect(contas.rows[0]?.tipo).toBe('carteira');
});
