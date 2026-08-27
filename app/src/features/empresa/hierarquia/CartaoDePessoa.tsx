/**
 * Uma pessoa dentro de uma célula da grade.
 *
 * O anel colorido carrega o setor (spec A1) e é **decorativo**: a mesma
 * informação vai no `aria-label` em texto, porque cor sozinha nunca é
 * informação acessível. O `<button>` carrega o piso de 44px que
 * `hierarquia.spec.ts` exige de todo focável dentro de `[data-hierarquia]`; o
 * avatar e o anel, menores, vivem dentro dele.
 */
import { cn } from '../../../components/ui/utils';
import type { PessoaNaMatriz } from './montarMatriz';
import type { UUID } from '../../../types';

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? '?';
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '';
  return (primeira + ultima).toUpperCase();
}

export function CartaoDePessoa({
  pessoa,
  nomeDoSetor,
  corDoAnel,
  aoAbrir,
}: {
  pessoa: PessoaNaMatriz;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrir: (usuarioId: UUID) => void;
}) {
  const descricao = [pessoa.cargoNome ?? 'sem cargo', nomeDoSetor, pessoa.ativo ? null : 'desligada']
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      onClick={() => aoAbrir(pessoa.usuarioId)}
      aria-label={`${pessoa.nome} — ${descricao}`}
      className={cn(
        'flex min-h-11 w-full items-center gap-2 rounded-glass-sm border border-border-glass',
        'bg-surface px-2.5 py-1.5 text-left shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        pessoa.ativo ? undefined : 'opacity-55',
      )}
    >
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-pill bg-text-muted text-[10px] font-bold text-white"
        style={{ boxShadow: `0 0 0 1.5px var(--color-surface), 0 0 0 3.5px ${corDoAnel}` }}
      >
        {iniciais(pessoa.nome)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-text-primary">{pessoa.nome}</span>
        <span
          className={cn(
            'block truncate text-[10px]',
            pessoa.ativo ? 'text-text-muted' : 'font-medium text-negative',
          )}
        >
          {pessoa.ativo ? (pessoa.cargoNome ?? 'Sem cargo') : 'Desligada'}
        </span>
      </span>
    </button>
  );
}
