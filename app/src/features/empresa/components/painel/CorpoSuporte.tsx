import { useMemo } from 'react';
import { useHojeDoEspaco, useResumoDeSuporte } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { MarcaDeHoje } from '../terminal/MarcaDeHoje';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloSuporte } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaSuporte } from './vistas/VistaSuporte';

/** Suporte (spec §6.9): "2 estourados" no bloco e na faixa saem da mesma resposta (§5.4). */
export function CorpoSuporte({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { ano, mes, competencia } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('suporte');
  const consulta = useResumoDeSuporte(competencia);
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloSuporte(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'suporte', modelo };
  const diaDeHoje = consulta.data?.hoje ?? hoje;
  return (
    <BlocoDoPainel
      bloco="suporte"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.suporte}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaSuporte
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => void consulta.refetch()}
        marcaDeHoje={diaDeHoje ? <MarcaDeHoje hoje={diaDeHoje} mesAtivo={{ ano, mes }} soSeDestacada /> : null}
      />
    </BlocoDoPainel>
  );
}
