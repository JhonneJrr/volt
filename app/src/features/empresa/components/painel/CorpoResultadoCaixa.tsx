import { useMemo } from 'react';
import { useTotaisDoPainel } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloResultadoCaixa } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaResultadoCaixa } from './vistas/VistaResultadoCaixa';

/** Bloco 1 (spec §6.2): lê `totais_do_painel` — a MESMA consulta do bloco Resultado (§5.7). */
export function CorpoResultadoCaixa({
  recolhido,
  aoAlternar,
  controles,
  indiceDeChegada,
  totalNaChegada,
  mostrarLancar,
}: PropsDeBloco & { mostrarLancar: boolean }) {
  const { competencia, periodo } = useMesAtivo();
  const { def, destino } = useBaseDoBloco('resultado_caixa');
  const consulta = useTotaisDoPainel(competencia);
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloResultadoCaixa(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'resultado_caixa', modelo };
  return (
    <BlocoDoPainel
      bloco="resultado_caixa"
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
      <VistaResultadoCaixa
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => void consulta.refetch()}
        rotuloDoMes={periodo.rotulo}
        mostrarLancar={mostrarLancar}
      />
    </BlocoDoPainel>
  );
}
