import { useMemo } from 'react';
import { useFluxoDeCaixaDoPainel, useHojeDoEspaco } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { BlocoDoPainel } from './BlocoDoPainel';
import { fimDoMesDdMm, subtituloDoHero } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloResultadoCaixa } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco, usePodeVerModulo } from './usoDoBloco';
import { VistaResultadoCaixa } from './vistas/VistaResultadoCaixa';

/** Bloco 1 (spec §6.2): lê fluxo_de_caixa_do_painel (0074, caixa REALIZADO); o Resultado segue em totais_do_painel. */
export function CorpoResultadoCaixa({
  recolhido,
  aoAlternar,
  controles,
  indiceDeChegada,
  totalNaChegada,
  mostrarLancar,
}: PropsDeBloco & { mostrarLancar: boolean }) {
  const { ano, mes, competencia, periodo } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('resultado_caixa');
  // Fix round 1 (achado do revisor): "Previsto no fim do mês" exige
  // `ver_contas`, um verbo DIFERENTE do destino do bloco (`ver_dre_analises`)
  // -- sabido pelo vínculo, não pela resposta, para o esqueleto reservar a
  // linha certa antes do dado chegar.
  const verContas = usePodeVerModulo('contas');
  const consulta = useFluxoDeCaixaDoPainel(competencia);
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloResultadoCaixa(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'resultado_caixa', modelo };
  return (
    <BlocoDoPainel
      bloco="resultado_caixa"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={subtituloDoHero(hoje, ano, mes, modelo?.projecaoDoRio)}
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
        verContas={verContas}
        fimDoMes={fimDoMesDdMm(ano, mes)}
        ateRotulo={hoje && Number(hoje.slice(0, 4)) === ano && Number(hoje.slice(5, 7)) === mes ? `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}` : undefined}
      />
    </BlocoDoPainel>
  );
}
