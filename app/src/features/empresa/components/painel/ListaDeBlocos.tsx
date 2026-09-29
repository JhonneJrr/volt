import { createElement } from 'react';
import type { ComponentType, CSSProperties, ReactNode } from 'react';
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
 * A largura de cada bloco no mosaico: `DEF[id].b/g` do B2 (`proposta-B2.html:1950-2266`),
 * em px de um mockup de 1392 px de grade. O B2 foi desenhado para ~1400 px e o app
 * tem ~1137 px úteis em 1440 (shell): em vez de encolher tipografia/padding, a BASE
 * de cada bloco escala com a largura da lista (`--b`, em `cqw`) -- as linhas do
 * mosaico ficam as do B2 em qualquer largura --, e `min` (px) é o piso que o
 * conteúdo do B2 exige: abaixo dele o bloco desce e a linha se completa
 * (`flex-grow`, regra J). `cresce` = o `g` do B2.
 */
const LARGURA_DE_PROJETO = 1392;
const MOSAICO: Readonly<Record<IdDoBloco, { base: number | null; minimo: number; cresce: number }>> = {
  resultado_caixa: { base: null, minimo: 0, cresce: 1 },
  caixa: { base: 620, minimo: 620, cresce: 3 },
  resultado: { base: 420, minimo: 340, cresce: 2 },
  comercial: { base: 480, minimo: 410, cresce: 3 },
  vendas: { base: 300, minimo: 320, cresce: 2 },
  contratos: { base: 360, minimo: 330, cresce: 2 },
  faturamento: { base: 340, minimo: 330, cresce: 2 },
  suporte: { base: 320, minimo: 310, cresce: 2 },
  orcamento: { base: 460, minimo: 420, cresce: 3 },
  consultor: { base: null, minimo: 0, cresce: 1 },
  lancamentos: { base: null, minimo: 0, cresce: 1 },
};

function estiloDoBloco(id: IdDoBloco): CSSProperties {
  const m = MOSAICO[id];
  return {
    '--g': m.cresce,
    '--b': m.base === null ? '100%' : `calc(${m.base} * 100cqw / ${LARGURA_DE_PROJETO})`,
    '--min': `${m.minimo}px`,
  } as CSSProperties;
}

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
    <div data-lista-de-blocos className="grade">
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
              className="bloco"
              style={estiloDoBloco(id)}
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
