import type { Transacao } from '../types';

/**
 * Aging de pendências -- as faixas de vencimento que governam a régua de
 * cobrança (microprocesso `12.2`) e a tratativa de inadimplência (`12.6`),
 * ver `docs/MAPA-DE-PROCESSOS.md`. Extraído de `AgendaVencimentos.tsx`
 * (que continua consumindo estas mesmas funções) para ser reaproveitado
 * pela visão em faixas de `PendenciasPage.tsx` (Task 7).
 */

export type FaixaId = 'a_vencer' | 'vence_em_5' | 'vencido_30' | 'vencido_60' | 'vencido_60_mais';

export interface Faixa {
  id: FaixaId;
  rotulo: string;
  itens: Transacao[];
  total: number;
}

/**
 * Converte uma data só-data (`YYYY-MM-DD`) num `Date` LOCAL -- nunca
 * `new Date(string)`, que interpreta a string como meia-noite UTC e "volta"
 * um dia no fuso do Brasil (mesma armadilha documentada em
 * `lib/format.ts:paraData`, não exportada de lá).
 */
function dataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

/** Dias entre hoje e `iso`: positivo = no futuro, negativo = já venceu. */
export function diasAteVencer(iso: string, hojeISO: string): number {
  const alvo = dataLocal(iso).getTime();
  const hoje = dataLocal(hojeISO).getTime();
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
 * Agrupa `itens` pendentes nas faixas de vencimento, somando `valor` em
 * **centavos inteiros** (nunca float direto -- 0.1 + 0.2 não é 0.3) e
 * devolvendo as faixas na ordem de urgência decrescente, omitindo as vazias.
 */
export function agruparPorFaixa(itens: Transacao[], hojeISO: string): Faixa[] {
  const porFaixa = new Map<FaixaId, { itens: Transacao[]; centavos: number }>();

  for (const item of itens) {
    const dias = diasAteVencer(item.data, hojeISO);
    const id = faixaDe(dias);
    const atual = porFaixa.get(id) ?? { itens: [], centavos: 0 };
    atual.itens.push(item);
    atual.centavos += Math.round(item.valor * 100);
    porFaixa.set(id, atual);
  }

  return ORDEM_FAIXAS.filter(({ id }) => porFaixa.has(id)).map(({ id, rotulo }) => {
    const grupo = porFaixa.get(id)!;
    return { id, rotulo, itens: grupo.itens, total: grupo.centavos / 100 };
  });
}
