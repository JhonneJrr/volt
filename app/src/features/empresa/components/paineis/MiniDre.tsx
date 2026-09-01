import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { resultado } from '../../../../lib/agregacao';
import { paths } from '../../../../routes/paths';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';
import type { Transacao } from '../../../../types';

/**
 * Mini-DRE (microprocesso `2.3`, resultado gerencial do mês — ver
 * `docs/MAPA-DE-PROCESSOS.md`) — o resumo compacto do Painel-hub (Onda B,
 * Task 5): receita, despesa, resultado e margem do MÊS ATIVO, a partir das
 * MESMAS transações que o hero do `PainelPage` já busca (`transacoesDoMes`)
 * — nenhuma query nova aqui, só `resultado()` (`lib/agregacao.ts`), a mesma
 * função que a DRE completa usa no próprio cabeçalho.
 *
 * O cartão INTEIRO é um `<Link>` de verdade para a DRE completa
 * (`paths.empresaDre`) — `role="link"` nativo, foco/teclado de graça, mesmo
 * padrão que `AgendaVencimentos` já usa linha a linha.
 */
export function MiniDre({ transacoes }: { transacoes: Transacao[] }) {
  const { receita, despesa, saldo } = resultado(transacoes);
  // receita 0 -> margem indefinida ("—"), nunca uma divisão por zero.
  const margem = receita > 0 ? (saldo / receita) * 100 : null;
  const margemTexto = margem === null ? '—' : `${margem.toFixed(1).replace('.', ',')}%`;

  return (
    <Link
      to={paths.empresaDre}
      aria-label={`Mini-DRE, resultado do mês: ${formatBRL(saldo)}. Ver DRE completa.`}
      className={cn(
        'cartao-terminal flex flex-col gap-4 rounded-glass border border-border-glass bg-surface p-6',
        'text-text-primary shadow-boia',
        'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
        'motion-reduce:transition-none',
        'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
        'motion-reduce:hover:translate-y-0',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        'active:translate-y-0 active:scale-[0.99]',
      )}
    >
      <RotuloDeMicroprocesso codigo="2.3" texto="resultado do mês" />

      {/* Sempre 2 colunas, nunca 4: em 4 colunas a célula fica com ~113px em
          1440px, e `formatBRL` só tem um NBSP entre "R$" e o número (nenhum
          ponto de quebra) -- "R$ 14.200,00" (130px) vazava por cima do valor
          vizinho, sem espaço nenhum entre eles (auditoria visual de 01/09). */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-text-muted">Receita</p>
          <p data-testid="mini-dre-receita" className="num font-dado text-lg font-semibold text-positive">
            {formatBRL(receita)}
          </p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Despesa</p>
          <p data-testid="mini-dre-despesa" className="num font-dado text-lg font-semibold text-negative">
            {formatBRL(despesa)}
          </p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Resultado</p>
          <p
            data-testid="mini-dre-resultado"
            className={cn('num font-dado text-lg font-semibold', saldo >= 0 ? 'text-positive' : 'text-negative')}
          >
            {formatBRL(saldo)}
          </p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Margem</p>
          <p
            data-testid="mini-dre-margem"
            className={cn(
              'num font-dado text-lg font-semibold',
              margem === null ? 'text-text-muted' : margem >= 0 ? 'text-positive' : 'text-negative',
            )}
          >
            {margemTexto}
          </p>
        </div>
      </div>

      {/* Rótulo de destino (achado A-3, Task 5): redundante com o `aria-label`
          acima ("Ver DRE completa") -- `aria-hidden` para o leitor de tela
          não ouvir duas vezes. */}
      <p
        data-testid="destino-do-cartao"
        aria-hidden
        className="text-right font-dado text-[10px] font-semibold tracking-[0.14em] text-accent-strong uppercase"
      >
        Ver a DRE →
      </p>
    </Link>
  );
}
