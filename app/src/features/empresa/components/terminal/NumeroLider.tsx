/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { EsqueletoDeTexto, NumeroVivo, cn } from '../../../../components/ui';
import { MOLA_FIRME } from '../../../../lib/movimento';
import { corDoFlash } from '../painel/polaridade';
import type { Metrica } from '../painel/polaridade';
import { useAtrasoDaFrente } from '../painel/frenteDoTempo';

/**
 * O número-líder do bloco (spec §5.3, §8.4): número grande com faixa de
 * acento. É o ATALHO para a fila — link para o módulo quando o cargo vê o
 * destino (Omie, §4) —, e o número-chave que VIAJA para o resumo ao recolher
 * (`layoutId`, §5.6): recolhido, o lugar fica reservado (`invisible`) e o
 * número voa para a linha de resumo.
 */
export function NumeroLider({
  valor,
  formatar,
  dinheiro = false,
  rotulo,
  destino,
  metrica,
  idDaChave,
  mostrarChave,
  segueOMes,
  carregando = false,
  testId,
}: {
  valor: number;
  formatar: (v: number) => string;
  dinheiro?: boolean;
  rotulo: string;
  destino: string | null;
  metrica: Metrica;
  idDaChave: string;
  mostrarChave: boolean;
  segueOMes: boolean;
  carregando?: boolean;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const atraso = useAtrasoDaFrente(ref, segueOMes);
  const numero = carregando ? (
    <EsqueletoDeTexto largura="9ch" className="h-[1em]" />
  ) : (
    <NumeroVivo
      valor={valor}
      formatar={formatar}
      dinheiro={dinheiro}
      tomDoFlash={(a, b) => corDoFlash(metrica, a, b)}
      atrasoMs={atraso}
      testId={testId}
    />
  );
  const conteudo =
    destino !== null && !carregando ? (
      <Link
        to={destino}
        className="inline-flex min-h-11 items-center rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {numero}
      </Link>
    ) : (
      numero
    );
  return (
    <div ref={ref} data-segue-o-mes={segueOMes || undefined} className="flex flex-col gap-1">
      <div className="flex items-stretch gap-3">
        <span aria-hidden="true" className="w-1 shrink-0 rounded-full bg-accent" />
        {mostrarChave ? (
          <m.span layoutId={idDaChave} transition={MOLA_FIRME} className="num font-numero text-4xl font-bold leading-tight text-text-primary">
            {conteudo}
          </m.span>
        ) : (
          <span aria-hidden="true" className={cn('num font-numero text-4xl font-bold leading-tight', 'invisible')}>
            {formatar(valor)}
          </span>
        )}
      </div>
      <span className="text-xs text-text-secondary">{rotulo}</span>
    </div>
  );
}
