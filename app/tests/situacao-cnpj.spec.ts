/**
 * `decidirPorSituacaoCnpj` — a regra pura da Parte 4 da task 6b: quando a
 * situação cadastral do CNPJ bloqueia o cadastro de empresa, quando só avisa,
 * e quando segue quieto. Ver `app/src/lib/situacaoCnpj.ts` para o porquê do
 * escopo (só baixada/inapta/nula bloqueiam; só nao-verificado avisa).
 */
import { expect, test } from 'playwright/test';
import { decidirPorSituacaoCnpj, mensagemBloqueio } from '../src/lib/situacaoCnpj';
import type { SituacaoCnpjConsultada } from '../src/lib/situacaoCnpj';

test('bloqueia para baixada, inapta e nula', () => {
  for (const situacao of ['baixada', 'inapta', 'nula'] as const) {
    expect(decidirPorSituacaoCnpj(situacao), `deveria bloquear "${situacao}"`).toBe('bloqueia');
  }
});

test('avisa (e não bloqueia) para nao-verificado', () => {
  expect(decidirPorSituacaoCnpj('nao-verificado')).toBe('avisa');
});

test('segue sem aviso para ativa, suspensa e desconhecida', () => {
  for (const situacao of ['ativa', 'suspensa', 'desconhecida'] as const) {
    expect(decidirPorSituacaoCnpj(situacao), `deveria seguir para "${situacao}"`).toBe('segue');
  }
});

test('a função é total: nenhuma das seis situações + nao-verificado fica sem veredito', () => {
  const todas: SituacaoCnpjConsultada[] = [
    'ativa',
    'baixada',
    'inapta',
    'suspensa',
    'nula',
    'desconhecida',
    'nao-verificado',
  ];
  for (const situacao of todas) {
    expect(['segue', 'bloqueia', 'avisa']).toContain(decidirPorSituacaoCnpj(situacao));
  }
});

test('mensagemBloqueio cita a situação para as três que bloqueiam', () => {
  expect(mensagemBloqueio('baixada')).toContain('BAIXADA');
  expect(mensagemBloqueio('inapta')).toContain('INAPTA');
  expect(mensagemBloqueio('nula')).toContain('NULA');
});

test('mensagemBloqueio é null para quem não bloqueia', () => {
  for (const situacao of ['ativa', 'suspensa', 'desconhecida', 'nao-verificado'] as const) {
    expect(mensagemBloqueio(situacao), `"${situacao}" não deveria ter mensagem de bloqueio`).toBeNull();
  }
});
