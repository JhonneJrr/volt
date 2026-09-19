import { cn } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import type { Faixa, FaixaId } from '../../../lib/aging';

/**
 * FaixaDeAging (Task 7, `12.2`/`12.6`) -- cabeçalho de UM grupo de aging
 * dentro de Pendências: rótulo + contagem + soma, no MESMO tom de urgência
 * que `AgendaVencimentos.tsx` já usa para o selo de cada título (vencido =
 * `text-negative`, "vence em até 5 dias" = `text-alerta`, "a vencer" =
 * `text-text-muted`) -- reaproveita a mesma leitura de cor que o dono já
 * aprendeu ali, em vez de inventar uma escala nova para a mesma ideia.
 *
 * `<h3>`: mesma hierarquia de `ListaDeLancamentos` (que usa `<h3>` para o
 * cabeçalho de cada dia) -- aqui o agrupamento troca de "dia" para "faixa de
 * vencimento", um nível abaixo do `<h2>`/`<h1>` da própria página.
 */
const COR_POR_FAIXA: Record<FaixaId, string> = {
  vencido_60_mais: 'text-negative',
  vencido_60: 'text-negative',
  vencido_30: 'text-negative',
  vence_em_5: 'text-alerta',
  a_vencer: 'text-text-muted',
};

export function FaixaDeAging<T>({ faixa, quantidade: quantidadeDoBanco }: { faixa: Faixa<T>; quantidade?: number }) {
  // T21: na tela de Contas a contagem é a do BANCO (`titulos_por_faixa`), não
  // o tamanho da lista que chegou — a lista pode ter parado no teto do
  // PostgREST, o balde não. Ausente = comportamento de sempre.
  const quantidade = quantidadeDoBanco ?? faixa.itens.length;

  return (
    <h3 className={cn('flex items-center gap-2 text-sm font-semibold', COR_POR_FAIXA[faixa.id])}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      <span>
        {faixa.rotulo} · {quantidade} {quantidade === 1 ? 'título' : 'títulos'} ·{' '}
        <span className="num font-dado">{formatBRL(faixa.total)}</span>
      </span>
    </h3>
  );
}
