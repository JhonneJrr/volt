import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useOrcadoVersusRealizado, useSetores } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloOrcamento } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { nomeDoMesDe, useBaseDoBloco } from './usoDoBloco';
import { VistaOrcamento } from './vistas/VistaOrcamento';

/** Orçamento (spec §6.11): `orcado_versus_realizado`; o bloco só monta com `ver_orcamento`. */
export function CorpoOrcamento({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { competencia, periodo } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();
  const setores = useSetores(espacoId);
  const { def, destino } = useBaseDoBloco('orcamento');
  const consulta = useOrcadoVersusRealizado(competencia);
  const estado = estadoDaFonte(consulta);
  const nomeDoMes = nomeDoMesDe(periodo.rotulo);
  const modelo = useMemo(() => (consulta.data ? modeloOrcamento(consulta.data, nomeDoMes) : null), [consulta.data, nomeDoMes]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'orcamento', modelo };
  const nomeDoSetor = (id: string | null): string =>
    id === null ? 'Sem setor' : ((setores.data ?? []).find((s) => s.id === id)?.nome ?? 'Setor removido');
  return (
    <BlocoDoPainel
      bloco="orcamento"
      titulo={def.titulo}
      rotulo={def.rotulo}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaOrcamento
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => void consulta.refetch()}
        nomeDoSetor={nomeDoSetor}
      />
    </BlocoDoPainel>
  );
}
