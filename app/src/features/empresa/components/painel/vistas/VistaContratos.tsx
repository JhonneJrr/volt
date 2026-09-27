/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { ReguaDe90Dias } from '../../graficos/ReguaDe90Dias';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro } from '../formatacaoDoPainel';
import type { ModeloContratos } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Contratos (`6.2`, `6.4`, `9.3`; spec §6.7) — o bloco inteiro é DE HOJE
 * (marca no cabeçalho, sem variação, D27). Cobrança única fora da receita
 * recorrente (D26).
 */
export function VistaContratos({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloContratos>) {
  return (
    <EstadoDoCorpo estado={estado} area="Contratos" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.recorrente.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo="receita recorrente por mês, dos vigentes"
        destino={destino}
        metrica="receita_recorrente"
        idDaChave={idDaChave('contratos')}
        mostrarChave={!recolhido}
        segueOMes={false}
        carregando={m === null}
        testId="painel-contratos-recorrente"
      />
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Vigentes"
          valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.vigentes)}
        />
        <LinhaDeRazao
          indice="b"
          rotulo="A vencer em 90 dias"
          valor={
            m === null ? (
              <EsqueletoDeTexto largura="10ch" />
            ) : (
              `${formatarInteiro(m.aVencer.quantidade)} · ${formatarCentavos(m.aVencer.recorrente.valor)}/mês`
            )
          }
        />
      </div>
      {m === null ? (
        <div aria-hidden="true" className="h-10 rounded-glass-sm bg-surface-sunken" />
      ) : m.aVencer.contratos.length === 0 ? (
        <p className="text-xs text-text-secondary">Nenhum contrato vence nos próximos 90 dias.</p>
      ) : (
        <ReguaDe90Dias contratos={m.aVencer.contratos} destinoNoToque={destino} />
      )}
    </EstadoDoCorpo>
  );
}
