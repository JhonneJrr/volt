/**
 * 0029 — CNPJ obrigatório na criação de empresa, mais o teto de contas (task
 * 6b, acrescentada durante a execução a partir de um achado de desenho da
 * re-revisão da T6 e de uma decisão do dono em 2026-08-16).
 *
 * O que esta suíte precisa provar, e por que cada prova existe:
 *
 *  1. **CNPJ ausente é bloqueio absoluto.** `null` e string em branco (só
 *     espaços) recusam com uma mensagem CLARA e DISTINTA da de DV errado —
 *     dois testes, porque a T6b pediu explicitamente as duas formas de
 *     "ausente".
 *  2. **CNPJ com DV errado continua recusando** — comportamento herdado da
 *     v3 (0028)/v2 (0024), que esta migration não pode ter quebrado.
 *  3. **CNPJ válido continua sendo aceito** — a porta positiva, para a prova
 *     de mutação (Step 6 do brief) ter algo que vira vermelho ao remover a
 *     exigência.
 *  4. **Teto de 3 espaços de empresa por usuário, por dia** — a 4ª chamada no
 *     mesmo dia falha, com mensagem que diz "amanhã" (quando tentar de novo)
 *     e SEM expor a contagem. Um segundo usuário no mesmo dia não é afetado
 *     (o balde é por usuário, não global).
 *  5. **Teto de 20 contas por espaço, por hora** — a 21ª chamada de
 *     `registrar_provisionamento_funcionario` falha, mesma forma de mensagem.
 *     Um segundo espaço na mesma hora não é afetado.
 *  6. **Limpeza das linhas velhas** — chamar a função de novo numa janela
 *     "futura" (simulada por manipular a linha diretamente, já que os testes
 *     não esperam uma hora de verdade) apaga a linha da janela anterior.
 *  7. **O rollback (0029_down.sql) devolve o comportamento da v3 (0028)** —
 *     CNPJ volta a ser opcional, e as duas tabelas + a RPC nova somem do
 *     catálogo. Aplicado de verdade, não só lido (I1 da 0028 valia para lá,
 *     vale igual aqui).
 *
 * Modo serial: várias suítes deste arquivo dependem de estado acumulado
 * (contagem de tentativas) — mesmo padrão de `migration-0021.spec.ts`.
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

const CNPJ_VALIDO = '33000167000101'; // Petrobras — mesmo fixture da 0022/0024/0028.
const CNPJ_DV_ERRADO = '33000167000102';

const MSG_CNPJ_OBRIGATORIO = 'Informe o CNPJ da empresa.';
const MSG_CNPJ_INVALIDO = 'CNPJ inválido.';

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
  db: Awaited<ReturnType<typeof bancoComMigrationsReais>>,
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

  test('CNPJ válido é aceito e o espaço nasce com ele gravado', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono CNPJ Valido' });

    const espacoId = await criarEspaco(db, dono, 'Empresa Valida', CNPJ_VALIDO);

    const { rows } = await db.query<{ cnpj: string; pessoal: boolean }>(
      `select cnpj, pessoal from public.espacos where id = $1`,
      [espacoId],
    );
    expect(rows[0]?.cnpj).toBe(CNPJ_VALIDO);
    expect(rows[0]?.pessoal).toBe(false);
  });
});

// ── Parte 2a: teto de 3 espaços de empresa por usuário, por dia ─────────────

test.describe('teto de espaços de empresa por usuário, por dia', () => {
  test('a 4ª empresa no mesmo dia falha; a mensagem diz "amanhã" e não expõe contagem', async () => {
    const db = await bancoComMigrationsReais();
    const dono = await criarUsuario(db, { nome: 'Dono Serial' });

    for (let i = 0; i < 3; i += 1) {
      await criarEspaco(db, dono, `Empresa ${i}`, gerarCnpjValido(1000 + i));
    }

    const erro = await comoUsuario(db, dono, () =>
      erroDe(() =>
        db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa 4', gerarCnpjValido(1003)]),
      ),
    );
    expect(erro.message).toContain('amanh');
    expect(erro.message).not.toMatch(/\d/); // não expõe "você já criou 3" nem número nenhum.

    const { rows } = await db.query<{ contagem: number }>(
      `select contagem from public.espacos_empresa_criados where usuario_id = $1`,
      [dono],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.contagem).toBe(3); // a 4ª tentativa reverteu junto com o raise.
  });

  test('o teto é por usuário: um segundo usuário no mesmo dia não é afetado', async () => {
    const db = await bancoComMigrationsReais();
    const dono1 = await criarUsuario(db, { nome: 'Dono Um' });
    const dono2 = await criarUsuario(db, { nome: 'Dono Dois' });

    for (let i = 0; i < 3; i += 1) {
      await criarEspaco(db, dono1, `D1 Empresa ${i}`, gerarCnpjValido(2000 + i));
    }
    await expect(
      criarEspaco(db, dono1, 'D1 Empresa 4', gerarCnpjValido(2010)),
    ).rejects.toBeTruthy();

    // dono2 começa do zero — não herda o teto de dono1.
    const espacoDono2 = await criarEspaco(db, dono2, 'D2 Empresa', gerarCnpjValido(2100));
    const { rows } = await db.query(`select 1 from public.espacos where id = $1`, [espacoDono2]);
    expect(rows).toHaveLength(1);
  });
});

// ── Parte 2b: teto de 20 contas de funcionário por espaço, por hora ────────

test.describe('teto de contas de funcionário por espaço, por hora (registrar_provisionamento_funcionario)', () => {
  test('a 21ª chamada no mesmo espaço/hora falha; mensagem diz quando tentar de novo', async () => {
    const db = await bancoComMigrationsReais();
    const espacoId = '11111111-1111-1111-1111-111111111111';

    for (let i = 0; i < 20; i += 1) {
      await db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoId]);
    }

    const erro = await erroDe(() =>
      db.query(`select public.registrar_provisionamento_funcionario($1)`, [espacoId]),
    );
    expect(erro.message).toContain('hora');
    expect(erro.message).not.toMatch(/\b20\b|\b21\b/); // não expõe a contagem.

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

  test('a tabela seladas: RLS ligado, zero policies, nada para anon/authenticated', async () => {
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

// ── Parte 1+2: rollback devolve o comportamento da v3 (0028) ───────────────

test('o rollback (0029_down.sql) devolve CNPJ opcional e remove as tabelas/RPC novas', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { nome: 'Dono Rollback' });

  await db.exec(arquivoRollback('0029_down.sql'));

  // v3: CNPJ volta a ser opcional.
  const espacoId = await criarEspaco(db, dono, 'Empresa Sem CNPJ Pos Rollback', null);
  const { rows } = await db.query<{ cnpj: string | null }>(
    `select cnpj from public.espacos where id = $1`,
    [espacoId],
  );
  expect(rows[0]?.cnpj).toBeNull();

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
