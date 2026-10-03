/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { paths } from '../../../../../routes/paths';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { RioFluxo } from '../../graficos/RioFluxo';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarCompacto } from '../formatacaoDoPainel';
import type { ModeloResultadoCaixa } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

const CLASSE_LINK_ACAO =
  'inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Bloco 1 -- Resultado e caixa do mês (`12.5`, `2.5`; spec §6.2), o hero. Porte
 * do canvas `Claro-2-Resultado-e-caixa.dc.html` (`<div class="hero">`, CSS
 * `proposta-B2.html:415-428`): à esquerda o saldo (a) e as razões (b) entradas,
 * (c) saídas, (d) previsto do fim do mês e (e) o acumulado do ano; à direita a
 * legenda e o rio grande. Tudo aqui SEGUE O MÊS ativo (§6.0a).
 */
export function VistaResultadoCaixa({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  mostrarLancar,
  verContas,
  ateRotulo,
  fimDoMes,
}: PropsDeVista<ModeloResultadoCaixa> & {
  /** Ficou por compatibilidade: o rotulo do B2 e "Saldo do mes" (o mes mora no cabecalho da pagina). */
  rotuloDoMes?: string;
  mostrarLancar: boolean;
  verContas: boolean;
  ateRotulo?: string;
  /** `30/09`: o fim do mês ativo, para "… a pagar até 30/09". */
  fimDoMes?: string;
}) {
  // `destino` é o link do número-líder, que só existe com `ver_dre_analises`
  // (o `moduloDoDestino` deste bloco, §5.3) -- o MESMO verbo que o rio e o
  // acumulado do ano exigem (spec §6.2, TotaisDoPainel §6.2: `ano`/`serie`
  // "exige ver_dre_analises"). Reaproveitado aqui para as duas partes
  // reservarem esqueleto no carregando exatamente quando o vínculo os
  // alcança -- e não aparecerem em NENHUM dos dois estados sem o verbo
  // (fix round 1, achado do revisor).
  const verDreAnalises = destino !== null;
  return (
    <EstadoDoCorpo estado={estado} area="o resultado e o caixa do mês" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="hero">
        <div className="hero-kpis">
          <NumeroLider
            valor={m?.lider.valor ?? 0}
            formatar={formatarCentavos}
            dinheiro
            variante="hero"
            indice="a"
            tom={m !== null && m.lider.valor < 0 ? 'neg' : 'pos'}
            rotulo={m?.liderEhPrevisto ? 'Previsto do mês' : 'Saldo do mês'}
            destino={destino}
            metrica="saldo_do_mes"
            idDaChave={idDaChave('resultado_caixa')}
            mostrarChave={!recolhido}
            segueOMes
            carregando={m === null}
            testId="painel-saldo-mes"
          >
            {m?.variacoes.saldo ? (
              <span className="kpi-vr">
                <LinhaDeVariacao {...m.variacoes.saldo} />
              </span>
            ) : null}
          </NumeroLider>
          <div className="razao">
            <LinhaDeRazao
              indice="b"
              rotulo="Entradas"
              classe="v-pos"
              valor={<ValorVivo numero={m?.entradas ?? null} metrica="entradas_do_mes" segueOMes testId="painel-entradas-mes" />}
              variacao={m?.variacoes.entradas ? <LinhaDeVariacao {...m.variacoes.entradas} curta /> : undefined}
            />
            <LinhaDeRazao
              indice="c"
              rotulo="Saídas"
              classe="v-neg"
              valor={<ValorVivo numero={m?.saidas ?? null} metrica="saidas_do_mes" segueOMes testId="painel-saidas-mes" />}
              variacao={m?.variacoes.saidas ? <LinhaDeVariacao {...m.variacoes.saidas} curta /> : undefined}
            />
            {verContas && (m === null || m.projecao !== null) ? (
              <LinhaDeRazao
                indice="d"
                rotulo="Previsto no fim do mês"
                testId="painel-previsto"
                valor={<ValorVivo numero={m?.projecao?.saldoProjetado ?? null} metrica="saldo_projetado" segueOMes />}
                nota={
                  m?.projecao
                    ? `+${formatarCompacto(m.projecao.a_receber_cent / 100)} a receber · −${formatarCompacto(m.projecao.a_pagar_cent / 100)} a pagar${fimDoMes ? ` até ${fimDoMes}` : ''}`
                    : undefined
                }
              />
            ) : null}
            {verDreAnalises && (m === null || m.ano !== null) ? (
              <LinhaDeRazao
                indice="e"
                rotulo={m?.ano?.rotulo ?? 'Acumulado no ano'}
                testId="painel-acumulado-ano"
                valor={<ValorVivo numero={m?.ano?.saldo ?? null} metrica="acumulado_do_ano" segueOMes testId="painel-acumulado-ano-saldo" />}
                nota={m?.ano ? `entradas ${formatarCompacto(m.ano.receita_cent / 100)} · saídas ${formatarCompacto(m.ano.despesa_cent / 100)}` : undefined}
              />
            ) : null}
          </div>
          {mostrarLancar ? (
            <Link to={paths.empresaLancamentos} className={CLASSE_LINK_ACAO}>
              Lançar
            </Link>
          ) : null}
        </div>

        {!verDreAnalises ? null : m === null ? (
          <div aria-hidden="true" data-segue-o-mes className="hero-rio">
            <div className="rio" style={{ background: 'var(--sunken)', borderRadius: 4 }} />
          </div>
        ) : m.serie === null ? null : m.semMovimento ? (
          <p className="flex items-center gap-2 self-center text-sm text-text-secondary">
            Nenhum lançamento nestes seis meses.
            {mostrarLancar ? (
              <Link to={paths.empresaLancamentos} className={CLASSE_LINK_ACAO}>
                Lançar
              </Link>
            ) : null}
          </p>
        ) : (
          <div data-segue-o-mes className="hero-rio">
            <div className="rio-leg">
              <span>
                <i className="lg lg-e" />
                Entradas
              </span>
              <span>
                <i className="lg lg-s" />
                Saídas
              </span>
              <span>
                <i className="lg lg-n" />
                Saldo do mês
              </span>
              <span>
                <i className="lg lg-p" />
                Previsto
              </span>
            </div>
            <RioFluxo serie={m.serie} projecao={m.projecaoDoRio} pausado={recolhido} destinoNoToque={destino} ate={ateRotulo} />
          </div>
        )}
      </div>
    </EstadoDoCorpo>
  );
}
