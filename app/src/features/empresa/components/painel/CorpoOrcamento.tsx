import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useOrcadoVersusRealizado, useSetores } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloOrcamento } from './modelosDosBlocos';
import { chaveDoBloco, combinarEstados, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { nomeDoMesDe, useBaseDoBloco } from './usoDoBloco';
import { VistaOrcamento } from './vistas/VistaOrcamento';

/**
 * Orçamento (spec §6.11): `orcado_versus_realizado`; o bloco só monta com
 * `ver_orcamento`. Os NOMES dos centros vêm de `useSetores` -- uma consulta
 * INDEPENDENTE da do orçamento. `combinarEstados` (revisão round 1, Codex):
 * enquanto os setores ainda não chegaram, o `modelo` fica `null` (o bloco
 * segue no esqueleto, nunca com "Setor removido" fabricado num id que só
 * ainda não foi buscado); se `useSetores` erra, o bloco mostra ERRO (não um
 * rótulo inventado); "Setor removido" só sai quando os setores CHEGARAM e o
 * id genuinamente não está na lista.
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
  // So chamado com `m !== null` (VistaOrcamento) -- e o modelo so existe com
  // os setores PRONTOS, então `setores.data` aqui é sempre a lista real.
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
        aoTentarDeNovo={() => {
          void consulta.refetch();
          void setores.refetch();
        }}
        nomeDoSetor={nomeDoSetor}
      />
    </BlocoDoPainel>
  );
}
