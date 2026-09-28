/** @jsxImportSource react */
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { posicaoNaRegua } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * A régua de 90 dias (spec §6.7; `6.4`, `9.3`): hoje à esquerda, 90 dias à
 * direita, um marcador por contrato a vencer; entram do mais próximo ao mais
 * distante. A posição é fixa (não anima); o que anima é a chegada (opacidade).
 */
export function ReguaDe90Dias({
  contratos,
  destinoNoToque = null,
}: {
  contratos: readonly { id: string; rotulo: string; data_fim: string; dias: number }[];
  destinoNoToque?: string | null;
}) {
  const nomes = contratos.map((k) => `${k.rotulo}: vence em ${k.data_fim}, em ${k.dias} ${k.dias === 1 ? 'dia' : 'dias'}`);
  const menos = useMenosMovimento();
  return (
    <ListaNavegavel rotulo="Contratos a vencer em 90 dias" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <div data-grafico="regua-90-dias" className="flex flex-col gap-1">
          <div className="relative h-6">
            <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-border-glass-strong" />
            {contratos.map((k, i) => {
              const pos = posicaoNaRegua(k.dias);
              const entrada = entradaDaCascata(menos, i * PASSO_DA_CASCATA_MS);
              return (
                <m.span
                  key={k.id}
                  aria-hidden="true"
                  data-posicao={pos.toFixed(4)}
                  className={cn(
                    'absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-alerta transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                    ativo === i ? 'scale-150' : ativo !== null ? 'scale-75' : '',
                  )}
                  style={{ left: `${pos * 100}%` }}
                  initial={entrada.pularEntrada ? false : { opacity: 0 }}
                  whileInView={{ opacity: ativo === null || ativo === i ? 1 : 0.4 }}
                  viewport={{ once: true }}
                  transition={{ delay: entrada.atrasoMs / 1000 }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                />
              );
            })}
          </div>
          <div className="num font-dado flex justify-between text-[10px] text-text-muted">
            <span>hoje</span>
            <span>90 dias</span>
          </div>
        </div>
      )}
    </ListaNavegavel>
  );
}
