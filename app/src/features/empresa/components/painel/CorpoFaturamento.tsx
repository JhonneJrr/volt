import { useMemo } from 'react';
import { useHojeDoEspaco, useResumoDeFaturamento } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { MarcaDeHoje } from '../terminal/MarcaDeHoje';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloFaturamento } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { nomeDoMesDe, useBaseDoBloco } from './usoDoBloco';
import { VistaFaturamento } from './vistas/VistaFaturamento';

/** Faturamento (spec §6.8): a MESMA chave que a faixa Hoje usa — bloco e faixa da mesma resposta (§5.4). */
export function CorpoFaturamento({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { ano, mes, competencia, periodo, ehMesCorrente } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('faturamento');
  const consulta = useResumoDeFaturamento(competencia);
  const estado = estadoDaFonte(consulta);
  const nomeDoMes = nomeDoMesDe(periodo.rotulo);
  const modelo = useMemo(
    () => (consulta.data ? modeloFaturamento(consulta.data, { ehMesCorrente, nomeDoMes }) : null),
    [consulta.data, ehMesCorrente, nomeDoMes],
  );
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'faturamento', modelo };
  const diaDeHoje = consulta.data?.hoje ?? hoje;
  return (
    <BlocoDoPainel
      bloco="faturamento"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.faturamento}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaFaturamento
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
