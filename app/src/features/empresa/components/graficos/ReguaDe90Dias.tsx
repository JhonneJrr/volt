/** @jsxImportSource react */
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { posicaoNaRegua } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * A régua de 90 dias (B2, canvas `Claro-3` Contratos "(d) Régua de 90 dias"; CSS
 * `proposta-B2.html:528-545`; spec §6.7; `6.4`, `9.3`): hoje à esquerda, 90 dias
 * à direita, a faixa AVISO nos primeiros 30, os ticks 30/60/90 e um losango por
 * contrato a vencer (âmbar dentro do aviso, roxo fora); entram do mais próximo
 * ao mais distante. A posição é fixa (não anima); o que anima é a chegada.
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
        <div data-grafico="regua-90-dias" className={cn('r90', ativo !== null && 'mirando')}>
          <div className="r90-aviso">
            <span>aviso</span>
          </div>
          <div className="r90-trilho" />
          <span className="r90-tick" style={{ left: 0 }}>
            hoje
          </span>
          <span className="r90-tick" style={{ left: '33.333%' }}>
            30
          </span>
          <span className="r90-tick" style={{ left: '66.666%' }}>
            60
          </span>
          <span className="r90-tick" style={{ left: '100%' }}>
            90 dias
          </span>
          <div className="r90-mk">
            {contratos.map((k, i) => {
              const pos = posicaoNaRegua(k.dias);
              const entrada = entradaDaCascata(menos, i * PASSO_DA_CASCATA_MS);
              return (
                <m.div
                  key={k.id}
                  aria-hidden="true"
                  data-posicao={pos.toFixed(4)}
                  className={cn('cmk', k.dias <= 30 && 'aviso', ativo === i && 'foco')}
                  style={{ transform: `translateX(${(Math.max(-0.12, Math.min(1.12, pos)) * 100).toFixed(2)}%)`, pointerEvents: 'auto' }}
                  initial={entrada.pularEntrada ? false : { opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: entrada.atrasoMs / 1000 }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                >
                  <b />
                </m.div>
              );
            })}
          </div>
        </div>
      )}
    </ListaNavegavel>
  );
}
