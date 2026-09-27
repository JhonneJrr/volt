import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useMeuVinculo, useSetores, useTotaisDoPainel } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloResultado } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaResultado } from './vistas/VistaResultado';

/**
 * Resultado (spec §6.4): a MESMA `useTotaisDoPainel(competencia)` do bloco 1 —
 * mesma chave, uma chamada; o gasto por setor vem dentro dela (`por_setor`),
 * nunca de `gasto_por_setor` direto (a fumaça cobra: zero chamadas).
 */
export function CorpoResultado({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { competencia } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();
  const setores = useSetores(espacoId);
  const { vinculo } = useMeuVinculo();
  const { def, destino } = useBaseDoBloco('resultado');
  const consulta = useTotaisDoPainel(competencia);
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloResultado(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'resultado', modelo };
  //  Honestidade do recorte (achado A2): só o escopo `setor` recorta por setor.
  const setorDoRecorte = vinculo !== null && vinculo.escopo === 'setor' ? vinculo.setorNome : null;
  const nomeDoSetor = (id: string | null): string => {
    if (id === null) return 'Sem setor';
    if (setores.isPending) return 'Carregando…';
    return (setores.data ?? []).find((s) => s.id === id)?.nome ?? 'Setor removido';
  };
  return (
    <BlocoDoPainel
      bloco="resultado"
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
      <VistaResultado
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => void consulta.refetch()}
        nomeDoSetor={nomeDoSetor}
        setorDoRecorte={setorDoRecorte}
      />
    </BlocoDoPainel>
  );
}
