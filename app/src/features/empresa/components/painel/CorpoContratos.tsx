import { useMemo } from 'react';
import { useHojeDoEspaco, useResumoDeContratos } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { MarcaDeHoje } from '../terminal/MarcaDeHoje';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloContratos } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaContratos } from './vistas/VistaContratos';

/** Contratos (spec §6.7): de hoje — a chave não leva competência (`MODULOS_SEM_COMPETENCIA`). */
export function CorpoContratos({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { ano, mes } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('contratos');
  const consulta = useResumoDeContratos();
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloContratos(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'contratos', modelo };
  const diaDeHoje = consulta.data?.hoje ?? hoje;
  return (
    <BlocoDoPainel
      bloco="contratos"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.contratos}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      marcaDeHoje={diaDeHoje ? <MarcaDeHoje hoje={diaDeHoje} mesAtivo={{ ano, mes }} soSeDestacada /> : undefined}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaContratos estado={estado} modelo={modelo} destino={destino} recolhido={recolhido} aoTentarDeNovo={() => void consulta.refetch()} />
    </BlocoDoPainel>
  );
}
