/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarInteiro, plural } from '../formatacaoDoPainel';
import type { ModeloFaturamento } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Faturamento (`10.2`, `10.4`, `8.6`; spec §6.8) — misto: faturado e "a
 * faturar em {mês}" seguem o mês; atrasadas e horas são de hoje (marca).
 * Ruling A6: horas com minutos avulsos sem valor/hora configurado mostram as
 * horas SEM R$ (nunca somar só o excedente como se fosse o total).
 */
export function VistaFaturamento({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  marcaDeHoje,
}: PropsDeVista<ModeloFaturamento> & { marcaDeHoje: ReactNode }) {
  const linhas: { chave: string; rotulo: string; valor: ReactNode; deHoje: boolean; testId: string }[] = [];
  if (m?.aFaturarNoMes) {
    linhas.push({
      chave: 'mes',
      rotulo: `A faturar em ${m.nomeDoMes}`,
      valor: <span data-segue-o-mes>{`${formatarInteiro(m.aFaturarNoMes.quantidade)} · ${m.aFaturarNoMes.valor.texto}`}</span>,
      deHoje: false,
      testId: 'painel-faturamento-a-faturar',
    });
  }
  if (m?.atrasadas) {
    linhas.push({
      chave: 'anteriores',
      rotulo: 'Atrasadas de meses anteriores',
      valor: `${formatarInteiro(m.atrasadas.quantidade)} · ${m.atrasadas.valor.texto}`,
      deHoje: true,
      testId: 'painel-faturamento-atrasadas',
    });
  }
  if (m?.horas) {
    linhas.push({
      chave: 'horas',
      rotulo: 'Horas a faturar',
      valor: (
        <span data-testid="painel-faturamento-horas">
          {m.horas.valor === null ? `${m.horas.texto} h` : `${m.horas.texto} h · ${m.horas.valor.texto}`}
        </span>
      ),
      deHoje: true,
      testId: 'painel-faturamento-linha-horas',
    });
  }
  return (
    <EstadoDoCorpo estado={estado} area="o Faturamento" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.faturado.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo={m === null ? 'faturado no mês' : `faturado no mês · ${plural(m.faturas, 'fatura', 'faturas')}`}
        destino={destino}
        metrica="faturado_no_mes"
        idDaChave={idDaChave('faturamento')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-faturamento-faturado"
      />
      {m?.variacao ? <LinhaDeVariacao {...m.variacao} /> : null}
      <div className="flex flex-col gap-1.5">
        {linhas.map((l, i) => (
          <LinhaDeRazao
            key={l.chave}
            indice={String.fromCharCode(97 + i)}
            rotulo={l.rotulo}
            valor={l.valor}
            deHoje={l.deHoje ? marcaDeHoje : undefined}
            testId={l.testId}
          />
        ))}
      </div>
    </EstadoDoCorpo>
  );
}
