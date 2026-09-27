/** @jsxImportSource react */
import { useRef } from 'react';
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { MOLA, PASSO_DA_CASCATA_MS } from '../../../../lib/movimento';

export type TomDaBarra = 'acento' | 'positivo' | 'negativo' | 'alerta' | 'neutro';

const CLASSE_DO_TOM: Readonly<Record<TomDaBarra, string>> = {
  acento: 'bg-accent',
  positivo: 'bg-positive',
  negativo: 'bg-negative',
  alerta: 'bg-alerta',
  neutro: 'bg-text-muted',
};

/**
 * Uma barra do Painel (spec §8.3; D9): ocupa o espaço inteiro e a ESCALA leva
 * ao valor — `scaleX`/`scaleY`, nunca `width`/`height`. Aparece na primeira
 * vez que entra na tela, em cascata pelo `indice`; troca de dado interpola a
 * escala. Movimento reduzido: o `MotionConfig` do provedor põe no valor final.
 */
export function BarraAnimada({
  eixo,
  fracao,
  indice,
  tom,
  destacada = false,
  origem = 'inicio',
}: {
  eixo: 'x' | 'y';
  fracao: number;
  indice: number;
  tom: TomDaBarra;
  destacada?: boolean;
  origem?: 'inicio' | 'fim';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const apareceu = useApareceu(ref);
  const escala = apareceu ? Math.max(0, Math.min(1, fracao)) : 0;
  const origemCss =
    eixo === 'x' ? (origem === 'inicio' ? 'left center' : 'right center') : origem === 'inicio' ? 'center bottom' : 'center top';
  return (
    <m.div
      ref={ref}
      aria-hidden="true"
      data-fracao={fracao.toFixed(4)}
      className={cn('h-full w-full rounded-[2px]', CLASSE_DO_TOM[tom], destacada ? 'opacity-100' : 'opacity-80')}
      style={{ transformOrigin: origemCss }}
      initial={eixo === 'x' ? { scaleX: 0 } : { scaleY: 0 }}
      animate={eixo === 'x' ? { scaleX: escala } : { scaleY: escala }}
      transition={{ ...MOLA, delay: (indice * PASSO_DA_CASCATA_MS) / 1000 }}
    />
  );
}
