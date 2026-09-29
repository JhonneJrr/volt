import { useMemo } from 'react';
import { useResumoDeVendas } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloVendas } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaVendas } from './vistas/VistaVendas';

/** Vendas (spec §6.6). */
export function CorpoVendas({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { competencia } = useMesAtivo();
  const { def, destino } = useBaseDoBloco('vendas');
  const consulta = useResumoDeVendas(competencia);
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloVendas(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'vendas', modelo };
  return (
    <BlocoDoPainel
      bloco="vendas"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.vendas}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaVendas estado={estado} modelo={modelo} destino={destino} recolhido={recolhido} aoTentarDeNovo={() => void consulta.refetch()} />
    </BlocoDoPainel>
  );
}
