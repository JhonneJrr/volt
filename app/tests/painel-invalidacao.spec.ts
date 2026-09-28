/**
 * Escrita em QUALQUER modulo invalida o Painel (spec 8.2; D-P4 do plano): o
 * MutationCache global de `lib/query-client.ts`. As mutacoes do proprio Painel
 * (preferencia e placar) NAO invalidam -- senao cada clique de recolher
 * refaria as nove consultas.
 *
 * Ruling A1 (auditoria externa do plano, controlador): `keepPreviousData`
 * puro, com `espacoId` na chave, devolveria os numeros da empresa ANTERIOR ao
 * trocar de empresa. `placeholderDoMesmoEspaco` (lib/painel/chaves.ts) so
 * reaproveita o dado velho quando a consulta anterior e do MESMO espaco.
 */
import { expect, test } from 'playwright/test';
import { queryClient } from '../src/lib/query-client';
import {
  CHAVE_PAINEL,
  META_NAO_INVALIDA_PAINEL,
  chaveDoResumo,
  placeholderDoMesmoEspaco,
  podeLimparLocalAposGravar,
} from '../src/lib/painel/chaves';

async function mutar(meta?: Record<string, unknown>) {
  const mutacao = queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 1, meta });
  await mutacao.execute(undefined);
}

test('8.2: uma mutacao qualquer (baixa, aprovacao, fatura) invalida a raiz [painel]', async () => {
  queryClient.setQueryData([...CHAVE_PAINEL, 'espaco-x', 'totais', '2026-09-01'], { ok: true });
  // ANCORA: antes da mutacao, a consulta NAO esta invalidada.
  expect(queryClient.getQueryState([...CHAVE_PAINEL, 'espaco-x', 'totais', '2026-09-01'])?.isInvalidated).toBe(false);
  await mutar();
  expect(queryClient.getQueryState([...CHAVE_PAINEL, 'espaco-x', 'totais', '2026-09-01'])?.isInvalidated).toBe(true);
});

test('8.2: a mutacao do proprio Painel (meta naoInvalidaPainel) NAO invalida', async () => {
  queryClient.setQueryData([...CHAVE_PAINEL, 'espaco-y', 'totais', '2026-09-01'], { ok: true });
  await mutar({ ...META_NAO_INVALIDA_PAINEL });
  expect(queryClient.getQueryState([...CHAVE_PAINEL, 'espaco-y', 'totais', '2026-09-01'])?.isInvalidated).toBe(false);
});

test('8.2: consulta fora de [painel] nao e tocada pela regra nova', async () => {
  queryClient.setQueryData(['outra-coisa', 'z'], { ok: true });
  await mutar();
  expect(queryClient.getQueryState(['outra-coisa', 'z'])?.isInvalidated).toBe(false);
});

test('9.7 (Review Focus 2): a chave do resumo leva o HOJE -- a virada do dia muda a chave; contas e contratos nao levam competencia', () => {
  const ontem = chaveDoResumo('e', 'suporte', '2026-09-01', '2026-09-27');
  // A pagina aberta de um dia para o outro: o hoje do fuso mudou, a chave muda, a consulta refaz.
  expect(chaveDoResumo('e', 'suporte', '2026-09-01', '2026-09-28')).not.toEqual(ontem);
  // ANCORA: mesmo dia e mesma competencia dao a MESMA chave (o bloco e a faixa dividem o cache).
  expect(chaveDoResumo('e', 'suporte', '2026-09-01', '2026-09-27')).toEqual(ontem);
  // O bloco de hoje nao muda de chave com o mes (6.0a).
  expect(chaveDoResumo('e', 'contas', '2026-08-01', '2026-09-27')).toEqual(chaveDoResumo('e', 'contas', '2026-09-01', '2026-09-27'));
  expect(chaveDoResumo('e', 'contratos', '2026-08-01', '2026-09-27')[4]).toBeNull();
});

test('Ruling A1: placeholderDoMesmoEspaco reaproveita o dado velho SO quando a consulta anterior e do mesmo espaco', () => {
  const p = placeholderDoMesmoEspaco<string>('espaco-a');
  // ANCORA POSITIVA: mesma empresa -- reaproveita o dado anterior (e daí que os números rolam, §8.2).
  expect(p('dado-velho', { queryKey: ['painel', 'espaco-a', 'totais', '2026-09-01'] })).toBe('dado-velho');
  // DISCRIMINANTE: outra empresa -- volta ao esqueleto, nunca mostra o número de quem não é.
  expect(p('dado-velho', { queryKey: ['painel', 'espaco-b', 'totais', '2026-09-01'] })).toBeUndefined();
  // Sem consulta anterior (primeira carga do espaço): também esqueleto.
  expect(p('dado-velho', undefined)).toBeUndefined();
});

test('onda final #9: podeLimparLocalAposGravar -- SO quando nenhuma mudanca nova foi agendada depois do envio', () => {
  // Sequencia real do bug: agendar() #1 (geracao 1) dispara a gravacao; ANTES
  // dela responder, um clique rapido chama agendar() #2 (geracao 2). Quando a
  // gravacao #1 responde, a geracao ATUAL ja avancou para 2 -- ela NAO pode
  // limpar o local (apagaria a troca #2, ainda em voo). "Pisca" e exatamente
  // isso: o local volta ao servidor por um instante, escondendo a troca #2.
  expect(podeLimparLocalAposGravar(1, 2)).toBe(false);
  // Quando a gravacao #2 (a MAIS RECENTE) responde, a geracao atual ainda e 2
  // -- ela pode limpar o local normalmente (nada mais foi agendado depois).
  expect(podeLimparLocalAposGravar(2, 2)).toBe(true);
  // Caso comum (sem rajada): unico agendar, unica gravacao -- sempre limpa.
  expect(podeLimparLocalAposGravar(1, 1)).toBe(true);
});
