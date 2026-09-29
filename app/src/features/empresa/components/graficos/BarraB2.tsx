/** @jsxImportSource react */
import { useRef } from 'react';
import { m } from 'motion/react';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';

/**
 * O preenchimento de uma barra do B2 (`.barra > i`, `proposta-B2.html:503-504`):
 * um `<i>` filho direto do trilho `.barra`, do tamanho inteiro, que a ESCALA
 * (`scaleX`) leva ao valor -- nunca `width`. Aparece na primeira vez que entra
 * na tela, em cascata pelo `indice`; troca de dado interpola a escala. A cor
 * vem do CSS do trilho (o funil pinta por posição, o orçamento por `acima`).
 * `origem="centro"`: o funil, que cresce do meio.
 */
export function BarraB2({
  fracao,
  indice,
  origem = 'inicio',
  classe,
}: {
  fracao: number;
  indice: number;
  origem?: 'inicio' | 'centro';
  classe?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const apareceu = useApareceu(ref);
  const menos = useMenosMovimento();
  const entrada = entradaDaCascata(menos, indice * PASSO_DA_CASCATA_MS);
  const escala = apareceu || menos ? Math.max(0, Math.min(1, fracao)) : 0;
  return (
    <m.i
      ref={ref}
      aria-hidden="true"
      data-fracao={fracao.toFixed(4)}
      className={classe}
      style={{ transformOrigin: origem === 'centro' ? '50% 50%' : '0 50%' }}
      initial={entrada.pularEntrada ? false : { scaleX: 0 }}
      animate={{ scaleX: escala }}
      transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
    />
  );
}
