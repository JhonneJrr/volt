/** @jsxImportSource react */
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { cn } from '../../../../components/ui';
import { plural } from '../painel/formatacaoDoPainel';
import type { SegmentoDeSla } from '../painel/modelosDosBlocos';
import { BarraAnimada } from './BarraAnimada';
import type { TomDaBarra } from './BarraAnimada';
import { atrasoDoPulso, fracoesDaPilha } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

const TOM: Readonly<Record<SegmentoDeSla, TomDaBarra>> = {
  estourado: 'negativo',
  em_risco: 'alerta',
  no_prazo: 'positivo',
  pausado: 'neutro',
};

/**
 * Os abertos por situação de SLA (spec §6.9; `8.2`): uma pilha, segmento a
 * segmento; o "aguardando cliente" é o quarto segmento, neutro (D25). O
 * segmento "em risco" pulsa EM FASE com o item do Hoje — só quando há risco.
 */
export function PilhaDeSla({
  segmentos,
  total,
  destinoNoToque = null,
}: {
  segmentos: readonly { id: SegmentoDeSla; rotulo: string; quantidade: number }[];
  total: number;
  destinoNoToque?: string | null;
}) {
  const menos = useMenosMovimento();
  if (total === 0) return <p className="text-sm text-text-secondary">Nenhum chamado aberto.</p>;
  const fracoes = fracoesDaPilha(segmentos.map((s) => s.quantidade));
  const nomes = segmentos.map((s) => `${s.rotulo}: ${plural(s.quantidade, 'chamado', 'chamados')}`);
  return (
    <ListaNavegavel rotulo="Chamados abertos por situação de SLA" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <div className="flex flex-col gap-2">
          <div
            className={cn(
              'flex h-3 origin-center gap-0.5 overflow-hidden rounded-[2px] transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
              ativo !== null ? 'scale-y-125' : '',
            )}
          >
            {segmentos.map((s, i) =>
              s.quantidade === 0 ? null : (
                <span
                  key={s.id}
                  data-segmento={s.id}
                  data-pulso={s.id === 'em_risco' && !menos ? 'em_risco' : undefined}
                  className={cn(
                    'h-full',
                    s.id === 'em_risco' && !menos ? 'animate-[pulso-led_2s_ease-in-out_infinite] motion-reduce:animate-none' : '',
                  )}
                  style={{
                    flexGrow: fracoes[i],
                    animationDelay: s.id === 'em_risco' ? `${atrasoDoPulso(Date.now())}ms` : undefined,
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                >
                  <BarraAnimada eixo="x" fracao={1} indice={i} tom={TOM[s.id]} destacada={ativo === i} />
                </span>
              ),
            )}
          </div>
          <ul className="num font-dado flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-secondary">
            {segmentos.map((s) => (
              <li key={s.id}>
                {s.rotulo} <span className="text-text-primary">{s.quantidade}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ListaNavegavel>
  );
}
