/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
// `BarraDoPainel` é renderizado em Node pela primeira vez em `painel-casca.spec.ts`.
import type { ReactNode } from 'react';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Button, cn } from '../../../../components/ui';
import type { MesDaRegua } from './barraDoPainel';
import { plural } from './formatacaoDoPainel';

/**
 * A barra do Painel (spec §8.5): a barra de status (empresa · mês · N
 * lançamentos, com o N do BANCO), a régua de meses clicável (D28), Recolher
 * tudo / Expandir tudo (não move o foco, §8.6) e o lugar do Personalizar.
 */
export function BarraDoPainel({
  nomeDaEmpresa,
  rotuloDoMes,
  quantidade,
  meses,
  aoIrPara,
  podeRecolher,
  todosRecolhidos,
  aoAlternarTodos,
  personalizar,
}: {
  nomeDaEmpresa: string;
  rotuloDoMes: string;
  quantidade: number | null;
  meses: readonly MesDaRegua[];
  aoIrPara: (ano: number, mes: number) => void;
  podeRecolher: boolean;
  todosRecolhidos: boolean;
  aoAlternarTodos: () => void;
  personalizar?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="barra-de-status"
        className="num font-dado flex flex-wrap items-center gap-3 border-y border-border-glass py-1.5 text-[9.5px] tracking-[0.14em] text-text-muted uppercase"
      >
        <span>{nomeDaEmpresa}</span>
        <span aria-hidden>·</span>
        <span>{rotuloDoMes}</span>
        <span aria-hidden>·</span>
        <span>{quantidade === null ? 'contando lançamentos…' : plural(quantidade, 'lançamento', 'lançamentos')}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Mês do Painel" className="flex flex-wrap gap-1">
          {meses.map((m) => (
            <button
              key={`${m.ano}-${m.mes}`}
              type="button"
              aria-current={m.ativo ? 'date' : undefined}
              onClick={() => aoIrPara(m.ano, m.mes)}
              className={cn(
                'num font-dado min-h-11 min-w-11 rounded-[2px] px-2 text-[11px] tracking-[0.08em] uppercase',
                'transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                m.ativo ? 'bg-accent-soft font-semibold text-accent-strong' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
              )}
            >
              {m.rotulo}
            </button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {podeRecolher ? (
            <Button type="button" size="md" variant="secondary" onClick={aoAlternarTodos}>
              {todosRecolhidos ? <ChevronsUpDown size={16} aria-hidden /> : <ChevronsDownUp size={16} aria-hidden />}
              {todosRecolhidos ? 'Expandir tudo' : 'Recolher tudo'}
            </Button>
          ) : null}
          {personalizar}
        </div>
      </div>
    </div>
  );
}
