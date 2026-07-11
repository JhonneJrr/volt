import { cn } from '../../../components/ui/utils';

export type FiltroTipo = 'todas' | 'entrada' | 'saida';

export const FILTROS: { valor: FiltroTipo; label: string }[] = [
  { valor: 'todas', label: 'Todas' },
  { valor: 'entrada', label: 'Entradas' },
  { valor: 'saida', label: 'Saídas' },
];

export type FiltroMovimentacoesProps = {
  filtro: FiltroTipo;
  onFiltro: (f: FiltroTipo) => void;
};

/** Segmented control simples: todas / só entradas / só saídas. */
export function FiltroMovimentacoes({ filtro, onFiltro }: FiltroMovimentacoesProps) {
  return (
    <div
      role="group"
      aria-label="Filtrar movimentações por tipo"
      className="flex w-full gap-1 rounded-pill border border-border-glass bg-surface p-1 backdrop-blur-xl sm:w-auto"
    >
      {FILTROS.map((f) => {
        const ativo = filtro === f.valor;
        return (
          <button
            key={f.valor}
            type="button"
            aria-pressed={ativo}
            onClick={() => onFiltro(f.valor)}
            className={cn(
              'flex-1 whitespace-nowrap rounded-pill px-3 py-1.5 text-sm font-medium sm:flex-none',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              ativo
                ? 'bg-accent-strong text-accent-contrast shadow-glass-sm'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
