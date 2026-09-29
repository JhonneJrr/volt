import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useMeuVinculo, useSetores, useTotaisDoPainel } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloResultado } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco, rotuloDoSetor } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaResultado } from './vistas/VistaResultado';

/**
 * Resultado (spec §6.4): a MESMA `useTotaisDoPainel(competencia)` do bloco 1 —
 * mesma chave, uma chamada; o gasto por setor vem dentro dela (`por_setor`),
 * nunca de `gasto_por_setor` direto (a fumaça cobra: zero chamadas). Os NOMES
 * dos setores usam `rotuloDoSetor` (Task 17 revisão round 2, achado 1): com
 * `useSetores` em erro e cache velho, um id que a lista velha não tem vira
 * "Setor desconhecido", nunca "Setor removido" fabricado.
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
  const nomeDoSetor = (id: string | null): string => rotuloDoSetor(id, setores.data, setores.isError);
  return (
    <BlocoDoPainel
      bloco="resultado"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.resultado}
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
