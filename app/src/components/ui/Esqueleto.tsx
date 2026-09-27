/** @jsxImportSource react */
// Ver o comentário em `movimento.tsx` (D-P6): sem esta anotação, o `.tsx`
// renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { cn } from './utils';

/**
 * O esqueleto que É o corpo (spec §8.3): o bloco se desenha em `carregando`
 * com A MESMA GRADE do estado pronto — os textos viram `EsqueletoDeTexto` e as
 * alturas mínimas não mudam, então o dado cai no lugar sem a tela pular.
 * `aria-busy` diz "carregando" à tecnologia assistiva.
 */
export function Esqueleto({ carregando, children, className }: { carregando: boolean; children: ReactNode; className?: string }) {
  return (
    <div aria-busy={carregando || undefined} className={cn('transition-opacity duration-[var(--duration-base)] ease-glass', className)}>
      {children}
    </div>
  );
}

/** Um texto que ainda não chegou. O brilho vive MENOS de 1 s (uma passada de 900 ms). */
export function EsqueletoDeTexto({ largura = '8ch', className }: { largura?: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-[0.8em] rounded-[3px] bg-surface-sunken align-middle',
        'motion-safe:animate-[brilho-esqueleto_900ms_ease-out_1]',
        className,
      )}
      style={{ width: largura }}
    />
  );
}
