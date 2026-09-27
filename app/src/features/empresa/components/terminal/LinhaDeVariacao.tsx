/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import type { TomDoFlash } from '../../../../lib/movimento';

const COR: Readonly<Record<TomDoFlash, string>> = {
  positivo: 'text-positive',
  negativo: 'text-negative',
  neutro: 'text-accent-strong',
};

/**
 * A variação "vs mês anterior" (spec §6.1): o triângulo, o percentual (ou os
 * p.p.) e O RECORTE NO RÓTULO — `▲ 3,1% · 1–26/09 vs 1–26/08`. A cor sai da
 * polaridade (despesa que sobe = vermelho, D9).
 */
export function LinhaDeVariacao({
  texto,
  direcao,
  tom,
  recorte,
}: {
  texto: string;
  direcao: 'sobe' | 'desce' | 'igual';
  tom: TomDoFlash | null;
  recorte?: string;
}) {
  const seta = direcao === 'sobe' ? '▲' : direcao === 'desce' ? '▼' : '•';
  return (
    <span data-variacao className={cn('num font-dado text-[11px]', tom === null ? 'text-text-muted' : COR[tom])}>
      <span aria-hidden="true">{seta} </span>
      {texto}
      {recorte ? <span className="text-text-muted"> · {recorte}</span> : null}
    </span>
  );
}
