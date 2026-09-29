import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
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
import { chaveDeApresentacaoDoBloco } from './personalizar';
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
 * A largura de cada bloco no mosaico (B2, `DEF[id].b/g`): base em px e fator
 * de crescimento do `flex`. Abaixo da base, o bloco ocupa a linha inteira.
 */
const MOSAICO: Readonly<Record<IdDoBloco, { base: string; cresce: number }>> = {
  resultado_caixa: { base: '100%', cresce: 1 },
  caixa: { base: '500px', cresce: 3 },
  resultado: { base: '270px', cresce: 2 },
  comercial: { base: '380px', cresce: 3 },
  vendas: { base: '300px', cresce: 2 },
  contratos: { base: '290px', cresce: 2 },
  faturamento: { base: '340px', cresce: 2 },
  suporte: { base: '250px', cresce: 2 },
  orcamento: { base: '360px', cresce: 3 },
  consultor: { base: '100%', cresce: 1 },
  lancamentos: { base: '100%', cresce: 1 },
};

/**
 * A lista de blocos (spec §5.1, §5.5): a ordem efetiva, com a reordenação
 * em FLIP (`layout`, `MOLA`) e a chegada em cascata. Bloco fora de `visiveis`
 * NÃO MONTA — sem verbo (D3) ou escondido por preferência.
 *
 * Fix round 1 (achado 2, motion D9/§8.3): esconder/trazer de volta usam
 * `AnimatePresence` (presença de saída) e o MESMO `layoutId` da
 * `GavetaDeEscondidos` (`chaveDeApresentacaoDoBloco`) -- o bloco encolhe
 * para dentro da gaveta, e o caminho inverso ao voltar. Com menos
 * movimento, nem o `layoutId` nem o `initial`/`exit` entram: a troca é
 * seca, sem nada armado para reaparecer depois.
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
  const menos = useMenosMovimento();
  return (
    <div data-lista-de-blocos className="flex flex-wrap items-start gap-3">
      <AnimatePresence initial={false}>
        {visiveis.map((id, i) => {
          const comum: PropsDeBloco = {
            recolhido: recolhidos.has(id),
            aoAlternar: () => aoAlternar(id),
            controles: controlesDe?.(id),
            indiceDeChegada: i,
            totalNaChegada: visiveis.length,
          };
          return (
            <m.div
              key={id}
              layout
              layoutId={menos ? undefined : chaveDeApresentacaoDoBloco(id)}
              initial={menos ? false : { opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={menos ? undefined : { opacity: 0, scale: 0.85 }}
              transition={MOLA}
              data-item-da-lista={id}
              className="@container/bloco min-w-0"
              style={{ flex: `${MOSAICO[id].cresce} 1 min(${MOSAICO[id].base}, 100%)` }}
            >
              {(() => {
                const conteudo =
                  id === 'resultado_caixa' ? <CorpoResultadoCaixa {...comum} mostrarLancar={mostrarLancar} /> : createElement(CORPOS[id], comum);
                return envolver ? envolver(id, i, conteudo) : conteudo;
              })()}
            </m.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
