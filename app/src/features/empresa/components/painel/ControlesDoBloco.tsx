/** @jsxImportSource react */
import type { ButtonHTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, EyeOff, GripVertical } from 'lucide-react';
import { cn } from '../../../../components/ui';

const CLASSE =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none';

/**
 * Os controles de um bloco no modo Personalizar (spec §5.5, §8.6): a alça
 * (o único ponto que ativa o arrasto por ponteiro), Mover para cima/baixo
 * (o caminho que não exige aprender o gesto) e Esconder.
 */
export function ControlesDoBloco({
  titulo,
  primeiro,
  ultimo,
  aoSubir,
  aoDescer,
  aoEsconder,
  propsDaAlca,
  refDaAlca,
}: {
  titulo: string;
  primeiro: boolean;
  ultimo: boolean;
  aoSubir: () => void;
  aoDescer: () => void;
  aoEsconder: () => void;
  propsDaAlca?: ButtonHTMLAttributes<HTMLButtonElement>;
  refDaAlca?: (el: HTMLButtonElement | null) => void;
}) {
  return (
    <div role="group" aria-label={`Controles do bloco ${titulo}`} data-controles-do-bloco className="flex items-center gap-1">
      <button type="button" ref={refDaAlca} aria-label={`Arrastar ${titulo}`} className={cn(CLASSE, 'cursor-grab touch-none')} {...propsDaAlca}>
        <GripVertical size={16} aria-hidden />
      </button>
      <button type="button" aria-label={`Mover ${titulo} para cima`} disabled={primeiro} onClick={aoSubir} className={CLASSE}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" aria-label={`Mover ${titulo} para baixo`} disabled={ultimo} onClick={aoDescer} className={CLASSE}>
        <ArrowDown size={16} aria-hidden />
      </button>
      <button type="button" aria-label={`Esconder ${titulo}`} onClick={aoEsconder} className={CLASSE}>
        <EyeOff size={16} aria-hidden />
      </button>
    </div>
  );
}
