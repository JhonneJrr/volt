import { Scissors } from 'lucide-react';
import { cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import type { Transacao } from '../../../../types';

export interface FitaCaixaProps {
  /** Últimos lançamentos da janela, já ordenados (`criado_em` desc) e
   *  limitados a 8 -- ver `PainelPage.tsx`. */
  itens: Transacao[];
}

/** `criado_em` (timestamptz) → hora curta pt-BR, ex. "09:12". */
function horaCurta(dataHoraISO: string): string {
  const d = new Date(dataHoraISO);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * FitaCaixa -- a fita de caixa registradora do painel (Task 7, microprocesso
 * `13.1`, lançamentos): os últimos lançamentos da janela de 6 meses, em
 * faixa horizontal com separadores tracejados e marquee CSS pausável no
 * hover. Porta o visual de `.fita-wrap`/`.fita` do protótipo v4
 * (`.superpowers/brainstorm/prototipo-funcional/index.html`), com as cores
 * reais do app.
 *
 * `prefers-reduced-motion`: NUNCA marquee pausado -- vira lista estática
 * rolável (`overflow-x: auto`), com uma única cópia dos itens (duplicar só
 * faz sentido para fechar o loop do marquee).
 */
export function FitaCaixa({ itens }: FitaCaixaProps) {
  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (itens.length === 0) {
    return (
      <div className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
        Nenhum lançamento recente.
      </div>
    );
  }

  // Lista duplicada só serve ao loop do marquee (`translateX(-50%)` percorre
  // exatamente uma cópia) -- sob reduced motion a fita vira lista estática, e
  // duplicar aí só confundiria o leitor de tela e a rolagem manual.
  const linha = reduceMotion ? itens : [...itens, ...itens];

  return (
    <div className="relative border-y-2 border-dashed border-border-glass bg-surface" aria-label="Últimos lançamentos">
      <span aria-hidden className="absolute -top-[11px] left-4 flex items-center bg-surface px-1.5 text-text-muted">
        <Scissors size={14} strokeWidth={2} />
      </span>
      <div className={cn('py-4', reduceMotion ? 'overflow-x-auto' : 'overflow-hidden')}>
        <ul className={cn('flex w-max', !reduceMotion && 'fita-marquee')}>
          {linha.map((t, i) => {
            const entrada = t.tipo === 'entrada';
            return (
              <li
                key={`${t.id}-${i}`}
                className="flex shrink-0 items-baseline gap-2.5 border-r border-dashed border-border-glass px-6 font-dado text-xs whitespace-nowrap"
              >
                <span className="text-text-muted">{horaCurta(t.criado_em)}</span>
                <span className="text-text-secondary">{t.descricao || 'Sem descrição'}</span>
                {!t.efetivada ? (
                  <span className="rounded-pill bg-alerta-soft px-2 py-0.5 text-[9px] font-semibold tracking-wide text-alerta uppercase">
                    pendente
                  </span>
                ) : null}
                <span className={cn('num font-semibold', entrada ? 'text-positive' : 'text-negative')}>
                  {entrada ? '+' : '−'} {formatBRL(t.valor)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
