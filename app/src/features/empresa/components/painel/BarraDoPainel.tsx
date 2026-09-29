/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { MOLA } from '../../../../lib/movimento';
import type { MesDaReguaB2 } from './barraDoPainel';
import { IcDir, IcEsq, IcExpandir, IcRecolher } from './iconesB2';

const LARGURA_DO_MES = 40;

/**
 * O cabeçalho do Painel numa linha só (canvas `Cabecalho-B-Sidebar-recolhida.dc.html`,
 * o `<header>`; valores do B2 em `proposta-B2.html:120-153`): título 32/700 +
 * subtítulo por hora do dia à esquerda, o período no meio (setas, `Setembro 2026`,
 * a linha do rio e a régua JAN–DEZ com o traço `hoje`) e as ações à direita, na
 * mesma linha do título. A régua é o ÚNICO seletor de mês desta rota (a topbar do
 * Volt não repete o seletor aqui). Recolher tudo / Personalizar não movem o foco (§8.6).
 */
export function BarraDoPainel({
  saudacao,
  nomeDoMes,
  rotuloDoMes,
  janelaDoRio,
  comProjecao,
  meses,
  marcaDeHoje,
  podeVoltar,
  podeAvancar,
  aoAnterior,
  aoProximo,
  aoIrPara,
  podeRecolher,
  todosRecolhidos,
  aoAlternarTodos,
  personalizar,
}: {
  saudacao: string;
  /** `setembro` (minúsculo, para a frase do subtítulo). */
  nomeDoMes: string;
  /** `Setembro 2026` */
  rotuloDoMes: string;
  /** `abr–set` */
  janelaDoRio: string;
  comProjecao: boolean;
  meses: readonly MesDaReguaB2[];
  marcaDeHoje: { indice: number; fracao: number } | null;
  podeVoltar: boolean;
  podeAvancar: boolean;
  aoAnterior: () => void;
  aoProximo: () => void;
  aoIrPara: (ano: number, mes: number) => void;
  podeRecolher: boolean;
  todosRecolhidos: boolean;
  aoAlternarTodos: () => void;
  personalizar?: ReactNode;
}) {
  const indiceAtivo = Math.max(0, meses.findIndex((x) => x.ativo));
  return (
    <header className="cab" id="cab">
      <div className="cab-tit">
        <h1>Painel</h1>
        <p className="cab-sub">
          {saudacao}. Em cima, o que pede ação hoje; embaixo, os números de {nomeDoMes}.
        </p>
      </div>
      <nav className="periodo" aria-label="Mês do Painel">
        <button type="button" className="btn seta" aria-label="Mês anterior" disabled={!podeVoltar} onClick={aoAnterior}>
          <IcEsq />
        </button>
        <div className="periodo-c">
          <div className="periodo-l1">
            <div className="periodo-rot" aria-live="polite">
              {rotuloDoMes}
            </div>
            <span className="periodo-jan">
              rio: <b>{janelaDoRio}</b>
              {comProjecao ? ' + proj.' : ''}
            </span>
          </div>
          <div className="regua">
            <m.span
              className="regua-janela"
              aria-hidden="true"
              initial={false}
              animate={{ x: (indiceAtivo - 5) * LARGURA_DO_MES + 2 }}
              transition={{ ...MOLA, delay: 0.06 }}
            />
            <m.span className="regua-cursor" aria-hidden="true" initial={false} animate={{ x: indiceAtivo * LARGURA_DO_MES }} transition={MOLA} />
            {marcaDeHoje !== null ? (
              <span className="regua-hoje" aria-hidden="true" style={{ left: `${(marcaDeHoje.indice + marcaDeHoje.fracao) * LARGURA_DO_MES}px` }}>
                <span>hoje</span>
              </span>
            ) : null}
            {meses.map((x) => (
              <button
                key={`${x.ano}-${x.mes}`}
                type="button"
                aria-label={x.nomeCompleto.replace(/^./, (c) => c.toUpperCase())}
                aria-current={x.ativo ? 'date' : undefined}
                disabled={x.desabilitado}
                title={x.desabilitado ? 'Mês ainda não aconteceu' : undefined}
                onClick={() => aoIrPara(x.ano, x.mes)}
              >
                {x.rotulo.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="btn seta"
          aria-label="Próximo mês"
          disabled={!podeAvancar}
          title={!podeAvancar ? 'Este é o último mês que o painel alcança' : undefined}
          onClick={aoProximo}
        >
          <IcDir />
        </button>
      </nav>
      <div className="cab-acoes">
        {podeRecolher ? (
          <button type="button" className="btn" onClick={aoAlternarTodos}>
            {todosRecolhidos ? <IcExpandir /> : <IcRecolher />}
            {todosRecolhidos ? 'Expandir tudo' : 'Recolher tudo'}
          </button>
        ) : null}
        {personalizar}
      </div>
    </header>
  );
}
