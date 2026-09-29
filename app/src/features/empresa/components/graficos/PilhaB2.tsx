/** @jsxImportSource react */
import { useRef } from 'react';
import type { CSSProperties } from 'react';
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { ListaNavegavel } from './ListaNavegavel';

export interface SegmentoDaPilha {
  id: string;
  /** A classe de cor do B2: `sg-prazo`, `sg-risco`, `sg-est`, `sg-fat`, `sg-afat`, `sg-hor`. */
  classe: string;
  rotulo: string;
  /** A fatia (0-1); os segmentos somam 1. */
  fracao: number;
  /** O nome acessível do segmento (o teclado). */
  nome: string;
  /** Pulsa em fase com a faixa Hoje (o "em risco"). */
  pulsa?: boolean;
  fase?: string;
}

/**
 * A pilha segmentada do B2 (canvas `Claro-4`; CSS `proposta-B2.html:546-566`):
 * uma barra de 14 px cujos segmentos são `<i>` de largura inteira que a ESCALA
 * (`scaleX`) leva à fatia -- segmento após segmento, na primeira aparição --, e
 * a legenda com o quadradinho de cada cor. Serve o SLA (Suporte) e a composição
 * do período (Faturamento).
 */
export function PilhaB2({
  segmentos,
  legenda,
  rotulo,
  destinoNoToque = null,
}: {
  segmentos: readonly SegmentoDaPilha[];
  legenda: readonly { classe: string; texto: string; valor?: string }[];
  rotulo: string;
  destinoNoToque?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const apareceu = useApareceu(ref);
  const menos = useMenosMovimento();
  return (
    <ListaNavegavel rotulo={rotulo} nomes={segmentos.map((s) => s.nome)} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => {
        let acumulado = 0;
        return (
        <div ref={ref} className={cn('pilha-w', ativo !== null && 'mirando')}>
          <div className="pilha">
            {segmentos.map((s, i) => {
              const inicio = acumulado;
              acumulado += s.fracao;
              const entrada = entradaDaCascata(menos, i * PASSO_DA_CASCATA_MS * 2);
              return (
                <m.i
                  key={s.id}
                  data-segmento={s.id}
                  data-pulso={s.pulsa ? 'em_risco' : undefined}
                  className={cn(s.classe, ativo === i && 'foco', s.pulsa && 'pulsa')}
                  style={{ transformOrigin: '0 50%', left: `${inicio * 100}%`, width: `${s.fracao * 100}%`, '--fase': s.fase } as CSSProperties}
                  initial={entrada.pularEntrada ? false : { scaleX: 0 }}
                  animate={{ scaleX: apareceu || menos ? 1 : 0 }}
                  transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                />
              );
            })}
          </div>
          <div className="leg">
            {legenda.map((l) => (
              <span key={l.classe + l.texto}>
                <i className={l.classe} />
                {l.texto}
                {l.valor ? <b>{l.valor}</b> : null}
              </span>
            ))}
          </div>
        </div>
        );
      }}
    </ListaNavegavel>
  );
}
