/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro, plural } from '../formatacaoDoPainel';
import type { ModeloVendas } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/** Vendas (`5.1`, `5.3`, `5.6`; spec §6.6). Segue o mês. */
export function VistaVendas({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloVendas>) {
  return (
    <EstadoDoCorpo estado={estado} area="Vendas" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.aprovado.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo={m === null ? 'aprovado no mês' : `aprovado no mês · ${plural(m.aprovado.quantidade, 'pedido', 'pedidos')}`}
        destino={destino}
        metrica="valor_aprovado"
        idDaChave={idDaChave('vendas')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-vendas-aprovado"
      />
      {m?.variacoes.valor ? <LinhaDeVariacao {...m.variacoes.valor} /> : null}
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Pedidos aprovados"
          valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : <span data-segue-o-mes>{formatarInteiro(m.aprovado.quantidade)}</span>}
          variacao={m?.variacoes.quantidade ? <LinhaDeVariacao {...m.variacoes.quantidade} /> : undefined}
        />
        <LinhaDeRazao
          indice="b"
          rotulo="Ticket médio"
          valor={
            m === null ? (
              <EsqueletoDeTexto largura="8ch" />
            ) : m.ticket === null ? (
              <span data-testid="painel-vendas-ticket" data-segue-o-mes>—</span>
            ) : (
              <ValorVivo numero={m.ticket} metrica="ticket_medio" segueOMes testId="painel-vendas-ticket" />
            )
          }
          variacao={m?.variacoes.ticket ? <LinhaDeVariacao {...m.variacoes.ticket} /> : undefined}
        />
        <LinhaDeRazao
          indice="c"
          rotulo="Comissões apuradas"
          valor={<ValorVivo numero={m?.comissoes ?? null} metrica="comissoes" segueOMes />}
          variacao={m?.variacoes.comissoes ? <LinhaDeVariacao {...m.variacoes.comissoes} /> : undefined}
        />
      </div>
    </EstadoDoCorpo>
  );
}
