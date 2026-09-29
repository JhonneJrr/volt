/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import type { TomDoFlash } from '../../../../lib/movimento';

const CLASSE: Readonly<Record<TomDoFlash, string>> = {
  positivo: 'bom',
  negativo: 'ruim',
  neutro: 'neu',
};

/**
 * A variação "vs mês anterior" (B2, `.vr` -- canvas `Claro-2` etc.; CSS
 * `proposta-B2.html:335-347`; spec §6.1): triângulo, o percentual (ou p.p., ou
 * o texto da inversão de sinal) e O RECORTE NO RÓTULO -- `▲ +3,1% · 1–26/09 vs
 * 1–26/08`. A cor sai da polaridade (despesa que sobe = vermelho, D9). Nas
 * linhas de razão o B2 põe só triângulo e percentual (`curta`), para não
 * repetir o aviso em todas.
 */
export function LinhaDeVariacao({
  texto,
  direcao,
  tom,
  recorte,
  curta = false,
}: {
  texto: string;
  direcao: 'sobe' | 'desce' | 'igual';
  tom: TomDoFlash | null;
  recorte?: string;
  curta?: boolean;
}) {
  //  Percentual e p.p. vêm sem sinal; "saiu do vermelho" é frase e fica como está.
  const sinal = /^\d/.test(texto) ? (direcao === 'sobe' ? '+' : direcao === 'desce' ? '-' : '') : '';
  return (
    <span data-variacao className={cn('vr', tom === null ? '' : CLASSE[tom], direcao === 'desce' && 'desce', direcao === 'igual' && 'zero')}>
      <span className="vr-tri" aria-hidden="true">
        <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
          <path d="M5 1.5l4 6H1z" fill="currentColor" />
        </svg>
      </span>
      <span>
        {sinal}
        {texto}
      </span>
      {recorte && !curta ? <span className="vr-vs">{recorte}</span> : null}
    </span>
  );
}
