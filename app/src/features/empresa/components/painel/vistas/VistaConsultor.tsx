/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { IcUr } from '../iconesB2';
import { diaMes } from '../formatacaoDoPainel';
import { realcarNumeros } from '../modelosDosBlocos';
import { FRASE_PADRAO_DO_CONSULTOR } from '../resumosDoPainel';

/**
 * Consultor (`1.5`; spec §6.11, §8.4; D11) -- como hoje, `useInsightProativo`.
 * A linha de console do B2 (canvas `Claro-5-Consultor-e-Ultimos.dc.html`,
 * `<div class="cons">`; CSS `proposta-B2.html:575-580`): o carimbo `[26/09] ›`, a
 * frase com os números realçados e a ação `PERGUNTAR SOBRE ISSO ↗`; mais o
 * segundo destino do Painel atual, a leitura do mês (só com `ver_dre_analises`).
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
    <div className="cons">
      <span className="cons-prompt">{hoje !== null ? `[${diaMes(hoje)}] ›` : '›'}</span>
      <p className="cons-txt">
        {realcarNumeros(frase).map((p, i) =>
          p.numero ? (
            <b key={i} data-numero="true">
              {p.texto}
            </b>
          ) : (
            <span key={i}>{p.texto}</span>
          ),
        )}
      </p>
      <span className="flex flex-col items-end gap-2">
        {destino !== null ? (
          <Link to={destino} className="cons-acao">
            {texto !== null ? 'Perguntar sobre isso' : 'Abrir o Consultor'} <IcUr />
          </Link>
        ) : null}
        {destinoDaLeitura !== null ? (
          <Link to={destinoDaLeitura} className="cons-acao" style={{ color: 'var(--text-secondary)' }}>
            Ver a leitura do mês <IcUr />
          </Link>
        ) : null}
      </span>
    </div>
  );
}
