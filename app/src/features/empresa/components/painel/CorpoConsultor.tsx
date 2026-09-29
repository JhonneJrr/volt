import { useHojeDoEspaco } from '../../../../lib/hooks';
import { useInsightProativo } from '../../../consultor/useInsightProativo';
import { useMesAtivo } from '../../mesAtivoContexto';
import { MarcaDeHoje } from '../terminal/MarcaDeHoje';
import { BlocoDoPainel } from './BlocoDoPainel';
import { SUBTITULO_DO_BLOCO } from './subtitulosDoPainel';
import type { PropsDeBloco } from './blocoDoPainelTipos';
import { FRASE_PADRAO_DO_CONSULTOR, resumoDoBloco } from './resumosDoPainel';
import { useBaseDoBloco } from './usoDoBloco';
import { VistaConsultor } from './vistas/VistaConsultor';

/** Consultor (spec §6.11; D11): como hoje. Sem chave que viaje (o insight é texto, §14.2). */
export function CorpoConsultor({ recolhido, aoAlternar, controles, indiceDeChegada, totalNaChegada }: PropsDeBloco) {
  const { ano, mes } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { def, destino } = useBaseDoBloco('consultor');
  //  "Ver a leitura do mês" vai para Análises: o mesmo destino (e o mesmo verbo) do bloco 1.
  const { destino: destinoDaLeitura } = useBaseDoBloco('resultado_caixa');
  const { insight } = useInsightProativo();
  const texto = insight?.texto ?? null;
  return (
    <BlocoDoPainel
      bloco="consultor"
      titulo={def.titulo}
      rotulo={def.rotulo}
      subtitulo={SUBTITULO_DO_BLOCO.consultor}
      destino={destino}
      recolhido={recolhido}
      aoAlternar={aoAlternar}
      resumo={resumoDoBloco({ estado: 'pronto' }, { bloco: 'consultor', texto: texto ?? FRASE_PADRAO_DO_CONSULTOR })}
      chave={null}
      marcaDeHoje={hoje ? <MarcaDeHoje hoje={hoje} mesAtivo={{ ano, mes }} soSeDestacada /> : undefined}
      controles={controles}
      indiceDeChegada={indiceDeChegada}
      totalNaChegada={totalNaChegada}
    >
      <VistaConsultor texto={texto} hoje={hoje} destino={destino} destinoDaLeitura={destinoDaLeitura} />
    </BlocoDoPainel>
  );
}
