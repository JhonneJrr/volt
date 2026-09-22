/**
 * A regra unica de "este cartao tem fatura em aberto", em Node puro
 * (`faturasDoCartao.ts`): o corpo do bloco desenha a fatura que ela escolhe, e
 * o resumo do bloco recolhido conta os cartoes para os quais ela escolhe alguma.
 */
import { expect, test } from 'playwright/test';
import { cartoesComFaturaEmAberto, faturaAPagar } from '../src/features/empresa/components/financeiro/faturasDoCartao';
import type { Conta, FaturaDeCartao } from '../src/types';

const fatura = (id: string, contaId: string, vencimento: string, paga: string | null): FaturaDeCartao =>
  ({ id, conta_id: contaId, vencimento, paga_em: paga, total: 100 }) as unknown as FaturaDeCartao;
const cartao = (id: string) => ({ id, tipo: 'cartao', arquivada: false }) as unknown as Conta;

test('a fatura a pagar e a MAIS ANTIGA em aberto: vencida vem antes da nova', () => {
  const f = faturaAPagar([fatura('nova', 'a', '2026-10-10', null), fatura('velha', 'a', '2026-09-10', null)]);
  expect(f?.id).toBe('velha');
});

test('fatura paga nunca e a a pagar, e sem nenhuma em aberto o resultado e null', () => {
  expect(faturaAPagar([fatura('p', 'a', '2026-09-10', '2026-09-11T00:00:00Z'), fatura('q', 'a', '2026-10-10', null)])?.id).toBe('q');
  expect(faturaAPagar([fatura('p', 'a', '2026-09-10', '2026-09-11T00:00:00Z')])).toBeNull();
  expect(faturaAPagar([])).toBeNull();
});

test('conta CARTOES com fatura em aberto, nao faturas: duas no mesmo cartao valem 1', () => {
  const faturas = [
    fatura('f1', 'a', '2026-09-10', null),
    fatura('f2', 'a', '2026-10-10', null),
    fatura('f3', 'b', '2026-09-28', null),
    fatura('f4', 'd', '2026-09-05', '2026-09-06T00:00:00Z'),
    fatura('f5', 'x', '2026-09-12', null), // cartao que o corpo nao desenha
  ];
  //  ANCORA POSITIVA: ha 4 faturas em aberto no espaco -- e ainda assim o numero e 2.
  expect(faturas.filter((f) => f.paga_em === null)).toHaveLength(4);
  expect(cartoesComFaturaEmAberto([cartao('a'), cartao('b'), cartao('d')], faturas)).toBe(2);
});
