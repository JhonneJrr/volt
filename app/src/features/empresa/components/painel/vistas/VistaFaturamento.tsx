/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { PilhaB2 } from '../../graficos/PilhaB2';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro, plural } from '../formatacaoDoPainel';
import type { ModeloFaturamento } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Faturamento (`10.2`, `10.4`, `8.6`; spec §6.8) -- misto: faturado e "a
 * faturar em {mês}" seguem o mês; atrasadas e horas são de hoje (marca).
 * Ruling A6: horas com minutos avulsos sem valor/hora configurado mostram as
 * horas SEM R$ (nunca somar só o excedente como se fosse o total). Porte do
 * canvas `Claro-4-Faturamento-Suporte-Orcamento.dc.html` (bloco "Faturamento";
 * CSS `proposta-B2.html:383-404,546-566`): (a) faturado, (b) a faturar, (c) horas
 * a faturar e (d) a composição do período em pilha.
 */
export function VistaFaturamento({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  marcaDeHoje,
}: PropsDeVista<ModeloFaturamento> & { marcaDeHoje: ReactNode }) {
  const horas = m?.horas ?? null;
  const valorPorHora = horas !== null && horas.valor !== null && horas.minutos > 0 ? Math.round(horas.valor.valor / 100 / (horas.minutos / 60)) : null;
  //  A pilha: faturado, a faturar (mês) e o valor das horas, somando 1.
  const faturado = m?.faturado.valor ?? 0;
  const aFaturar = m?.aFaturarNoMes?.valor.valor ?? 0;
  const dasHoras = horas?.valor?.valor ?? 0;
  const total = faturado + aFaturar + dasHoras;
  const fatia = (v: number) => (total > 0 ? v / total : 0);
  const rotuloDoMes = m?.nomeDoMes ?? '';
  //  Só entram na pilha as partes que o cargo alcança e que têm valor (nunca um "R$ 0,00" fabricado).
  const partes = [
    { id: 'fat', classe: 'sg-fat', rotulo: 'faturado', valor: faturado, nome: `Faturado: ${formatarCentavos(faturado)}` },
    ...(m?.aFaturarNoMes ? [{ id: 'afat', classe: 'sg-afat', rotulo: 'a faturar', valor: aFaturar, nome: `A faturar: ${formatarCentavos(aFaturar)}` }] : []),
    ...(horas?.valor ? [{ id: 'hor', classe: 'sg-hor', rotulo: 'horas', valor: dasHoras, nome: `Horas: ${formatarCentavos(dasHoras)}` }] : []),
  ].filter((p) => p.valor > 0);
  return (
    <EstadoDoCorpo estado={estado} area="o Faturamento" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cabeca">
        <NumeroLider
          valor={faturado}
          formatar={formatarCentavos}
          dinheiro
          indice="a"
          tom="pos"
          rotulo="Faturado no mês"
          destino={destino}
          metrica="faturado_no_mes"
          idDaChave={idDaChave('faturamento')}
          mostrarChave={!recolhido}
          segueOMes
          carregando={m === null}
          testId="painel-faturamento-faturado"
        >
          {m?.variacao ? (
            <span className="kpi-vr">
              <LinhaDeVariacao {...m.variacao} />
            </span>
          ) : null}
          {m === null ? null : <span className="kpi-nota">
              <span className="desl">{plural(m.faturas, 'fatura', 'faturas')}</span>
            </span>}
        </NumeroLider>
        <div className="razao">
          {m?.aFaturarNoMes ? (
            <LinhaDeRazao
              indice="b"
              rotulo={`A faturar em ${rotuloDoMes}`}
              testId="painel-faturamento-a-faturar"
              valor={<span data-segue-o-mes>{m.aFaturarNoMes.valor.texto}</span>}
              nota={`${plural(m.aFaturarNoMes.quantidade, 'cobrança', 'cobranças')} ${m.aFaturarNoMes.quantidade === 1 ? 'pronta' : 'prontas'} para faturar`}
            />
          ) : null}
          {m?.atrasadas ? (
            <LinhaDeRazao
              indice="c"
              rotulo="Atrasadas de meses anteriores"
              testId="painel-faturamento-atrasadas"
              deHoje={marcaDeHoje}
              valor={`${formatarInteiro(m.atrasadas.quantidade)} · ${m.atrasadas.valor.texto}`}
            />
          ) : null}
          {horas ? (
            <LinhaDeRazao
              indice={m?.atrasadas ? 'd' : 'c'}
              rotulo="Horas a faturar"
              testId="painel-faturamento-linha-horas"
              deHoje={marcaDeHoje}
              valor={<span data-testid="painel-faturamento-horas">{`${horas.texto} h`}</span>}
              nota={
                horas.valor === null
                  ? undefined
                  : `${horas.valor.texto}${valorPorHora === null ? '' : ` a R$ ${formatarInteiro(valorPorHora)}/h`}`
              }
            />
          ) : null}
        </div>
      </div>
      {m === null || total === 0 || partes.length < 2 ? null : (
        <>
          <SecRot indice={m.atrasadas ? 'e' : 'd'} topo>
            Composição do período
          </SecRot>
          <PilhaB2
            rotulo="Composição do período: faturado, a faturar e horas"
            segmentos={partes.map((p) => ({ id: p.id, classe: p.classe, rotulo: p.rotulo, fracao: fatia(p.valor), nome: p.nome }))}
            legenda={partes.map((p) => ({ classe: p.classe, texto: p.rotulo }))}
            destinoNoToque={destino}
          />
        </>
      )}
    </EstadoDoCorpo>
  );
}
