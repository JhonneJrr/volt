/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { diaMes } from '../formatacaoDoPainel';
import { realcarNumeros } from '../modelosDosBlocos';
import { FRASE_PADRAO_DO_CONSULTOR } from '../resumosDoPainel';

const CLASSE_LINK =
  'inline-flex min-h-11 items-center gap-1.5 rounded-pill px-3.5 text-xs font-medium transition-colors duration-[var(--duration-fast)] ease-glass focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Consultor (`1.5`; spec §6.11, §8.4; D11) — como hoje, `useInsightProativo`.
 * A linha de console da B2 com os números realçados, e os dois destinos do
 * Painel atual: o chat e a leitura do mês (esta só com `ver_dre_analises`).
 */
export function VistaConsultor({
  texto,
  hoje,
  destino,
  destinoDaLeitura,
}: {
  texto: string | null;
  hoje: string | null;
  destino: string | null;
  destinoDaLeitura: string | null;
}) {
  const frase = texto ?? FRASE_PADRAO_DO_CONSULTOR;
  return (
    <div className="flex flex-col gap-4">
      <p className="num font-dado flex gap-2 text-sm leading-relaxed text-text-secondary">
        <Sparkles aria-hidden size={16} className="mt-0.5 shrink-0 text-accent-strong" />
        <span>
          {hoje !== null ? <span className="text-text-muted">[{diaMes(hoje)}] › </span> : null}
          {realcarNumeros(frase).map((p, i) =>
            p.numero ? (
              <strong key={i} data-numero="true" className="font-semibold text-accent-strong">
                {p.texto}
              </strong>
            ) : (
              <span key={i}>{p.texto}</span>
            ),
          )}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {destino !== null ? (
          <Link to={destino} className={`${CLASSE_LINK} bg-accent-soft text-accent-strong hover:brightness-105`}>
            {texto !== null ? 'Perguntar sobre isso' : 'Abrir o Consultor'}
          </Link>
        ) : null}
        {destinoDaLeitura !== null ? (
          <Link to={destinoDaLeitura} className={`${CLASSE_LINK} border border-border-glass text-text-secondary hover:bg-surface-hover`}>
            Ver a leitura do mês
          </Link>
        ) : null}
      </div>
    </div>
  );
}
