import type { LucideIcon } from 'lucide-react';
import {
  MessageCircleQuestion,
  PartyPopper,
  PiggyBank,
  Rocket,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  X,
} from 'lucide-react';
import { cn } from '../../../components/ui';
import type { TomInsight } from '../../../types';

/**
 * Ícones dos insights → componente Lucide. Alguns (ex.: `triangle-alert`) não
 * estão no `MAPA_ICONES` (que é para categorias/contas), então mapeamos aqui,
 * como a aba Análises faz. Fallback neutro para nomes não previstos.
 */
const ICONE_INSIGHT: Record<string, LucideIcon> = {
  'triangle-alert': TriangleAlert,
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  target: Target,
  'piggy-bank': PiggyBank,
  'party-popper': PartyPopper,
  rocket: Rocket,
};

type InsightProativoProps = {
  texto: string;
  /** Nome do ícone Lucide (via <Icone>). */
  icone: string;
  tom: TomInsight;
  /** Pergunta pré-montada; se presente, mostra o botão "Perguntar sobre isso". */
  acaoChat?: string;
  onDispensar: () => void;
  onPerguntar: (texto: string) => void;
};

const COR_ICONE: Record<TomInsight, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-accent-strong',
};

const BG_CHIP: Record<TomInsight, string> = {
  positive: 'bg-positive-soft',
  negative: 'bg-negative-soft',
  neutral: 'bg-accent-soft',
};

/**
 * Card de insight PROATIVO exibido no topo da aba Consultor ao abrir (Fase 5).
 * Determinístico (montado com os números reais, sem IA). Dismissível; e, se houver
 * `acaoChat`, oferece levar o assunto para o chat (aí sim user-initiated).
 */
export function InsightProativo({
  texto,
  icone,
  tom,
  acaoChat,
  onDispensar,
  onPerguntar,
}: InsightProativoProps) {
  const IconeComp = ICONE_INSIGHT[icone] ?? TriangleAlert;
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-glass border border-border-glass bg-surface p-3.5 backdrop-blur-xl shadow-glass-sm"
    >
      <span
        aria-hidden
        className={cn('flex size-9 shrink-0 items-center justify-center rounded-glass-sm', BG_CHIP[tom])}
      >
        <IconeComp size={18} strokeWidth={2} className={COR_ICONE[tom]} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Para você</p>
        <p className="mt-0.5 text-sm text-text-primary">{texto}</p>
        {acaoChat ? (
          <button
            type="button"
            onClick={() => onPerguntar(acaoChat)}
            className={cn(
              'mt-2 inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-medium',
              'text-accent-strong bg-accent-soft transition-colors duration-[var(--duration-fast)] ease-glass',
              'hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <MessageCircleQuestion size={14} strokeWidth={2} aria-hidden />
            Perguntar sobre isso
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onDispensar}
        aria-label="Dispensar insight"
        title="Dispensar"
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-pill text-text-muted',
          'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        <X size={16} strokeWidth={2} aria-hidden />
      </button>
    </div>
  );
}
