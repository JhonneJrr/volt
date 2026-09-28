import type { DataISO, UUID } from '../../types';
import type { ModuloDoHoje } from './tipos';

/**
 * A raiz de cache do Painel (spec 2026-09-26-painel-novo §8.1) e a marca das
 * mutações do próprio Painel. Módulo SEM dependência: `lib/query-client.ts` o
 * importa, e ele não pode puxar hooks (ciclo de import).
 */
export const CHAVE_PAINEL = ['painel'] as const;

/** Preferência e placar NÃO invalidam `['painel']` — senão cada clique refaria as nove consultas. */
export const META_NAO_INVALIDA_PAINEL = { naoInvalidaPainel: true } as const;

/**
 * ONDA FINAL (achado do controlador, `usePreferenciasDoPainel.ts`): a
 * gravação dos recolhidos que acabou de responder (sucesso OU erro) só pode
 * limpar o estado local -- voltar a seguir o servidor -- quando NENHUMA
 * mudança nova foi agendada DEPOIS dela. Sem essa guarda, um clique rápido
 * durante os 500 ms de agrupamento agenda uma troca nova (o estado local já
 * reflete o alvo novo); quando a gravação da troca ANTERIOR responde,
 * limpar o local incondicionalmente apagava a troca nova ainda em voo -- o
 * recolhido "pisca" de volta ao estado antigo por um instante.
 * Pura (mora aqui, e não em `usePreferenciasDoPainel.ts`, para o teste em
 * Node alcançá-la sem puxar `lib/supabase`): compara a "geração" do envio
 * (capturada no `agendar` que disparou essa gravação) com a geração ATUAL
 * (avança a cada `agendar`).
 */
export function podeLimparLocalAposGravar(geracaoDoEnvio: number, geracaoAtual: number): boolean {
  return geracaoDoEnvio === geracaoAtual;
}

/** O bloco inteiro é de hoje (§6.0a): a chave não leva competência e não muda com o mês. */
export const MODULOS_SEM_COMPETENCIA: ReadonlySet<ModuloDoHoje> = new Set<ModuloDoHoje>(['contas', 'contratos']);

/**
 * A chave de um resumo — a MESMA para o bloco e para a faixa Hoje (§5.4). O
 * `hoje` do fuso entra na chave: a virada do dia refaz a consulta sozinha
 * (§9.7, Review Focus 2). Pura (mora aqui, e não em `usePainel.ts`, para o
 * teste em Node alcançá-la sem puxar `lib/supabase`).
 */
export function chaveDoResumo(
  espacoId: UUID | null,
  modulo: ModuloDoHoje,
  competencia: DataISO | null,
  hoje: DataISO | null,
): readonly unknown[] {
  return [...CHAVE_PAINEL, espacoId, 'resumo', modulo, MODULOS_SEM_COMPETENCIA.has(modulo) ? null : competencia, hoje];
}

/**
 * Ruling A1 (auditoria externa do plano, controlador — vence o brief): um
 * `placeholderData: keepPreviousData` cru, com `espacoId` DENTRO da chave
 * (`['painel', espacoId, ...]`), reaproveitaria os números da empresa
 * ANTERIOR pelo instante entre trocar de empresa e a nova consulta responder
 * — mostraria o caixa de outra empresa como se fosse o da atual. Esta função
 * só reaproveita o dado velho quando a consulta anterior é do MESMO espaço
 * (índice 1 de toda chave do Painel); de outro espaço, ou sem consulta
 * anterior nenhuma, volta ao esqueleto. Trocar de MÊS na mesma empresa
 * continua reaproveitando — é daí que os números do Painel rolam (§8.2).
 *
 * Pura e testável em Node sem tocar o React Query: recebe só o que precisa
 * (a chave da consulta anterior), não o objeto `Query` inteiro.
 */
export function placeholderDoMesmoEspaco<T>(
  espacoId: UUID | null,
): (anterior: T | undefined, queryAnterior?: { queryKey: readonly unknown[] }) => T | undefined {
  return (anterior, queryAnterior) => (queryAnterior?.queryKey[1] === espacoId ? anterior : undefined);
}
