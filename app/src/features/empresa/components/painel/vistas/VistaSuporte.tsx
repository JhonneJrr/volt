/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { CSSProperties, ReactNode } from 'react';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { useMenosMovimento } from '../../../../../components/ui/useMenosMovimento';
import { atrasoDoPulso } from '../../graficos/escalas';
import { PilhaDeSla } from '../../graficos/PilhaDeSla';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarInteiro, formatarPercentual } from '../formatacaoDoPainel';
import type { ModeloSuporte } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Suporte (`8.2`, `8.3`; spec §6.9) -- misto: % no SLA segue o mês (p.p.); a
 * pilha, "em risco" e "sem responsável" são de hoje. A linha "Em risco" pulsa
 * em fase com o item do Hoje (relógio comum, `atrasoDoPulso`, o `.led`). Porte
 * do canvas `Claro-4-Faturamento-Suporte-Orcamento.dc.html` (bloco "Suporte";
 * CSS `proposta-B2.html:383-404,546-566`): (a) dentro do SLA no mês, (b) no
 * prazo, (c) em risco, (d) estourado e (e) a pilha dos abertos por situação.
 */
export function VistaSuporte({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  marcaDeHoje,
}: PropsDeVista<ModeloSuporte> & { marcaDeHoje: ReactNode }) {
  const menos = useMenosMovimento();
  const pct = m?.pctNoSla ?? null;
  const temRisco = m !== null && m.emRisco > 0;
  const pulsa = temRisco && !menos;
  const noPrazo = m?.segmentos.find((s) => s.id === 'no_prazo')?.quantidade ?? 0;
  const aguardando = m?.segmentos.find((s) => s.id === 'pausado')?.quantidade ?? 0;
  const num = (v: number | undefined) => (m === null || v === undefined ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(v));
  return (
    <EstadoDoCorpo estado={estado} area="Suporte" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cabeca">
        <NumeroLider
          valor={pct?.valor ?? 0}
          formatar={(v) => (pct === null || pct.valor === null ? '—' : formatarPercentual(v / 1000))}
          indice="a"
          rotulo="Dentro do SLA no mês"
          destino={destino}
          metrica="pct_no_sla"
          idDaChave={idDaChave('suporte')}
          mostrarChave={!recolhido}
          segueOMes
          carregando={m === null}
          testId="painel-suporte-sla"
        >
          {m?.variacao ? (
            <span className="kpi-vr">
              <LinhaDeVariacao {...m.variacao} />
            </span>
          ) : null}
        </NumeroLider>
        <div className="razao">
          <LinhaDeRazao indice="b" rotulo="No prazo" deHoje={marcaDeHoje} valor={num(m === null ? undefined : noPrazo)} />
          <div data-pulso-linha={pulsa ? 'em_risco' : undefined}>
            <LinhaDeRazao
              indice="c"
              rotulo="Em risco"
              classe="v-ale"
              deHoje={marcaDeHoje}
              led={temRisco ? <i className="led" style={{ '--fase': `${atrasoDoPulso(Date.now(), 2400)}ms` } as CSSProperties} aria-hidden="true" /> : undefined}
              valor={num(m?.emRisco)}
            />
          </div>
          <LinhaDeRazao indice="d" rotulo="Estourado" classe="v-neg" deHoje={marcaDeHoje} valor={num(m?.estourados)} />
          {m !== null && m.semResponsavel > 0 ? (
            <LinhaDeRazao indice="e" rotulo="Sem responsável" deHoje={marcaDeHoje} valor={num(m.semResponsavel)} />
          ) : null}
        </div>
      </div>
      <SecRot indice={m !== null && m.semResponsavel > 0 ? 'f' : 'e'} topo>
        Abertos por situação{' '}
        <span>{m === null ? '' : `· ${formatarInteiro(m.abertos)} agora${aguardando > 0 ? ` (${formatarInteiro(aguardando)} aguardando cliente)` : ''}`}</span>
      </SecRot>
      {m === null ? (
        <div aria-hidden="true" className="h-8 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <PilhaDeSla segmentos={m.segmentos} total={m.abertos} destinoNoToque={destino} />
      )}
    </EstadoDoCorpo>
  );
}
