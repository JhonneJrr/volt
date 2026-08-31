/**
 * O seletor de janela da série de resultado da DRE (3/6/12 meses) — Fase C,
 * Task 1. Ele governa **só a série**: os quatro medidores, o anel, a tabela e
 * as barras continuam sendo o MÊS ATIVO. Por isso ele mora no cabeçalho do
 * card da série, e não na faixa de controles da tela: a posição é quem conta
 * o escopo.
 *
 * A escolha NÃO é lembrada em `localStorage` (só a visão Demonstrativo/Matriz
 * é, em `visaoDaDre.ts`) — janela é pergunta do momento, como o filtro de
 * setor.
 */
export type JanelaDaSerie = 3 | 6 | 12;

export const JANELAS_DA_SERIE: readonly JanelaDaSerie[] = [3, 6, 12];

export interface SeletorDeJanelaProps {
  janela: JanelaDaSerie;
  aoMudar: (j: JanelaDaSerie) => void;
}

export function SeletorDeJanela({ janela, aoMudar }: SeletorDeJanelaProps) {
  return (
    <div
      role="group"
      aria-label="Janela da série"
      data-testid="dre-seletor-janela"
      className="inline-flex items-center gap-0.5 rounded-[6px] border border-border-glass bg-surface-sunken p-0.5"
    >
      {JANELAS_DA_SERIE.map((j) => {
        const ativo = j === janela;
        return (
          <button
            key={j}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoMudar(j)}
            className={[
              'num font-dado rounded-[4px] px-2.5 py-1 text-[9.5px] font-bold tracking-[0.12em] uppercase',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              ativo
                ? 'bg-accent-strong text-accent-contrast'
                : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ].join(' ')}
          >
            {j} meses
          </button>
        );
      })}
    </div>
  );
}
