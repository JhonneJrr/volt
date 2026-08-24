import { expect, test } from 'playwright/test';
import { aplicarFiltroTransacoes } from '../src/lib/filtroTransacoes';

/** Espião mínimo: registra cada (coluna, valor) que o filtro pediu. */
function espiao() {
  const chamadas: Array<[string, string, unknown]> = [];
  const alvo = {
    eq(coluna: string, valor: unknown) { chamadas.push(['eq', coluna, valor]); return alvo; },
    is(coluna: string, valor: unknown) { chamadas.push(['is', coluna, valor]); return alvo; },
    gte(coluna: string, valor: unknown) { chamadas.push(['gte', coluna, valor]); return alvo; },
    lte(coluna: string, valor: unknown) { chamadas.push(['lte', coluna, valor]); return alvo; },
    limit(n: number) { chamadas.push(['limit', 'limit', n]); return alvo; },
  };
  return { alvo, chamadas };
}

test('efetivada:false vira eq(efetivada,false) — o eixo de A pagar/A receber', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { efetivada: false });
  expect(chamadas).toContainEqual(['eq', 'efetivada', false]);
});

test('efetivada ausente NAO filtra por efetivada — Lancamentos mostra tudo', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { tipo: 'saida' });
  expect(chamadas.some(([, c]) => c === 'efetivada')).toBe(false);
});

test('setorId null usa is(), nao eq() — nulo em SQL nao compara com igual', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { setorId: null });
  expect(chamadas).toContainEqual(['is', 'setor_id', null]);
});

test('setorId com valor usa eq()', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { setorId: 'abc-123' });
  expect(chamadas).toContainEqual(['eq', 'setor_id', 'abc-123']);
});

// Important #6 da revisão final (Fase Empresa 3): `limite` é opt-IN — sem
// ele, nenhum `.limit()` é chamado (histórico completo, como sempre).
test('limite ausente NAO chama limit() — Analises/Carteira continuam sem teto', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { dataInicio: '2026-01-01' });
  expect(chamadas.some(([acao]) => acao === 'limit')).toBe(false);
});

test('limite presente vira limit(n) — a via de bound do useInsightProativo/PaletaComandos', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { limite: 500 });
  expect(chamadas).toContainEqual(['limit', 'limit', 500]);
});
