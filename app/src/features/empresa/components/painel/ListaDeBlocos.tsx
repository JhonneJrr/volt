import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { m } from 'motion/react';
import { MOLA } from '../../../../lib/movimento';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { CorpoCaixa } from './CorpoCaixa';
import { CorpoComercial } from './CorpoComercial';
import { CorpoConsultor } from './CorpoConsultor';
import { CorpoContratos } from './CorpoContratos';
import { CorpoFaturamento } from './CorpoFaturamento';
import { CorpoOrcamento } from './CorpoOrcamento';
import { CorpoResultado } from './CorpoResultado';
import { CorpoResultadoCaixa } from './CorpoResultadoCaixa';
import { CorpoSuporte } from './CorpoSuporte';
import { CorpoUltimosLancamentos } from './CorpoUltimosLancamentos';
import { CorpoVendas } from './CorpoVendas';
import type { IdDoBloco } from './registroDeBlocos';

const CORPOS: Readonly<Record<Exclude<IdDoBloco, 'resultado_caixa'>, ComponentType<PropsDeBloco>>> = {
  caixa: CorpoCaixa,
  resultado: CorpoResultado,
  comercial: CorpoComercial,
  vendas: CorpoVendas,
  contratos: CorpoContratos,
  faturamento: CorpoFaturamento,
  suporte: CorpoSuporte,
  orcamento: CorpoOrcamento,
  consultor: CorpoConsultor,
  lancamentos: CorpoUltimosLancamentos,
};

/**
 * A lista de blocos (spec §5.1, §5.5): a ordem efetiva, com a reordenação
 * em FLIP (`layout`, `MOLA`) e a chegada em cascata. Bloco fora de `visiveis`
 * NÃO MONTA — sem verbo (D3) ou escondido por preferência.
 */
export function ListaDeBlocos({
  visiveis,
  recolhidos,
  aoAlternar,
  mostrarLancar,
  controlesDe,
  envolver,
}: {
  visiveis: readonly IdDoBloco[];
  recolhidos: ReadonlySet<string>;
  aoAlternar: (id: IdDoBloco) => void;
  mostrarLancar: boolean;
  controlesDe?: (id: IdDoBloco) => ReactNode;
  /** O envoltório do modo Personalizar (Task 21): a alça e os movimentos por bloco. */
  envolver?: (id: IdDoBloco, indice: number, conteudo: ReactNode) => ReactNode;
}) {
  return (
    <div data-lista-de-blocos className="flex flex-col gap-6">
      {visiveis.map((id, i) => {
        const comum: PropsDeBloco = {
          recolhido: recolhidos.has(id),
          aoAlternar: () => aoAlternar(id),
          controles: controlesDe?.(id),
          indiceDeChegada: i,
          totalNaChegada: visiveis.length,
        };
        return (
          <m.div key={id} layout transition={MOLA} data-item-da-lista={id}>
            {(() => {
              const conteudo =
                id === 'resultado_caixa' ? <CorpoResultadoCaixa {...comum} mostrarLancar={mostrarLancar} /> : createElement(CORPOS[id], comum);
              return envolver ? envolver(id, i, conteudo) : conteudo;
            })()}
          </m.div>
        );
      })}
    </div>
  );
}
