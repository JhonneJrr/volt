/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { paths } from '../../../../../routes/paths';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { RioFluxo } from '../../graficos/RioFluxo';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos } from '../formatacaoDoPainel';
import type { ModeloResultadoCaixa } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

const CLASSE_LINK_ACAO =
  'inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Bloco 1 — Resultado e caixa do mês (`12.5`, `2.5`; spec §6.2). Tudo aqui
 * SEGUE O MÊS ativo (§6.0a).
 */
export function VistaResultadoCaixa({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  rotuloDoMes,
  mostrarLancar,
  verContas,
  ateRotulo,
}: PropsDeVista<ModeloResultadoCaixa> & { rotuloDoMes: string; mostrarLancar: boolean; verContas: boolean; ateRotulo?: string }) {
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
      <div className="grid gap-3 @min-[500px]/bloco:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] @min-[500px]/bloco:gap-x-6">
        <div className="flex flex-col gap-4">
          <NumeroLider
            valor={m?.saldo.valor ?? 0}
            formatar={formatarCentavos}
            dinheiro
            rotulo={`Saldo de ${rotuloDoMes}`}
            destino={destino}
            metrica="saldo_do_mes"
            idDaChave={idDaChave('resultado_caixa')}
            mostrarChave={!recolhido}
            segueOMes
            carregando={m === null}
            testId="painel-saldo-mes"
          />
          {m?.variacoes.saldo ? <LinhaDeVariacao {...m.variacoes.saldo} /> : null}
          {verContas && (m === null || m.projecao !== null) ? (
            <p data-testid="painel-projetado" data-segue-o-mes className="font-dado text-xs text-text-secondary">
              projetado p/ fim do mês:{' '}
              {m === null ? (
                <EsqueletoDeTexto largura="7ch" className="align-middle" />
              ) : (
                <span className={m.projecao!.saldoProjetado.valor >= 0 ? 'num font-semibold text-positive' : 'num font-semibold text-negative'}>
                  {m.projecao!.saldoProjetado.texto}
                </span>
              )}
            </p>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <LinhaDeRazao
              indice="a"
              rotulo="Entradas"
              valor={<ValorVivo numero={m?.entradas ?? null} metrica="entradas_do_mes" segueOMes testId="painel-entradas-mes" className="text-positive" />}
              variacao={m?.variacoes.entradas ? <LinhaDeVariacao {...m.variacoes.entradas} /> : undefined}
            />
            <LinhaDeRazao
              indice="b"
              rotulo="Saídas"
              valor={<ValorVivo numero={m?.saidas ?? null} metrica="saidas_do_mes" segueOMes testId="painel-saidas-mes" className="text-negative" />}
              variacao={m?.variacoes.saidas ? <LinhaDeVariacao {...m.variacoes.saidas} /> : undefined}
            />
            {verDreAnalises && (m === null || m.ano !== null) ? (
              <LinhaDeRazao
                indice="c"
                rotulo={m?.ano?.rotulo ?? 'Acumulado no ano'}
                testId="painel-acumulado-ano"
                valor={<ValorVivo numero={m?.ano?.saldo ?? null} metrica="acumulado_do_ano" segueOMes testId="painel-acumulado-ano-saldo" />}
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
          <div aria-hidden="true" data-segue-o-mes className="aspect-[760/300] rounded-glass-sm bg-surface-sunken" />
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
          <div data-segue-o-mes className="min-w-0">
            <RioFluxo serie={m.serie} projecao={m.projecaoDoRio} pausado={recolhido} destinoNoToque={destino} ate={ateRotulo} />
          </div>
        )}
      </div>
    </EstadoDoCorpo>
  );
}
