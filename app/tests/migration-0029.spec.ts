/**
 * 0029 — CNPJ obrigatório na criação de empresa, mais o teto de contas (task
 * 6b, acrescentada durante a execução a partir de um achado de desenho da
 * re-revisão da T6 e de uma decisão do dono em 2026-08-16) — e a rodada de
 * correção 1 sobre a própria 0029 (fecho de segurança, ordem dos blocos,
 * mensagens exatas, quarentena informativa).
 *
 * O que esta suíte precisa provar, e por que cada prova existe:
 *
 *  1. **CNPJ ausente é bloqueio absoluto**, com mensagem exata e distinta da
 *     de DV errado.
 *  2. **CNPJ com DV errado continua recusando** — herdado da v3 (0028).
 *  3. **CNPJ válido é aceito** — e é, ao mesmo tempo, a prova de que o
 *     FECHO DE SEGURANÇA não bloqueia quem só tem espaço PESSOAL.
 *  4. **FECHO DE SEGURANÇA (rodada de correção 1):** quem já é membro de um
 *     espaço não-pessoal — dono OU funcionário — é recusado antes de
 *     qualquer outra checagem, com mensagem própria, sem incrementar o
 *     contador do teto.
 *  5. **Teto de 3 espaços por usuário/dia** provado ISOLADO do fecho — o
 *     contador é semeado diretamente (o chamador nunca chega a ser membro de
 *     espaço nenhum), porque depois do fecho a 2ª tentativa REAL nunca chega
 *     à 3ª ou 4ª (ver o cabeçalho da migration).
 *  6. **Teto de 20 contas por espaço/hora**, com mensagem exata.
 *  7. **Mensagens EXATAS** (`toBe` na string inteira, não `toContain`) —
 *     achado da rodada de correção 1 (Importante 3): um escape Unicode
 *     errado (`\00E9` no lugar de `\00EA`) tem que derrubar o teste, mesmo
 *     padrão já em vigor desde a rodada de correção 1 da 0028.
 *  8. **Ordem dos blocos** — tabela antes da função que a usa (Importante 2):
 *     tripwire de texto, porque migrations aplicadas produção adentro,
 *     instrução por instrução, não têm rede de segurança se abortarem no
 *     meio.
 *  9. **Quarentena informativa** (Importante 4) — o `raise notice` do bloco F
 *     conta de verdade os espaços de empresa antigos sem CNPJ, aplicando a
 *     0029 sobre um banco fixado na época 28 com duas empresas sem CNPJ
 *     semeadas à mão.
 * 10. **O rollback (0029_down.sql)** devolve o comportamento da v3 (0028) —
 *     CNPJ opcional, sem teto, sem fecho — aplicado de verdade.
 *
 * Modo serial: várias suítes deste arquivo dependem de estado acumulado.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  migrationsReais,
  pastaDasMigrations,
} from './helpers/pglite-rls';

const CNPJ_VALIDO = '33000167000101'; // Petrobras — mesmo fixture da 0022/0024/0028.
const CNPJ_DV_ERRADO = '33000167000102';

const MSG_CNPJ_OBRIGATORIO = 'Informe o CNPJ da empresa.';
const MSG_CNPJ_INVALIDO = 'CNPJ inválido.';
const MSG_TETO_ESPACOS = 'Muitos espaços de empresa criados hoje. Tente novamente amanhã.';
const MSG_TETO_CONTAS =
  'Muitas contas criadas para este espaço nesta hora. Tente novamente em uma hora.';
const MSG_JA_MEMBRO =
  'Você já administra ou participa de uma empresa no Volt. Não é possível criar outro espaço de empresa pela mesma conta.';

/**
 * Gera CNPJs numéricos válidos a partir de um seed — cálculo do DV
 * INDEPENDENTE do `cnpj_dv_valido` da migration (mesmo motivo do gerador de
 * `documento.spec.ts`: um bug espelhado nos dois lados não apareceria).
 */
function criarGerador(seedInicial: number) {
  let estado = seedInicial >>> 0;
  return () => {
    estado = (Math.imul(estado, 1103515245) + 12345) >>> 0;
    return estado;
  };
}
function dvIndependente(valores: number[], pesos: number[]): number {
  let soma = 0;
  for (let i = 0; i < valores.length; i++) soma += valores[i] * pesos[i];
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}
function gerarCnpjValido(seed: number): string {
  const prox = criarGerador(seed);
  const base = Array.from({ length: 12 }, () => prox() % 10);
  const dv1 = dvIndependente(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const dv2 = dvIndependente([...base, dv1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...base, dv1, dv2].join('');
}

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

async function criarEspaco(
  db: PGlite,
  uid: string,
  nome: string,
  cnpj: string | null,
): Promise<string> {
  const r = await comoUsuario(db, uid, () =>
    db.query<{ id: string }>(`select public.criar_espaco_empresa($1, $2) as id`, [nome, cnpj]),
  );
  return r.rows[0]!.id;
}

// ── Parte 1: CNPJ obrigatório ────────────────────────────────────────────────

test.describe('CNPJ obrigatório em criar_espaco_empresa', () => {
  test('CNPJ nulo é recusado com mensagem clara e distinta de DV errado', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono Sem CNPJ' });

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() => db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa X', null])),
    );
    expect(erro.message).toBe(MSG_CNPJ_OBRIGATORIO);
  });

  test('CNPJ em branco (só espaços) é recusado com a mesma mensagem', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono CNPJ Branco' });

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Y', '   ']),
      ),
    );
    expect(erro.message).toBe(MSG_CNPJ_OBRIGATORIO);
  });

  test('CNPJ com dígito verificador errado é recusado (mensagem diferente de "ausente")', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono CNPJ Errado' });

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Z', CNPJ_DV_ERRADO]),
      ),
    );
    expect(erro.message).toBe(MSG_CNPJ_INVALIDO);
    expect(erro.message).not.toBe(MSG_CNPJ_OBRIGATORIO);
  });

  test('CNPJ válido é aceito, o espaço nasce com ele gravado, e o contador de espaços vai a 1', async () => {
    // Prova, de quebra, que o FECHO DE SEGURANÇA (abaixo) não bloqueia quem
    // só é membro do próprio espaço PESSOAL: `dono` acabou de nascer, sua
    // ÚNICA linha em `espaco_membros` é a do espaço pessoal
    // (`handle_new_user`), e mesmo assim a chamada passa.
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono CNPJ Valido' });

    const espacoId = await criarEspaco(db, dono, 'Empresa Valida', CNPJ_VALIDO);

    const { rows } = await db.query<{ cnpj: string; pessoal: boolean }>(
      `select cnpj, pessoal from public.espacos where id = $1`,
      [espacoId],
    );
    expect(rows[0]?.cnpj).toBe(CNPJ_VALIDO);
    expect(rows[0]?.pessoal).toBe(false);

    const contador = await db.query<{ contagem: number }>(
      `select contagem from public.espacos_empresa_criados where usuario_id = $1`,
      [dono],
    );
    expect(contador.rows[0]?.contagem).toBe(1);
  });
});

// ── Parte 2 (rodada de correção 1): o FECHO DE SEGURANÇA ────────────────────

test.describe('fecho de segurança: recusa quem já é membro de espaço não-pessoal', () => {
  test('dono de uma empresa não consegue criar uma segunda pela mesma conta', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono Unico' });

    await criarEspaco(db, dono, 'Primeira Empresa', gerarCnpjValido(9000));

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Segunda Empresa', gerarCnpjValido(9001)]),
      ),
    );
    expect(erro.message).toBe(MSG_JA_MEMBRO);
    expect(erro.code).toBe('55000');

    // O fecho vem ANTES do teto: a tentativa recusada não incrementou o
    // contador de espaços (continua em 1, da primeira criação bem-sucedida).
    const contador = await db.query<{ contagem: number }>(
      `select contagem from public.espacos_empresa_criados where usuario_id = $1`,
      [dono],
    );
    expect(contador.rows[0]?.contagem).toBe(1);

    // E a segunda empresa de fato não existe.
    const espacos = await db.query<{ n: number }>(
      `select count(*)::int as n from public.espacos e
         join public.espaco_membros m on m.espaco_id = e.id
        where m.usuario_id = $1 and e.pessoal = false`,
      [dono],
    );
    expect(espacos.rows[0]?.n).toBe(1);
  });

  test('um FUNCIONÁRIO (papel "membro", não "dono") também é recusado', async () => {
    // Simula o vínculo que a Edge Function `criar-funcionario` cria (papel
    // 'membro' num espaço não-pessoal alheio) — sem depender do runtime Deno,
    // inserindo direto como superusuário, como o resto da suíte faz para
    // preparar estado.
    const db = await bancoComMigrationsReais();
    const funcionario = await criarUsuario(db, { nome: 'Funcionario' });

    const { rows } = await db.query<{ id: string }>(
      `insert into public.espacos (nome, pessoal, cnpj, razao_social)
       values ('Empresa Empregadora', false, $1, null)
       returning id`,
      [gerarCnpjValido(9100)],
    );
    const espacoEmpregador = rows[0]!.id;
    await db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'membro')`,
      [espacoEmpregador, funcionario],
    );

    const erro = await comoUsuario(db, funcionario, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Propria', gerarCnpjValido(9101)]),
      ),
    );
    expect(erro.message).toBe(MSG_JA_MEMBRO);
    expect(erro.code).toBe('55000');
  });
});

// ── Parte 3a (rodada de correção 1): teto de espaços, isolado do fecho ─────

test.describe('teto de 3 espaços de empresa por usuário, por dia (isolado do fecho)', () => {
  // Depois do fecho de segurança, uma conta só chega a criar UM espaço de
  // empresa por vez — a 2ª tentativa já esbarra no fecho, nunca chega à 3ª ou
  // 4ª. Para provar o MECANISMO do teto (não só o fecho), semeamos o contador
  // diretamente: o usuário nunca chega a ser membro de espaço nenhum, então o
  // teste isola exatamente o que o cabeçalho da migration documenta.

  test('a 4ª tentativa falha quando o contador já está em 3 (mensagem exata, sem expor a contagem)', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono Contador Semeado' });

    await db.query(
      `insert into public.espacos_empresa_criados (usuario_id, janela, contagem) values ($1, current_date, 3)`,
      [dono],
    );

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa 4', gerarCnpjValido(9200)]),
      ),
    );
    expect(erro.message).toBe(MSG_TETO_ESPACOS);
    expect(erro.code).toBe('54000');

    // Reverteu junto com o raise — o contador continua em 3 (mesmo limite
    // documentado no bloco J da 0021 para tentativas_cpf).
    const { rows } = await db.query<{ contagem: number }>(
      `select contagem from public.espacos_empresa_criados where usuario_id = $1`,
      [dono],
    );
    expect(rows[0]?.contagem).toBe(3);
  });

  test('o teto é por usuário: o contador semeado de um não afeta o outro', async () => {
    const db = await bancoComMigrationsReais();
    const dono1 = await criarUsuario(db, { nome: 'Dono Um' });
    const dono2 = await criarUsuario(db, { nome: 'Dono Dois' });

    await db.query(
      `insert into public.espacos_empresa_criados (usuario_id, janela, contagem) values ($1, current_date, 3)`,
      [dono1],
    );

    await expect(
      comoUsuario(db, dono1, () =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['D1 Empresa', gerarCnpjValido(9300)]),
      ),
    ).rejects.toBeTruthy();

    // dono2 não tem contador semeado — começa do zero.
    const espacoDono2 = await criarEspaco(db, dono2, 'D2 Empresa', gerarCnpjValido(9301));
    const { rows } = await db.query(`select 1 from public.espacos where id = $1`, [espacoDono2]);
    expect(rows).toHaveLength(1);
  });
});

// ── Parte 3b: teto de 20 contas de funcionário por espaço, por hora ────────

test.describe('teto de contas de funcionário por espaço, por hora (registrar_provisionamento_funcionario)', () => {
  test('a 21ª chamada no mesmo espaço/hora falha com mensagem exata, sem expor a contagem', async () => {
    const db = await bancoComMigrationsReais();
    const espacoId = '11111111-1111-1111-1111-111111111111';

    for (let i = 0; i < 20; i += 1) {
      await db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoId]);
    }

    const erro = await erroDe(() =>
      db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoId]),
    );
    expect(erro.message).toBe(MSG_TETO_CONTAS);
    expect(erro.code).toBe('54000');

    const { rows } = await db.query<{ contagem: number }>(
      `select contagem from public.funcionarios_provisionados where espaco_id = $1`,
      [espacoId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.contagem).toBe(20);
  });

  test('o teto é por espaço: um segundo espaço na mesma hora não é afetado', async () => {
    const db = await bancoComMigrationsReais();
    const espacoA = '22222222-2222-2222-2222-222222222222';
    const espacoB = '33333333-3333-3333-3333-333333333333';

    for (let i = 0; i < 20; i += 1) {
      await db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoA]);
    }
    await expect(
      db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoA]),
    ).rejects.toBeTruthy();

    // espacoB começa do zero.
    await expect(
      db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoB]),
    ).resolves.toBeTruthy();
  });

  test('as duas tabelas seladas: RLS ligado, zero policies, nada para anon/authenticated', async () => {
    const db = await bancoComMigrationsReais();
    for (const tabela of ['espacos_empresa_criados', 'funcionarios_provisionados']) {
      const rls = await db.query<{ on: boolean }>(
        `select relrowsecurity as on from pg_class where oid = $1::regclass`,
        [`public.${tabela}`],
      );
      expect(rls.rows[0]?.on, `${tabela} deveria ter RLS ligado`).toBe(true);

      const pol = await db.query<{ n: number }>(
        `select count(*)::int as n from pg_policies where schemaname='public' and tablename=$1`,
        [tabela],
      );
      expect(pol.rows[0]?.n, `${tabela} deveria ter zero policies`).toBe(0);

      for (const papel of ['anon', 'authenticated']) {
        for (const priv of ['select', 'insert', 'update', 'delete']) {
          const r = await db.query<{ tem: boolean }>(
            `select has_table_privilege($1, $2, $3) as tem`,
            [papel, `public.${tabela}`, priv],
          );
          expect(r.rows[0]?.tem, `${papel} não pode ter ${priv} em ${tabela}`).toBe(false);
        }
      }
    }
  });

  test('limpeza das linhas velhas: uma janela fora do alcance some na próxima chamada', async () => {
    const db = await bancoComMigrationsReais();
    const espacoId = '44444444-4444-4444-4444-444444444444';

    // Semeia uma linha "velha" diretamente (mais de 1h no passado) — como
    // superusuário, contornando o seal (o mesmo papel que os outros testes
    // deste arquivo usam para inspecionar o catálogo).
    await db.query(
      `insert into public.funcionarios_provisionados (espaco_id, janela, contagem)
       values ($1, now() - interval '3 hours', 5)`,
      [espacoId],
    );

    await db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoId]);

    const { rows } = await db.query<{ contagem: number }>(
      `select contagem from public.funcionarios_provisionados where espaco_id = $1 order by janela`,
      [espacoId],
    );
    // Só a janela atual sobra — a de 3h atrás foi apagada pela limpeza.
    expect(rows).toHaveLength(1);
    expect(rows[0]?.contagem).toBe(1);
  });
});

// ── Ordem dos blocos (rodada de correção 1, Importante 2) ──────────────────

test('tripwire: as duas tabelas do teto são criadas ANTES das funções que as usam', () => {
  // A primeira versão publicava `criar_espaco_empresa` (que lê
  // `espacos_empresa_criados`) ANTES de criar essa tabela. Migrations em
  // produção aplicam instrução por instrução — sem essa ordem, um apply que
  // abortasse no meio deixaria a função referenciando relação inexistente.
  const sqlTexto = readFileSync(
    join(pastaDasMigrations(), '0029_cnpj_obrigatorio_e_teto.sql'),
    'utf8',
  );
  const ondeTabelaEspacos = sqlTexto.indexOf(
    'create table if not exists public.espacos_empresa_criados',
  );
  const ondeTabelaFuncionarios = sqlTexto.indexOf(
    'create table if not exists public.funcionarios_provisionados',
  );
  const ondeFuncaoCriarEspaco = sqlTexto.indexOf(
    'create or replace function public.criar_espaco_empresa',
  );
  const ondeFuncaoRegistrar = sqlTexto.indexOf(
    'create or replace function public.registrar_provisionamento_funcionario',
  );

  for (const [nome, pos] of [
    ['tabela espacos_empresa_criados', ondeTabelaEspacos],
    ['tabela funcionarios_provisionados', ondeTabelaFuncionarios],
    ['funcao criar_espaco_empresa', ondeFuncaoCriarEspaco],
    ['funcao registrar_provisionamento_funcionario', ondeFuncaoRegistrar],
  ] as const) {
    expect(pos, `${nome} sumiu do arquivo`).toBeGreaterThan(-1);
  }

  expect(
    ondeTabelaEspacos,
    'espacos_empresa_criados deve ser criada ANTES de criar_espaco_empresa (que a usa)',
  ).toBeLessThan(ondeFuncaoCriarEspaco);
  expect(
    ondeTabelaFuncionarios,
    'funcionarios_provisionados deve ser criada ANTES de registrar_provisionamento_funcionario (que a usa)',
  ).toBeLessThan(ondeFuncaoRegistrar);
});

// ── Quarentena informativa (rodada de correção 1, Importante 4) ────────────

test('quarentena: o bloco informativo conta de verdade os espaços de empresa antigos sem CNPJ', async () => {
  // Constrói um banco fixado na ÉPOCA 28 (CNPJ ainda opcional — o estado REAL
  // de produção antes desta migration), semeia DOIS espaços de empresa SEM
  // CNPJ, e só ENTÃO aplica o arquivo da 0029 — a mesma ordem de um apply de
  // verdade. O `raise notice` do bloco F é capturado via `onNotice` do PGlite.
  const db = await bancoComMigrationsReais(28);
  const antigo1 = await criarUsuario(db, { nome: 'Antigo Um' });
  const antigo2 = await criarUsuario(db, { nome: 'Antigo Dois' });
  await comoUsuario(db, antigo1, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Antiga 1', null]),
  );
  await comoUsuario(db, antigo2, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Antiga 2', null]),
  );

  const arquivo0029 = migrationsReais().find((m) => m.arquivo.startsWith('0029'));
  if (!arquivo0029) throw new Error('migration 0029 não encontrada no disco');

  const notices: string[] = [];
  await db.exec(arquivo0029.sql, { onNotice: (n) => notices.push(n.message ?? '') });

  const linhaQuarentena = notices.find((m) => m.startsWith('0029:'));
  expect(linhaQuarentena, `nenhuma NOTICE de quarentena entre: ${JSON.stringify(notices)}`).toBeTruthy();

  const numero = Number(linhaQuarentena?.match(/0029: (\d+) espaco/)?.[1]);
  expect(numero, linhaQuarentena).toBe(2);
});

// ── Rollback devolve o comportamento da v3 (0028) ──────────────────────────

test('o rollback (0029_down.sql) devolve CNPJ opcional, remove o fecho, e apaga as tabelas/RPC novas', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { nome: 'Dono Rollback' });

  // ANTES do rollback: cria uma empresa (consome o "slot único" do fecho).
  await criarEspaco(db, dono, 'Empresa Antes do Rollback', gerarCnpjValido(9400));

  await db.exec(arquivoRollback('0029_down.sql'));

  // v3: CNPJ volta a ser opcional.
  const espacoId = await criarEspaco(db, dono, 'Empresa Sem CNPJ Pos Rollback', null);
  const { rows } = await db.query<{ cnpj: string | null }>(
    `select cnpj from public.espacos where id = $1`,
    [espacoId],
  );
  expect(rows[0]?.cnpj).toBeNull();

  // v3: o FECHO some — o mesmo `dono`, que já era dono de uma empresa (e
  // seria recusado pela v4), consegue criar esta SEGUNDA sem erro nenhum.
  // Isso prova que o rollback desfez o fecho de verdade, não só o CNPJ.
  const contagemEspacos = await db.query<{ n: number }>(
    `select count(*)::int as n from public.espaco_membros m
       join public.espacos e on e.id = m.espaco_id
      where m.usuario_id = $1 and e.pessoal = false`,
    [dono],
  );
  expect(contagemEspacos.rows[0]?.n).toBe(2);

  // A RPC e as duas tabelas do teto somem do catálogo.
  const fn = await db.query(
    `select to_regprocedure('public.registrar_provisionamento_funcionario(uuid)') as r`,
  );
  expect(fn.rows[0]).toEqual({ r: null });

  for (const tabela of ['espacos_empresa_criados', 'funcionarios_provisionados']) {
    const t = await db.query(`select to_regclass($1) as r`, [`public.${tabela}`]);
    expect(t.rows[0]).toEqual({ r: null });
  }
});
