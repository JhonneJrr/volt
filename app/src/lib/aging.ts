import { paraData } from './format';
import type { Transacao } from '../types';

/**
 * Aging de pendências -- as faixas de vencimento que governam a régua de
 * cobrança (microprocesso `12.2`) e a tratativa de inadimplência (`12.6`),
 * ver `docs/MAPA-DE-PROCESSOS.md`. Extraído de `AgendaVencimentos.tsx`
 * (que continua consumindo estas mesmas funções) para ser reaproveitado
 * pela visão em faixas de `PendenciasPage.tsx` (Task 7).
 */

export type FaixaId = 'a_vencer' | 'vence_em_5' | 'vencido_30' | 'vencido_60' | 'vencido_60_mais';

/** Uma faixa de vencimento com os itens que caíram nela. Genérica no item:
 *  a conta usa só `data` (e o número que `valorDe` escolhe), e amarrá-la a
 *  `Transacao` inteira obrigava todo chamador a carregar quinze campos que ela
 *  não lê -- foi o que quebrou quando `pendentes` virou `TituloEmAberto` (0067). */
export interface Faixa<T = Transacao> {
  id: FaixaId;
  rotulo: string;
  itens: T[];
  total: number;
}

/** Dias entre hoje e `iso`: positivo = no futuro, negativo = já venceu.
 *
 * `paraData` (`lib/format.ts`, exportada na I6 desta revisão) faz a mesma
 * conversão LOCAL que a cópia `dataLocal` daqui fazia -- nunca `new
 * Date(string)`, que interpreta a string como meia-noite UTC e "volta" um
 * dia no fuso do Brasil. */
export function diasAteVencer(iso: string, hojeISO: string): number {
  const alvo = paraData(iso).getTime();
  const hoje = paraData(hojeISO).getTime();
  return Math.round((alvo - hoje) / 86_400_000);
}

const ORDEM_FAIXAS: { id: FaixaId; rotulo: string }[] = [
  { id: 'vencido_60_mais', rotulo: 'Vencido há mais de 60 dias' },
  { id: 'vencido_60', rotulo: 'Vencido há até 60 dias' },
  { id: 'vencido_30', rotulo: 'Vencido há até 30 dias' },
  { id: 'vence_em_5', rotulo: 'Vence em até 5 dias' },
  { id: 'a_vencer', rotulo: 'A vencer' },
];

/** Classifica `dias` (ver `diasAteVencer`) numa das faixas de urgência. */
export function faixaDe(dias: number): FaixaId {
  if (dias > 5) return 'a_vencer';
  if (dias >= 0) return 'vence_em_5';
  if (dias >= -30) return 'vencido_30';
  if (dias >= -60) return 'vencido_60';
  return 'vencido_60_mais';
}

/** Selo de urgência que aparece ao lado de cada título (copy pt-BR). */
export function seloDeVencimento(dias: number): string {
  return dias < 0 ? `venceu há ${Math.abs(dias)}d` : `em ${dias}d`;
}

/**
 * Agrupa `itens` pendentes nas faixas de vencimento, somando o número que
 * `valorDe` escolhe em **centavos inteiros** (nunca float direto -- 0.1 + 0.2
 * não é 0.3) e devolvendo as faixas na ordem de urgência decrescente,
 * omitindo as vazias.
 *
 * 🔴 `valorDe` é OBRIGATÓRIO de propósito (T16, 0067). Desde a baixa parcial,
 * um título tem DOIS números: o valor de FACE (`valor`) e o que AINDA se deve
 * (`saldo`, que vem pronto da view `titulos_em_aberto`). O defeito da fase foi
 * justamente somar face por omissão -- um título de R$ 1.000 com R$ 300 já
 * recebidos aparecia como R$ 1.000 no aging. Sem default, cada chamador diz
 * em voz alta qual número soma, e quem passa `TituloEmAberto` passa
 * `(t) => t.saldo`.
 */
export function agruparPorFaixa<T extends { data: string }>(
  itens: readonly T[],
  hojeISO: string,
  valorDe: (item: T) => number,
): Faixa<T>[] {
  const porFaixa = new Map<FaixaId, { itens: T[]; centavos: number }>();

  for (const item of itens) {
    const dias = diasAteVencer(item.data, hojeISO);
    const id = faixaDe(dias);
    const atual = porFaixa.get(id) ?? { itens: [], centavos: 0 };
    atual.itens.push(item);
    atual.centavos += Math.round(valorDe(item) * 100);
    porFaixa.set(id, atual);
  }

  return ORDEM_FAIXAS.filter(({ id }) => porFaixa.has(id)).map(({ id, rotulo }) => {
    const grupo = porFaixa.get(id)!;
    return { id, rotulo, itens: grupo.itens, total: grupo.centavos / 100 };
  });
}
