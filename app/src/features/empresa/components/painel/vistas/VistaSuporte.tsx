/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { EsqueletoDeTexto, cn } from '../../../../../components/ui';
import { useMenosMovimento } from '../../../../../components/ui/useMenosMovimento';
import { atrasoDoPulso } from '../../graficos/escalas';
import { PilhaDeSla } from '../../graficos/PilhaDeSla';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarInteiro, formatarPercentual } from '../formatacaoDoPainel';
import type { ModeloSuporte } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Suporte (`8.2`, `8.3`; spec §6.9) — misto: % no SLA segue o mês (p.p.); a
 * pilha, "em risco" e "sem responsável" são de hoje. A linha "Em risco"
 * pulsa em fase com o item do Hoje (relógio comum, `atrasoDoPulso`).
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
  const pulsa = m !== null && m.emRisco > 0 && !menos;
  return (
    <EstadoDoCorpo estado={estado} area="Suporte" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={pct?.valor ?? 0}
        formatar={(v) => (pct === null || pct.valor === null ? '—' : formatarPercentual(v / 1000))}
        rotulo="dentro do SLA no mês"
        destino={destino}
        metrica="pct_no_sla"
        idDaChave={idDaChave('suporte')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-suporte-sla"
      />
      {m?.variacao ? <LinhaDeVariacao {...m.variacao} /> : null}
      {m === null ? (
        <div aria-hidden="true" className="h-8 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <PilhaDeSla segmentos={m.segmentos} total={m.abertos} destinoNoToque={destino} />
      )}
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Abertos"
          deHoje={marcaDeHoje}
          valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.abertos)}
        />
        <div
          data-pulso-linha={pulsa ? 'em_risco' : undefined}
          className={cn(pulsa ? 'animate-[pulso-led_2s_ease-in-out_infinite] motion-reduce:animate-none' : '')}
          style={pulsa ? { animationDelay: `${atrasoDoPulso(Date.now())}ms` } : undefined}
        >
          <LinhaDeRazao
            indice="b"
            rotulo="Em risco"
            deHoje={marcaDeHoje}
            valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.emRisco)}
          />
        </div>
        <LinhaDeRazao
          indice="c"
          rotulo="Sem responsável"
          deHoje={marcaDeHoje}
          valor={m === null ? <EsqueletoDeTexto largura="3ch" /> : formatarInteiro(m.semResponsavel)}
        />
      </div>
    </EstadoDoCorpo>
  );
}
