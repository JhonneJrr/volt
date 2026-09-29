/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { EsqueletoDeTexto, NumeroVivo, cn } from '../../../../components/ui';
import { MOLA_FIRME } from '../../../../lib/movimento';
import { corDoFlash } from '../painel/polaridade';
import type { Metrica } from '../painel/polaridade';
import { useAtrasoDaFrente } from '../painel/frenteDoTempo';

/**
 * A CHAVE do bloco: o número (com o link, quando há destino) que viaja para o
 * resumo ao recolher (`layoutId`, §5.6). Vive no número-líder e, no Caixa, na
 * célula do total da tabela.
 */
export function ChaveDoBloco({
  valor,
  formatar,
  dinheiro = false,
  destino,
  metrica,
  idDaChave,
  mostrarChave,
  segueOMes,
  carregando = false,
  testId,
  classe = 'kpi-val',
}: {
  valor: number;
  formatar: (v: number) => string;
  dinheiro?: boolean;
  destino: string | null;
  metrica: Metrica;
  idDaChave: string;
  mostrarChave: boolean;
  segueOMes: boolean;
  carregando?: boolean;
  testId?: string;
  classe?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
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
      <Link to={destino} className="underline-offset-4 hover:underline">
        {numero}
      </Link>
    ) : (
      numero
    );
  return mostrarChave ? (
    <m.span ref={ref} layoutId={idDaChave} transition={MOLA_FIRME} className={classe}>
      {conteudo}
    </m.span>
  ) : (
    <span ref={ref} aria-hidden="true" className={cn(classe, 'invisible')}>
      {formatar(valor)}
    </span>
  );
}

/**
 * O número-líder do bloco (B2, `.kpi.kpi-lider` / `.kpi-hero` -- canvas
 * `Claro-2..5`; CSS `proposta-B2.html:369-381,419`; spec §5.3, §8.4): rótulo
 * mono indexado, o número grande com a faixa de acento à esquerda (a cor diz
 * o tom: positivo, negativo, acento, alerta), a linha de variação e uma nota.
 * É o ATALHO para a fila -- link para o módulo quando o cargo vê o destino
 * (Omie, §4) --, e o número-chave que VIAJA para o resumo ao recolher
 * (`layoutId`, §5.6): recolhido, o lugar fica reservado (`invisible`) e o
 * número voa para a linha de resumo.
 */
export function NumeroLider({
  valor,
  formatar,
  dinheiro = false,
  rotulo,
  indice = 'a',
  tom = 'acc',
  variante = 'lider',
  destino,
  metrica,
  idDaChave,
  mostrarChave,
  segueOMes,
  carregando = false,
  testId,
  children,
}: {
  valor: number;
  formatar: (v: number) => string;
  dinheiro?: boolean;
  rotulo: string;
  /** A letra do índice: `(a)`. */
  indice?: string;
  /** A cor da faixa de acento (`data-tom` do B2). */
  tom?: 'pos' | 'neg' | 'acc' | 'ale' | 'neu';
  /** `hero`: o número de 42 px do bloco Resultado e caixa. */
  variante?: 'lider' | 'hero';
  destino: string | null;
  metrica: Metrica;
  idDaChave: string;
  mostrarChave: boolean;
  segueOMes: boolean;
  carregando?: boolean;
  testId?: string;
  /** A linha de variação e a nota, sob o número. */
  children?: ReactNode;
}) {
  return (
    <div data-segue-o-mes={segueOMes || undefined} data-tom={tom} className={cn('kpi', variante === 'hero' ? 'kpi-hero' : 'kpi-lider')}>
      <span className="kpi-rot">
        <i>({indice})</i>
        {rotulo}
      </span>
      <ChaveDoBloco
        valor={valor}
        formatar={formatar}
        dinheiro={dinheiro}
        destino={destino}
        metrica={metrica}
        idDaChave={idDaChave}
        mostrarChave={mostrarChave}
        segueOMes={segueOMes}
        carregando={carregando}
        testId={testId}
      />
      {children}
    </div>
  );
}
