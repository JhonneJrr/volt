/** @jsxImportSource react */
import { useRef } from 'react';
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';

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
 * escala.
 *
 * ONDA FINAL (achado do Codex): `MotionConfig` sozinho NÃO zera o atraso da
 * cascata com movimento reduzido -- só corta a transição de transform
 * (`scaleX`/`scaleY`). Sem `entradaDaCascata`, a barra ficava em escala 0
 * pelo atraso inteiro antes de saltar pro valor final. Ver o comentário de
 * `entradaDaCascata`, `lib/movimento.ts`.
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
  const menos = useMenosMovimento();
  const entrada = entradaDaCascata(menos, indice * PASSO_DA_CASCATA_MS);
  const escala = apareceu ? Math.max(0, Math.min(1, fracao)) : 0;
  const origemCss =
    eixo === 'x' ? (origem === 'inicio' ? 'left center' : 'right center') : origem === 'inicio' ? 'center bottom' : 'center top';
  const inicial = eixo === 'x' ? { scaleX: 0 } : { scaleY: 0 };
  return (
    <m.div
      ref={ref}
      aria-hidden="true"
      data-fracao={fracao.toFixed(4)}
      className={cn('h-full w-full rounded-[2px]', CLASSE_DO_TOM[tom], destacada ? 'opacity-100' : 'opacity-80')}
      style={{ transformOrigin: origemCss }}
      initial={entrada.pularEntrada ? false : inicial}
      animate={eixo === 'x' ? { scaleX: escala } : { scaleY: escala }}
      transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
    />
  );
}
