import { expect, test } from 'playwright/test';
import { itensDaFita, TETO_DA_FITA } from '../src/lib/fitaCaixa';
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
