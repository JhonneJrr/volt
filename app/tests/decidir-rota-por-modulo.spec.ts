/**
 * `decidirRotaPorModulo` (`lib/decidirRotaPorModulo.ts`) — a decisão PURA por
 * trás de `RotaPorModulo` (fase Hierarquia, Task 9). Prova em Node, sem montar
 * rota nenhuma: pending vence tudo, erro é fail-closed, módulo BASE (`ver:
 * null`) passa mesmo sem vínculo, e o verbo de AÇÃO extra (`exigeTambem`) não é
 * coberto pelo verbo de VER do módulo.
 *
 * "Unit nas puras" — doutrina do projeto: função sem React nem rede é provada
 * aqui, não só pelo teste de fumaça (Task 13) que navega pelas doze URLs de
 * verdade.
 */
import { test, expect } from 'playwright/test';
import { decidirRotaPorModulo } from '../src/lib/decidirRotaPorModulo';
import type { VinculoParaModulo } from '../src/lib/permissoes';

const DONO: VinculoParaModulo = { papel: 'dono', permissoes: null };
const SEM_VINCULO: VinculoParaModulo = null;
const COM_VER_CONTAS: VinculoParaModulo = { papel: null, permissoes: ['ver_contas'] };
const SEM_VER_CONTAS: VinculoParaModulo = { papel: null, permissoes: [] };
const COM_VER_SUPORTE_SEM_GERIR: VinculoParaModulo = { papel: null, permissoes: ['ver_suporte'] };
const COM_VER_SUPORTE_E_GERIR: VinculoParaModulo = { papel: null, permissoes: ['ver_suporte', 'gerir_suporte'] };

test('em voo (isPending) a decisao e SEMPRE esqueleto -- vence erro e vinculo nulo', () => {
  expect(decidirRotaPorModulo(SEM_VINCULO, true, true, 'contas')).toBe('esqueleto');
  expect(decidirRotaPorModulo(DONO, true, false, 'contas')).toBe('esqueleto');
});

test('erro (isError) e fail-closed: redireciona mesmo com vinculo de dono', () => {
  // Ancora positiva: o MESMO vinculo de dono, sem erro, renderiza -- prova que
  // o 'redireciona' abaixo vem do erro, nao de um dono mal reconhecido.
  expect(decidirRotaPorModulo(DONO, false, false, 'contas')).toBe('renderiza');
  expect(decidirRotaPorModulo(DONO, false, true, 'contas')).toBe('redireciona');
});

test('modulo BASE (ver: null) renderiza mesmo com vinculo nulo -- nao e fail-closed', () => {
  expect(decidirRotaPorModulo(SEM_VINCULO, false, false, 'lancamentos')).toBe('renderiza');
  // Ancora: o MESMO vinculo nulo, num modulo com `ver` != null, e fail-closed
  // -- prova que a linha acima renderizou por ser modulo base, nao por engano.
  expect(decidirRotaPorModulo(SEM_VINCULO, false, false, 'contas')).toBe('redireciona');
});

test('sem o verbo `ver_contas`: redireciona; com o verbo: renderiza', () => {
  expect(decidirRotaPorModulo(SEM_VER_CONTAS, false, false, 'contas')).toBe('redireciona');
  expect(decidirRotaPorModulo(COM_VER_CONTAS, false, false, 'contas')).toBe('renderiza');
});

test('exigeTambem: o `ver` do modulo nao basta sem o verbo de ACAO extra', () => {
  expect(decidirRotaPorModulo(COM_VER_SUPORTE_SEM_GERIR, false, false, 'suporte', 'gerir_suporte')).toBe(
    'redireciona',
  );
  // Ancora: o MESMO vinculo, sem `exigeTambem`, ja renderiza -- prova que
  // `ver_suporte` bastava sozinho, e foi o `exigeTambem` que barrou acima.
  expect(decidirRotaPorModulo(COM_VER_SUPORTE_SEM_GERIR, false, false, 'suporte')).toBe('renderiza');
  expect(decidirRotaPorModulo(COM_VER_SUPORTE_E_GERIR, false, false, 'suporte', 'gerir_suporte')).toBe('renderiza');
});
