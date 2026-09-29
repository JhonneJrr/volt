/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { ReguaDe90Dias } from '../../graficos/ReguaDe90Dias';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro } from '../formatacaoDoPainel';
import type { ModeloContratos } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/** O prazo de aviso do B2: contrato que vence em até 30 dias (`c.dias <= 30`). */
const DIAS_DE_AVISO = 30;

/**
 * Contratos (`6.2`, `6.4`, `9.3`; spec §6.7) -- o bloco inteiro é DE HOJE
 * (marca no cabeçalho, sem variação, D27). Cobrança única fora da receita
 * recorrente (D26). Porte do canvas `Claro-3-Comercial-Vendas-Contratos.dc.html`
 * (bloco "Contratos"; CSS `proposta-B2.html:383-404,528-545`): (a) receita
 * recorrente mensal, (b) vigentes, (c) a vencer em 90 dias com o dinheiro em
 * jogo e (d) a régua de 90 dias com a faixa de aviso.
 */
export function VistaContratos({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloContratos>) {
  const proximo = m === null ? null : ([...m.aVencer.contratos].sort((a, b) => a.dias - b.dias)[0] ?? null);
  const noAviso = m === null ? 0 : m.aVencer.contratos.filter((k) => k.dias <= DIAS_DE_AVISO).length;
  return (
    <EstadoDoCorpo estado={estado} area="Contratos" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cabeca">
        <NumeroLider
          valor={m?.recorrente.valor ?? 0}
          formatar={formatarCentavos}
          dinheiro
          indice="a"
          tom="pos"
          rotulo="Receita recorrente mensal"
          destino={destino}
          metrica="receita_recorrente"
          idDaChave={idDaChave('contratos')}
          mostrarChave={!recolhido}
          segueOMes={false}
          carregando={m === null}
          testId="painel-contratos-recorrente"
        />
        <div className="razao">
          <LinhaDeRazao
            indice="b"
            rotulo="Vigentes"
            valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.vigentes)}
          />
          <LinhaDeRazao
            indice="c"
            rotulo="A vencer em 90 dias"
            classe="v-ale"
            valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.aVencer.quantidade)}
            nota={
              m === null
                ? undefined
                : `${formatarCentavos(m.aVencer.recorrente.valor)}/mês em jogo · ${noAviso} no prazo de aviso`
            }
          />
        </div>
      </div>
      <SecRot indice="d" topo>
        Régua de 90 dias
      </SecRot>
      {m === null ? (
        <div aria-hidden="true" className="h-10 rounded-glass-sm bg-surface-sunken" />
      ) : m.aVencer.contratos.length === 0 ? (
        <p className="nota">Nenhum contrato vence nos próximos 90 dias.</p>
      ) : (
        <>
          <ReguaDe90Dias contratos={m.aVencer.contratos} destinoNoToque={destino} />
          {proximo !== null ? (
            <p className="nota">
              <span className="desl">
                próximo: <b>{proximo.rotulo}</b> em {proximo.dias} {proximo.dias === 1 ? 'dia' : 'dias'}
              </span>
            </p>
          ) : null}
        </>
      )}
    </EstadoDoCorpo>
  );
}
