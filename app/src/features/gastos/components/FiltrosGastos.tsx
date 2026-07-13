import { cn } from '../../../components/ui/utils';
import { Icone } from '../../../components/ui';
import type { Categoria } from '../../../types';

export type Periodo = 'mes' | 'primeira' | 'segunda';

export const PERIODOS: { valor: Periodo; label: string }[] = [
  { valor: 'mes', label: 'Mês todo' },
  { valor: 'primeira', label: '1ª quinzena' },
  { valor: 'segunda', label: '2ª quinzena' },
];

const chipBase = cn(
  'inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-sm font-medium',
  'transition-[background-color,color,border-color] duration-[var(--duration-fast)] ease-glass',
  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
);

function chipClasses(ativo: boolean): string {
  return cn(
    chipBase,
    ativo
      ? 'border-transparent bg-accent-soft text-accent-strong'
      : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
  );
}

export type FiltrosGastosProps = {
  categorias: Categoria[];
  /** id da categoria ativa, ou null para "Todas". */
  categoriaSelecionada: string | null;
  onCategoria: (id: string | null) => void;
  periodo: Periodo;
  onPeriodo: (p: Periodo) => void;
};

export function FiltrosGastos({
  categorias,
  categoriaSelecionada,
  onCategoria,
  periodo,
  onPeriodo,
}: FiltrosGastosProps) {
  return (
    <div className="flex flex-col gap-3">
      {/* Período (segmented) */}
      <div
        role="group"
        aria-label="Filtrar por período"
        className="flex w-full gap-1 rounded-pill border border-border-glass bg-surface p-1 backdrop-blur-xl sm:w-auto sm:self-start"
      >
        {PERIODOS.map((p) => {
          const ativo = periodo === p.valor;
          return (
            <button
              key={p.valor}
              type="button"
              aria-pressed={ativo}
              onClick={() => onPeriodo(p.valor)}
              className={cn(
                'flex-1 whitespace-nowrap rounded-pill px-3 py-1.5 text-sm font-medium sm:flex-none',
                'transition-colors duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                ativo
                  ? 'bg-accent-strong text-accent-contrast shadow-glass-sm'
                  : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Categorias (chips) */}
      <div
        role="group"
        aria-label="Filtrar por categoria"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        <button
          type="button"
          aria-pressed={categoriaSelecionada === null}
          onClick={() => onCategoria(null)}
          className={chipClasses(categoriaSelecionada === null)}
        >
          Todas
        </button>
        {categorias.map((c) => {
          const ativo = categoriaSelecionada === c.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={ativo}
              onClick={() => onCategoria(ativo ? null : c.id)}
              className={chipClasses(ativo)}
            >
              <Icone nome={c.icone} size={16} />
              {c.nome}
            </button>
          );
        })}
      </div>
    </div>
  );
}
