import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useOrcadoVersusRealizado, useSetores } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloOrcamento } from './modelosDosBlocos';
import { chaveDoBloco, combinarEstados, estadoDaFonte, resumoDoBloco, rotuloDoSetor } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { nomeDoMesDe, useBaseDoBloco } from './usoDoBloco';
import { VistaOrcamento } from './vistas/VistaOrcamento';

/**
 * Orçamento (spec §6.11): `orcado_versus_realizado`; o bloco só monta com
 * `ver_orcamento`. Os NOMES dos centros vêm de `useSetores` -- uma consulta
 * INDEPENDENTE da do orçamento. `combinarEstados` (revisão round 1): enquanto
 * os setores ainda não chegaram NEM UMA VEZ, o `modelo` fica `null` (o bloco
 * segue no esqueleto); sem cache nenhum e em erro, o bloco mostra ERRO (não
 * um rótulo inventado). `rotuloDoSetor` (revisão round 2) cobre o resto: com
 * cache VELHO + `useSetores` em erro (o bloco pode estar `pronto` mesmo
 * assim, §9.2/§9.7), um id que a lista velha não tem vira "Setor
 * desconhecido", nunca "Setor removido" -- só a lista CHEGADA e SEM erro pode
 * afirmar que um id foi removido.
 */
export function CorpoOrcamento({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { competencia, periodo } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();
  const setores = useSetores(espacoId);
  const { def, destino } = useBaseDoBloco('orcamento');
  const consulta = useOrcadoVersusRealizado(competencia);
  const estado = combinarEstados(estadoDaFonte(consulta), estadoDaFonte(setores));
  const nomeDoMes = nomeDoMesDe(periodo.rotulo);
  const modelo = useMemo(
    () => (estado.estado === 'pronto' && consulta.data ? modeloOrcamento(consulta.data, nomeDoMes) : null),
    [estado.estado, consulta.data, nomeDoMes],
  );
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'orcamento', modelo };
  const nomeDoSetor = (id: string | null): string => rotuloDoSetor(id, setores.data, setores.isError);
  return (
    <BlocoDoPainel
      bloco="orcamento"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.orcamento}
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
        aoTentarDeNovo={() => {
          void consulta.refetch();
          void setores.refetch();
        }}
        nomeDoSetor={nomeDoSetor}
      />
    </BlocoDoPainel>
  );
}
