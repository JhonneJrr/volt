import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'playwright/test';
import { avaliarPeriodoFechado } from '../src/lib/guardaDePeriodoFechado';
import type { EstadoDasConciliacoes } from '../src/lib/guardaDePeriodoFechado';

/**
 * A GUARDA UNICA DE PERIODO CONCILIADO (T22 rodada 2) e o TRIPWIRE que impede
 * um caminho de escrita novo de nascer sem ela.
 */

const FECHADA_ATE_15 = {
  estado: 'pronto',
  lista: [
    { data_referencia: '2026-09-15', fechada_em: '2026-09-16T09:00:00Z' },
    { data_referencia: '2026-09-30', fechada_em: null },
  ],
} as const satisfies EstadoDasConciliacoes;
const SEM_FECHADA = { estado: 'pronto', lista: [] } as const satisfies EstadoDasConciliacoes;

test('a guarda libera data depois da ultima fechada e bloqueia a data da fechada e antes', () => {
  const porConta = new Map<string, EstadoDasConciliacoes>([['c1', FECHADA_ATE_15]]);
  // ANCORA POSITIVA: o dia seguinte passa.
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: '2026-09-16' }], '2026-09-16', porConta)).toEqual({ permitido: true });
  const bloqueio = avaliarPeriodoFechado([{ contaId: 'c1', data: '2026-09-15' }], '2026-09-16', porConta, () => 'Caixa');
  expect(bloqueio.permitido).toBe(false);
  if (!bloqueio.permitido) {
    expect(bloqueio.motivo).toContain('conta Caixa foi fechada até 15/09');
    expect(bloqueio.aguardando).toBe(false);
  }
});

test('data NULA e o hoje do espaco -- se hoje esta no periodo fechado, bloqueia', () => {
  const porConta = new Map<string, EstadoDasConciliacoes>([['c1', FECHADA_ATE_15]]);
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: null }], '2026-09-16', porConta).permitido).toBe(true);
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: null }], '2026-09-15', porConta).permitido).toBe(false);
  // Sem saber o hoje, a data nula nao se resolve: bloqueia aguardando.
  const semHoje = avaliarPeriodoFechado([{ contaId: 'c1', data: null }], null, porConta);
  expect(semHoje).toMatchObject({ permitido: false, aguardando: true });
});

test('FAIL-CLOSED: carregando, erro ou conta nao pedida bloqueiam', () => {
  const porConta = new Map<string, EstadoDasConciliacoes>([
    ['c1', { estado: 'carregando' }],
    ['c2', { estado: 'erro' }],
    ['c3', SEM_FECHADA],
  ]);
  // ANCORA POSITIVA: a conta pronta e sem fechamento passa.
  expect(avaliarPeriodoFechado([{ contaId: 'c3', data: '2026-09-10' }], '2026-09-16', porConta).permitido).toBe(true);
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: '2026-09-10' }], '2026-09-16', porConta))
    .toMatchObject({ permitido: false, aguardando: true });
  expect(avaliarPeriodoFechado([{ contaId: 'c2', data: '2026-09-10' }], '2026-09-16', porConta))
    .toMatchObject({ permitido: false, aguardando: false });
  expect(avaliarPeriodoFechado([{ contaId: 'zz', data: '2026-09-10' }], '2026-09-16', porConta).permitido).toBe(false);
  expect(avaliarPeriodoFechado([], '2026-09-16', porConta).permitido).toBe(false);
});

test('transferencia: UMA conta fechada basta para bloquear as duas pernas', () => {
  const porConta = new Map<string, EstadoDasConciliacoes>([['c1', SEM_FECHADA], ['c2', FECHADA_ATE_15]]);
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: '2026-09-16' }, { contaId: 'c2', data: '2026-09-16' }], '2026-09-16', porConta).permitido)
    .toBe(true);
  expect(avaliarPeriodoFechado([{ contaId: 'c1', data: '2026-09-14' }, { contaId: 'c2', data: '2026-09-14' }], '2026-09-16', porConta).permitido)
    .toBe(false);
});

// ── TRIPWIRE ────────────────────────────────────────────────────────────────

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

//  `fileURLToPath` e nao `.pathname`: o caminho do repo tem espaco ("app financ"),
//  e `.pathname` o devolve como `%20`.
const RAIZ = fileURLToPath(new URL('../src/features', import.meta.url));
/**
 * Rodada 3: a regra e ESTRUTURAL, por import. A tela so move dinheiro pela
 * porta `useEscritaGuardada` (lib), que ja passa pela guarda; nenhum arquivo
 * de `app/src/features` pode sequer MENCIONAR os hooks de mutacao. A
 * versao "o arquivo tambem usa a guarda" tinha furo: um `.mutate` novo sem
 * guarda passava em arquivo que usava a guarda em outro ponto.
 *
 * 🔴 M1 da revisao final: `useDesconferirTitulo` entrou na lista. O ESTORNO
 * e movimento de dinheiro igual a baixa (devolve o dinheiro a conta), e
 * `ContasPage` o chamava direto -- fora da guarda e sem trava de duplo clique.
 * O tripwire so cobria os tres hooks originais, entao a saida por ele nao
 * acendeu luz nenhuma por uma fase inteira.
 */
const HOOKS_DE_MUTACAO =
  /\b(useBaixarTitulo|useDesconferirTitulo|useTransferirEntreContas|usePagarFaturaDeCartao)\b/;

test('TRIPWIRE: nenhuma feature usa os hooks de mutacao de dinheiro -- so a porta useEscritaGuardada', () => {
  const todos = arquivos(RAIZ);
  const nomes = todos.map((f) => relative(RAIZ, f).split('\\').join('/'));
  // ANCORA POSITIVA: o varredor enxerga as telas certas (sem isto, um caminho
  // errado daria lista vazia e o teste passaria por vacuidade)...
  expect(nomes).toEqual(
    expect.arrayContaining(['empresa/components/financeiro/PainelDeConciliacao.tsx', 'empresa/pages/ContasPage.tsx']),
  );
  // ...e elas escrevem pela porta guardada.
  const pelaPorta = todos.filter((f) => /\buseEscritaGuardada\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(RAIZ, f).split('\\').join('/'));
  expect(pelaPorta).toEqual(
    expect.arrayContaining(['empresa/components/financeiro/PainelDeConciliacao.tsx', 'empresa/pages/ContasPage.tsx']),
  );
  const proibidos = todos
    .filter((f) => HOOKS_DE_MUTACAO.test(readFileSync(f, 'utf8')))
    .map((f) => relative(RAIZ, f).split('\\').join('/'));
  expect(proibidos, 'features que importam hook de mutacao de dinheiro direto').toEqual([]);
});
