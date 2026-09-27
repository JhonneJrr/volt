/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useRef } from 'react';
import { EsqueletoDeTexto, NumeroVivo } from '../../../../../components/ui';
import { useAtrasoDaFrente } from '../frenteDoTempo';
import type { NumeroChave } from '../modelosDosBlocos';
import { corDoFlash } from '../polaridade';
import type { Metrica } from '../polaridade';

/**
 * Um número de linha de razão (spec §8.3): rola quando muda, pisca na cor do
 * bom/ruim, e — se SEGUE O MÊS — atualiza quando a frente do tempo passa por
 * ele. Número de hoje: `segueOMes = false`, a frente o atravessa sem mexer
 * (§6.0a). `numero = null` → esqueleto (nunca "R$ 0,00").
 */
export function ValorVivo({
  numero,
  metrica,
  segueOMes,
  dinheiro = true,
  testId,
  className,
}: {
  numero: NumeroChave | null;
  metrica: Metrica;
  segueOMes: boolean;
  dinheiro?: boolean;
  testId?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const atraso = useAtrasoDaFrente(ref, segueOMes);
  if (numero === null) return <EsqueletoDeTexto largura="9ch" />;
  return (
    <span ref={ref} data-segue-o-mes={segueOMes || undefined} className={className}>
      <NumeroVivo
        valor={numero.valor}
        formatar={() => numero.texto}
        dinheiro={dinheiro}
        tomDoFlash={(a, b) => corDoFlash(metrica, a, b)}
        atrasoMs={atraso}
        testId={testId}
      />
    </span>
  );
}
