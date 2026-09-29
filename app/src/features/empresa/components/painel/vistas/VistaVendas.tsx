/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { m as motion } from 'motion/react';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { useMenosMovimento } from '../../../../../components/ui/useMenosMovimento';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro, formatarPercentual, plural } from '../formatacaoDoPainel';
import type { ModeloVendas } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Vendas (`5.1`, `5.3`, `5.6`; spec §6.6). Segue o mês. Porte do canvas
 * `Claro-3-Comercial-Vendas-Contratos.dc.html` (bloco "Vendas"; CSS
 * `proposta-B2.html:383-404,525-526`): (a) pedidos aprovados com a nota "9
 * pedidos · 9 em agosto", (b) ticket médio, (c) comissões e (d) um quadrado por
 * pedido aprovado, que estouram um a um.
 */
export function VistaVendas({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloVendas>) {
  const menos = useMenosMovimento();
  const pedidos = m?.aprovado.quantidade ?? 0;
  //  A alíquota efetiva da comissão (B2: "5%"): comissões / valor aprovado -- derivada, nunca digitada.
  const aliquota = m !== null && m.aprovado.valor > 0 ? m.comissoes.valor / m.aprovado.valor : null;
  return (
    <EstadoDoCorpo estado={estado} area="Vendas" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cabeca">
        <NumeroLider
          valor={m?.aprovado.valor ?? 0}
          formatar={formatarCentavos}
          dinheiro
          indice="a"
          rotulo="Pedidos aprovados"
          destino={destino}
          metrica="valor_aprovado"
          idDaChave={idDaChave('vendas')}
          mostrarChave={!recolhido}
          segueOMes
          carregando={m === null}
          testId="painel-vendas-aprovado"
        >
          {m?.variacoes.valor ? (
            <span className="kpi-vr">
              <LinhaDeVariacao {...m.variacoes.valor} />
            </span>
          ) : null}
          {m === null ? null : (
            <span className="kpi-nota" data-testid="painel-vendas-pedidos">
              <span className="desl">
                {plural(m.aprovado.quantidade, 'pedido', 'pedidos')}
                {m.anterior ? ` · ${formatarInteiro(m.anterior.quantidade)} em ${m.anterior.mes}` : ''}
              </span>
            </span>
          )}
        </NumeroLider>
        <div className="razao">
          <LinhaDeRazao
            indice="b"
            rotulo="Ticket médio"
            valor={
              m === null ? (
                <EsqueletoDeTexto largura="8ch" />
              ) : m.ticket === null ? (
                <span data-testid="painel-vendas-ticket" data-segue-o-mes>
                  —
                </span>
              ) : (
                <ValorVivo numero={m.ticket} metrica="ticket_medio" segueOMes testId="painel-vendas-ticket" />
              )
            }
            variacao={m?.variacoes.ticket ? <LinhaDeVariacao {...m.variacoes.ticket} curta /> : undefined}
          />
          <LinhaDeRazao
            indice="c"
            rotulo="Comissões do mês"
            antes={aliquota === null ? undefined : formatarPercentual(aliquota).replace(',0%', '%')}
            valor={<ValorVivo numero={m?.comissoes ?? null} metrica="comissoes" segueOMes />}
          />
        </div>
      </div>
      <SecRot indice="d" topo>
        1 quadro = 1 pedido aprovado
      </SecRot>
      <div className="unid" data-testid="painel-vendas-quadros">
        {Array.from({ length: pedidos }, (_, i) => (
          <motion.i
            key={i}
            aria-hidden="true"
            initial={menos ? false : { scale: 0 }}
            whileInView={{ scale: 1 }}
            viewport={{ once: true }}
            transition={{ type: 'spring', stiffness: 260, damping: 16, delay: menos ? 0 : 0.12 + i * 0.045 }}
          />
        ))}
      </div>
    </EstadoDoCorpo>
  );
}
