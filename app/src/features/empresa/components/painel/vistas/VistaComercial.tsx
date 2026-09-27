/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { FunilDoPainel } from '../../graficos/FunilDoPainel';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarPercentual, plural } from '../formatacaoDoPainel';
import type { ModeloComercial } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Comercial (`4.2`, `4.7`; spec §6.5) — MISTO (§6.0a): em aberto e funil são
 * de hoje (marca `HOJE`, sem variação); ganhos e taxa seguem o mês.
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
      <div className="flex flex-wrap items-start justify-between gap-2">
        <NumeroLider
          valor={m?.emAberto.valor ?? 0}
          formatar={formatarCentavos}
          dinheiro
          rotulo={m === null ? 'em aberto no funil' : `em aberto no funil · ${plural(m.emAberto.quantidade, 'oportunidade', 'oportunidades')}`}
          destino={destino}
          metrica="funil_em_aberto"
          idDaChave={idDaChave('comercial')}
          mostrarChave={!recolhido}
          segueOMes={false}
          carregando={m === null}
          testId="painel-comercial-em-aberto"
        />
        {marcaDeHoje}
      </div>
      {m === null ? (
        <div aria-hidden="true" className="h-20 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <FunilDoPainel funil={m.funil} vazio={m.funilVazio} destinoNoToque={destino} />
      )}
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Ganhos no mês"
          valor={<ValorVivo numero={m?.ganhos.valor ?? null} metrica="ganhos_no_mes" segueOMes testId="painel-comercial-ganhos" />}
          variacao={m?.variacoes.ganhos ? <LinhaDeVariacao {...m.variacoes.ganhos} /> : undefined}
        />
        <LinhaDeRazao
          indice="b"
          rotulo="Taxa de ganho"
          valor={m === null ? <EsqueletoDeTexto largura="5ch" /> : <span data-segue-o-mes>{formatarPercentual(m.taxa)}</span>}
          variacao={m?.variacoes.taxa ? <LinhaDeVariacao {...m.variacoes.taxa} /> : undefined}
        />
      </div>
    </EstadoDoCorpo>
  );
}
