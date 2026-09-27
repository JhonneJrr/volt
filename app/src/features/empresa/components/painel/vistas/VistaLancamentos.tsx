/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { paths } from '../../../../../routes/paths';
import { FitaCaixa } from '../../graficos/FitaCaixa';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro } from '../formatacaoDoPainel';
import type { ModeloLancamentos } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/** Últimos lançamentos (`13.1`; spec §6.11): a fita do mês ativo, de uma consulta própria de 40 linhas. */
export function VistaLancamentos({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloLancamentos>) {
  if (m !== null && m.ultimo === null) {
    return (
      <EstadoDoCorpo estado={estado} area="os lançamentos" aoTentarDeNovo={aoTentarDeNovo}>
        <p data-segue-o-mes className="flex items-center gap-2 text-sm text-text-secondary">
          Nenhum lançamento em {m.nomeDoMes}.
          <Link
            to={paths.empresaLancamentos}
            className="inline-flex min-h-11 items-center rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Lançar
          </Link>
        </p>
      </EstadoDoCorpo>
    );
  }
  return (
    <EstadoDoCorpo estado={estado} area="os lançamentos" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.ultimo?.valor.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo={m?.ultimo ? `último lançamento · ${m.ultimo.descricao}` : 'último lançamento'}
        destino={destino}
        metrica="ultimo_lancamento"
        idDaChave={idDaChave('lancamentos')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-ultimo-lancamento"
      />
      {m?.quantidadeNoMes !== null && m !== null ? (
        <LinhaDeRazao indice="a" rotulo="Lançamentos no mês" valor={<span data-segue-o-mes>{formatarInteiro(m.quantidadeNoMes ?? 0)}</span>} />
      ) : null}
      {m === null ? <EsqueletoDeTexto largura="100%" /> : <FitaCaixa itens={m.itens} pausado={recolhido} />}
    </EstadoDoCorpo>
  );
}
