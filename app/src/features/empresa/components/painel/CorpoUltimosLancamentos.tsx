import { useMemo } from 'react';
import { useTotaisDoPainel, useUltimosLancamentos } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import { subtituloDaFita } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloLancamentos } from './modelosDosBlocos';
import { chaveDoBloco, combinarEstados, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { nomeDoMesDe, useBaseDoBloco } from './usoDoBloco';
import { VistaLancamentos } from './vistas/VistaLancamentos';

/**
 * Últimos lançamentos (spec §6.11): consulta própria, 40 linhas, ordenada
 * no BANCO (`criado_em desc, id desc`) — nunca o recorte de uma lista que o
 * PostgREST cortou em 1.000. A quantidade do mês vem de `totais_do_painel`
 * (a mesma chave do bloco 1) — uma consulta INDEPENDENTE da fita, por isso
 * `combinarEstados` (molde de `CorpoOrcamento`): sem os totais, o pronto
 * espera, e um erro em qualquer uma das duas mostra o erro do bloco.
 */
export function CorpoUltimosLancamentos({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { competencia, periodo } = useMesAtivo();
  const { def, destino } = useBaseDoBloco('lancamentos');
  const consulta = useUltimosLancamentos(periodo.dataInicio, periodo.dataFim);
  const totais = useTotaisDoPainel(competencia);
  const estado = combinarEstados(estadoDaFonte(consulta), estadoDaFonte(totais));
  const nomeDoMes = nomeDoMesDe(periodo.rotulo);
  const modelo = useMemo(
    () => (estado.estado === 'pronto' && consulta.data ? modeloLancamentos(consulta.data, totais.data?.mes.quantidade ?? null, nomeDoMes) : null),
    [estado.estado, consulta.data, totais.data, nomeDoMes],
  );
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'lancamentos', modelo };
  return (
    <BlocoDoPainel
      bloco="lancamentos"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={subtituloDaFita(nomeDoMes)}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaLancamentos
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => {
          void consulta.refetch();
          void totais.refetch();
        }}
      />
    </BlocoDoPainel>
  );
}
