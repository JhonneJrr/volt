import { expect, test } from 'playwright/test';
import { itensDaFita, TETO_DA_FITA } from '../src/lib/fitaCaixa';
import { formatBRL } from '../src/lib/format';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return {
    id: 'x',
    espaco_id: 'e',
    conta_id: 'c',
    categoria_id: null,
    valor: 0,
    tipo: 'saida',
    descricao: '',
    data: '2026-08-01',
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    efetivada: true,
    setor_id: null,
    criado_por: null,
    criado_em: '2026-08-01T08:00:00Z',
    atualizado_em: '',
    ...p,
  } as Transacao;
}

// Fase FitaCaixa (02/09): UM unit só — ordem por registro (mais novo primeiro),
// teto de 40, e o rótulo vem da DATA DO LANÇAMENTO ("12 AGO"), nunca da hora
// de registro.
test('itensDaFita: mais novo primeiro, corta em 40, rotulo "12 AGO" vem de `data` e nao de `criado_em`', () => {
  const antigo = t({ id: 'antigo', data: '2026-08-12', criado_em: '2026-08-01T08:00:00Z' });
  const novo = t({ id: 'novo', data: '2026-08-03', criado_em: '2026-08-30T23:00:00Z' });
  const saida = itensDaFita([antigo, novo]);
  expect(saida.map((i) => i.id)).toEqual(['novo', 'antigo']);
  expect(saida[0]!.rotuloData).toBe('03 AGO');
  expect(saida[1]!.rotuloData).toBe('12 AGO');

  const muitos = Array.from({ length: 55 }, (_, i) =>
    t({ id: `t${i}`, criado_em: `2026-08-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z` }),
  );
  expect(TETO_DA_FITA).toBe(40);
  expect(itensDaFita(muitos)).toHaveLength(40);
});

// Fix round 1 (Codex, CRITICO/dinheiro): `transacoes.valor` e `numeric(14,2)`
// e o PostgREST devolve numeric de SELECT direto de tabela/view como STRING
// (regra do CLAUDE.md; mesma familia de `financeiroLinhas.ts` e
// `listarTitulosEmAberto`, que ja convertem com `Number()`). A fixture usa o
// formato REAL do PostgREST -- string, nao number -- para os dois valores
// (pequeno e um maior, com milhar). Sem o `Number()` na porta, `formatBRL`
// (que usa `Number.isFinite`, sem coercao) fabrica "R$ 0,00".
test('itensDaFita: converte o numeric-string do PostgREST -- ancora: o valor pequeno bate exato', () => {
  const pequeno = t({ id: 'a', valor: '25.50' as unknown as number, tipo: 'entrada', descricao: 'Papelaria' });
  const grande = t({ id: 'b', valor: '1234.56' as unknown as number, tipo: 'saida', descricao: 'Aluguel', criado_em: '2026-08-02T00:00:00Z' });
  const saida = itensDaFita([pequeno, grande]);
  const a = saida.find((i) => i.id === 'a');
  const b = saida.find((i) => i.id === 'b');
  expect(typeof a!.valor).toBe('number');
  expect(typeof b!.valor).toBe('number');
  // ANCORA: o pequeno bate com o formatado esperado -- se a conversao nao
  // rodasse, isto seria "R$ 0,00" (visto no vermelho antes deste fix).
  expect(formatBRL(a!.valor)).toBe(formatBRL(25.5));
  expect(formatBRL(b!.valor)).toBe(formatBRL(1234.56));
});
