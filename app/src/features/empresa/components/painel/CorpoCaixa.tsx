import { useMemo } from 'react';
import { useHojeDoEspaco, useResumoDeContas } from '../../../../lib/hooks';
import { useMesAtivo } from '../../mesAtivoContexto';
import { MarcaDeHoje } from '../terminal/MarcaDeHoje';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO, fimDoMesDdMm } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { modeloCaixa } from './modelosDosBlocos';
import { chaveDoBloco, estadoDaFonte, resumoDoBloco } from './resumosDoPainel';
import type { DadosDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaCaixa } from './vistas/VistaCaixa';

/** Caixa (spec §6.3): `resumo_de_contas` — a MESMA chave que a faixa Hoje usa para Contas (§5.4). */
export function CorpoCaixa({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { ano, mes } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('caixa');
  const consulta = useResumoDeContas();
  const estado = estadoDaFonte(consulta);
  const modelo = useMemo(() => (consulta.data ? modeloCaixa(consulta.data) : null), [consulta.data]);
  const dados: DadosDoBloco | null = modelo === null ? null : { bloco: 'caixa', modelo };
  const diaDeHoje = consulta.data?.hoje ?? hoje;
  return (
    <BlocoDoPainel
      bloco="caixa"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.caixa}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco(estado, dados)}
      chave={dados === null ? null : chaveDoBloco(dados)}
      marcaDeHoje={diaDeHoje ? <MarcaDeHoje hoje={diaDeHoje} mesAtivo={{ ano, mes }} soSeDestacada /> : undefined}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaCaixa
        estado={estado}
        modelo={modelo}
        destino={destino}
        recolhido={recolhido}
        aoTentarDeNovo={() => void consulta.refetch()}
        hoje={diaDeHoje}
        fimDoMes={diaDeHoje ? fimDoMesDdMm(Number(diaDeHoje.slice(0, 4)), Number(diaDeHoje.slice(5, 7))) : undefined}
      />
    </BlocoDoPainel>
  );
}
