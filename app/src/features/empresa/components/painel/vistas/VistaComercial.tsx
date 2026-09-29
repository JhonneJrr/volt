/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { FunilDoPainel } from '../../graficos/FunilDoPainel';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarPercentual, plural } from '../formatacaoDoPainel';
import type { ModeloComercial } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Comercial (`4.2`, `4.7`; spec §6.5) -- MISTO (§6.0a): em aberto e funil são
 * de hoje (a marca fica no cabeçalho, sem variação); ganhos e taxa seguem o
 * mês. Porte do canvas `Claro-3-Comercial-Vendas-Contratos.dc.html` (bloco
 * "Comercial"; CSS `proposta-B2.html:383-404,511-524`): (a) em aberto, (b) ganhos
 * no mês, (c) taxa de ganho e (d) o funil por estágio.
 */
export function VistaComercial({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  marcaDeHoje,
}: PropsDeVista<ModeloComercial> & { marcaDeHoje: ReactNode }) {
  return (
    <EstadoDoCorpo estado={estado} area="o Comercial" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cabeca">
        <NumeroLider
          valor={m?.emAberto.valor ?? 0}
          formatar={formatarCentavos}
          dinheiro
          indice="a"
          rotulo="Em aberto no funil"
          destino={destino}
          metrica="funil_em_aberto"
          idDaChave={idDaChave('comercial')}
          mostrarChave={!recolhido}
          segueOMes={false}
          carregando={m === null}
          testId="painel-comercial-em-aberto"
        >
          {m === null ? null : (
            <span className="kpi-nota">
              <span className="desl">
                {plural(m.emAberto.quantidade, 'oportunidade', 'oportunidades')} em {plural(m.funil.length, 'estágio', 'estágios')} {marcaDeHoje}
              </span>
            </span>
          )}
        </NumeroLider>
        <div className="razao">
          <LinhaDeRazao
            indice="b"
            rotulo="Ganhos no mês"
            classe="v-pos"
            antes={m === null ? undefined : plural(m.ganhos.quantidade, 'negócio', 'negócios')}
            valor={<ValorVivo numero={m?.ganhos.valor ?? null} metrica="ganhos_no_mes" segueOMes testId="painel-comercial-ganhos" />}
            variacao={m?.variacoes.ganhos ? <LinhaDeVariacao {...m.variacoes.ganhos} curta /> : undefined}
          />
          <LinhaDeRazao
            indice="c"
            rotulo="Taxa de ganho"
            antes={m === null || m.taxa === null ? undefined : `${m.ganhos.quantidade} de ${m.ganhos.quantidade + m.perdidos}`}
            valor={m === null ? <EsqueletoDeTexto largura="5ch" /> : <span data-segue-o-mes>{formatarPercentual(m.taxa)}</span>}
            variacao={m?.variacoes.taxa ? <LinhaDeVariacao {...m.variacoes.taxa} curta /> : undefined}
          />
        </div>
      </div>
      <SecRot indice="d" topo>
        Funil por estágio · qtd. e valor
      </SecRot>
      {m === null ? (
        <div aria-hidden="true" className="h-20 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <FunilDoPainel funil={m.funil} vazio={m.funilVazio} destinoNoToque={destino} />
      )}
    </EstadoDoCorpo>
  );
}
