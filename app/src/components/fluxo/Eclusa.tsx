import { useEffect, useRef, useState } from 'react';
import { formatBRL } from '../../lib/format';
import { classificarOrcamento } from '../../lib/orcamento';
import { cn } from '../ui/utils';

export type EclusaProps = {
  label: string;
  gasto: number;
  limite: number;
  /** Cor da categoria (hex). Opcional — mesmo default de BarraProgressoOrcamento. */
  cor?: string;
  className?: string;
};

/**
 * A Eclusa: a barra de progresso de orçamento vestida como canaleta com água.
 *
 * Mesmos DADOS e mesma semântica de `BarraProgressoOrcamento` (inclusive o
 * `role="progressbar"` e o `aria-valuetext`) — só a pele muda. Gasto e limite
 * continuam ESCRITOS na tela, não só no `aria-valuetext`: a regra do projeto é
 * que nada de informação existente seja removido.
 *
 * A água enche uma vez, quando a eclusa entra na tela.
 */
export function Eclusa({
  label,
  gasto,
  limite,
  cor = 'var(--color-accent)',
  className,
}: EclusaProps) {
  const { temLimite, razao, excedeu, quaseNoLimite, percentualUsado, restante, excedente } =
    classificarOrcamento(gasto, limite);
  const [encheu, definirEncheu] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const alvo = raiz.current;
    if (!alvo) return;
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada.isIntersecting) {
          definirEncheu(true);
          observador.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observador.observe(alvo);
    return () => observador.disconnect();
  }, []);

  const corAgua = excedeu
    ? 'var(--agua-excedida)'
    : quaseNoLimite
      ? 'var(--agua-alerta)'
      : cor;
  const valueText = temLimite
    ? `${formatBRL(gasto)} de ${formatBRL(limite)} (${percentualUsado}%${
        excedeu ? ', excedido' : quaseNoLimite ? ', quase no limite' : ''
      })`
    : `${formatBRL(gasto)} gasto, sem limite definido`;

  return (
    <div
      ref={raiz}
      className={cn(
        'relative h-16 overflow-hidden rounded-glass-sm border border-border-glass bg-surface',
        className,
      )}
    >
      {/*
        O `role="progressbar"` vive AQUI, na área da água — não na raiz.
        Progressbar tem "Children Presentational: True" no ARIA: se ficasse na
        raiz, o rótulo e os números escritos logo abaixo (irmãos deste bloco)
        virariam texto inalcançável para leitor de tela, que só ouviria o
        `aria-valuetext`. Este WRAPPER (não a água em si) carrega o role: ele
        ocupa a canaleta inteira (`inset-0`, tamanho estável), então continua
        com bounding box não-vazio mesmo antes da água encher (que começa em
        0% de largura até o `IntersectionObserver` disparar) — um progressbar
        de largura zero seria invisível para leitor de tela e para teste
        automatizado. A água em si (o gradiente que anima) é puramente
        decorativa dentro dele.
      */}
      <div
        role="progressbar"
        aria-label={`Orçamento de ${label}`}
        aria-valuenow={percentualUsado}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={valueText}
        className="absolute inset-0"
      >
        <div
          aria-hidden
          className="absolute inset-y-0 left-0 transition-[width] duration-[1200ms] ease-glass motion-reduce:transition-none"
          style={{
            width: encheu ? `${Math.min(razao, 1) * 100}%` : '0%',
            background: `linear-gradient(90deg, var(--color-accent-soft), ${corAgua})`,
          }}
        />
      </div>
      <div className="relative z-[2] flex h-full items-center justify-between gap-2 px-3">
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-bold text-text-primary">{label}</span>
          {/* Gasto e limite continuam visíveis — mesma informação da barra antiga. */}
          <span className="truncate font-display text-[0.68rem] tabular-nums text-text-secondary">
            {temLimite ? `${formatBRL(gasto)} de ${formatBRL(limite)}` : formatBRL(gasto)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-display text-[0.8rem] font-bold tabular-nums leading-tight text-text-primary">
            {!temLimite ? '—' : excedeu ? formatBRL(excedente) : formatBRL(restante)}
          </span>
          {/* O estado vem SEMPRE escrito — a cor da água não informa sozinha. */}
          <span
            className={cn(
              'text-[0.6rem] font-bold',
              excedeu ? 'text-negative' : quaseNoLimite ? 'text-text-primary' : 'text-text-muted',
            )}
          >
            {!temLimite
              ? 'SEM LIMITE DEFINIDO'
              : excedeu
                ? `ESTOUROU · ${percentualUsado}%`
                : quaseNoLimite
                  ? `QUASE NO LIMITE · ${percentualUsado}%`
                  : `RESTAM · ${percentualUsado}% USADO`}
          </span>
        </span>
      </div>
    </div>
  );
}
