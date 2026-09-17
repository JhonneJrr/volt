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

// --- Recorte de transferência (T10, fase Contas, `12.5`) --------------------
// 🔴 Transferência NÃO é receita nem despesa: sem o recorte ela infla os dois
// lados da DRE (`lib/agregacao.ts`), do Painel e das Análises. O recorte é por
// OMISSÃO — o inverso de `limite`, que é opt-in — e isso é deliberado: quem
// não pensar no assunto ganha a proteção, e nenhuma soma nova nasce inflada.

test('por omissao, o filtro EXCLUI transferencia — a DRE nunca as soma', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { dataInicio: '2026-09-01', dataFim: '2026-09-30' });
  // ÂNCORA POSITIVA: o filtro de período continua sendo aplicado...
  expect(chamadas).toContainEqual(['gte', 'data', '2026-09-01']);
  // ...e o recorte veio junto, sem ninguém pedir.
  expect(chamadas).toContainEqual(['is', 'transferencia_id', null]);
});

test('o recorte usa is(), nunca eq() — nulo em SQL nao compara com igual', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, {});
  // A mesma regra de `setorId: null`: `eq('transferencia_id', null)` viraria
  // `= null` no PostgREST e devolveria ZERO linha — a DRE ficaria vazia.
  expect(chamadas).toContainEqual(['is', 'transferencia_id', null]);
  expect(chamadas.some(([acao, c]) => acao === 'eq' && c === 'transferencia_id')).toBe(false);
});

test('incluirTransferencias:true desliga o recorte — o saldo POR CONTA precisa delas', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { incluirTransferencias: true, tipo: 'saida' });
  // ÂNCORA POSITIVA: a chamada aconteceu e o espião registrou — o `tipo` está
  // lá. Sem ela, a AUSÊNCIA do recorte abaixo poderia ser "nada foi chamado".
  expect(chamadas).toContainEqual(['eq', 'tipo', 'saida']);
  expect(chamadas.some(([, c]) => c === 'transferencia_id')).toBe(false);
});

test('incluirTransferencias:false e explicito e mantem o recorte', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { incluirTransferencias: false, tipo: 'saida' });
  expect(chamadas).toContainEqual(['eq', 'tipo', 'saida']); // âncora
  expect(chamadas).toContainEqual(['is', 'transferencia_id', null]);
});
