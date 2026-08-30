/**
 * Uma pessoa dentro de uma célula da grade.
 *
 * O anel colorido carrega o setor (spec A1) e é **decorativo**: a mesma
 * informação vai no `aria-label` em texto, porque cor sozinha nunca é
 * informação acessível. O `<button>` carrega o piso de 44px que
 * `hierarquia.spec.ts` exige de todo focável dentro de `[data-hierarquia]`; o
 * avatar e o anel, menores, vivem dentro dele.
 *
 * ── A ALÇA (Tarefa 2 do plano A3b) ──────────────────────────────────────────
 * A raiz virou `<div>`: um `<button>` dentro de outro `<button>` é HTML
 * inválido, e o `jsx-a11y` reclama. A alça é o primeiro filho (`useDraggable`,
 * `@dnd-kit/core`); o que já existia antes desta tarefa vive num `<button>`
 * irmão que ocupa o espaço restante. `podeMover`/`motivoDeNaoMover` vêm de
 * `podeArrastar` (`destinosDoArrasto.ts`) -- este componente NÃO recalcula
 * autoridade, só desenha o que já foi decidido.
 */
import { useDraggable } from '@dnd-kit/core';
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
  podeMover,
  motivoDeNaoMover,
}: {
  pessoa: PessoaNaMatriz;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrir: (usuarioId: UUID) => void;
  /** Vem de `podeArrastar` (`destinosDoArrasto.ts`) -- este componente NÃO
   *  recalcula autoridade, só desenha o que já foi decidido. */
  podeMover: boolean;
  /** `ROTULO_RECUSA[motivo]` quando `podeMover` é falso; `null` quando pode. */
  motivoDeNaoMover: string | null;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: pessoa.usuarioId,
    disabled: !podeMover,
    data: { pessoa },
  });

  const descricao = [pessoa.cargoNome ?? 'sem cargo', nomeDoSetor, pessoa.ativo ? null : 'desligada']
    .filter(Boolean)
    .join(', ');

  return (
    <div
      data-cartao={pessoa.usuarioId}
      data-arrastando={isDragging ? 'sim' : 'nao'}
      className={cn(
        'flex min-h-11 w-full items-center gap-1 rounded-glass-sm border',
        'bg-surface pr-2.5 shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass',
        isDragging ? 'opacity-35 saturate-50' : undefined,
        pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
      )}
    >
      {/* A ALÇA. 44px de alvo tocável (piso do spec) com 7×13px de tinta
          dentro: o canvas desenha seis pontos discretos, e engordar o desenho
          para caber o alvo faria o cartão inteiro virar textura. */}
      <span
        ref={setNodeRef}
        {...(podeMover ? listeners : {})}
        {...attributes}
        data-alca={pessoa.usuarioId}
        role="button"
        aria-disabled={!podeMover}
        aria-label={podeMover ? `Mover ${pessoa.nome}` : `${pessoa.nome}: ${motivoDeNaoMover}`}
        className={cn(
          'grid h-11 w-6 shrink-0 place-items-center touch-none',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          podeMover ? 'cursor-grab' : 'cursor-default',
        )}
      >
        <span aria-hidden className={cn('grid grid-cols-2 gap-[2px]', podeMover ? 'opacity-40' : 'opacity-15')}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="size-[2px] rounded-full bg-text-primary" />
          ))}
        </span>
      </span>

      <button
        type="button"
        onClick={() => aoAbrir(pessoa.usuarioId)}
        aria-label={`${pessoa.nome} — ${descricao}`}
        className={cn(
          'flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1.5 text-left',
          'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-pill bg-text-muted',
            'text-[10px] font-bold text-white',
            // `opacity` aqui é legítima: o avatar é decorativo de ponta a ponta
            // (`aria-hidden`), e as iniciais dentro dele são um eco do nome que
            // está ao lado em contraste cheio. É ele, com a borda tracejada, que
            // carrega o "esmaecida" que o spec B2 pede.
            pessoa.ativo ? undefined : 'opacity-45',
          )}
          style={{ boxShadow: `0 0 0 1.5px var(--color-surface), 0 0 0 3.5px ${corDoAnel}` }}
        >
          {iniciais(pessoa.nome)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold text-text-primary">{pessoa.nome}</span>
          {/* Este cartão usou `text-text-secondary` como a mesma exceção
              deliberada de `GradeHierarquia.tsx` até a Tarefa 2 (commit
              `ba00291`): sob `.tema-empresa` o `--text-muted` de então valia
              #918dab/#7d7996 e media 3,18:1 / 4,03:1 — reprovado nos dois
              temas. A Tarefa 2 consertou o token (hoje #605d71 claro /
              #9691b4 escuro) e a Tarefa 3 desfez a exceção aqui também: o
              cargo volta a `text-text-muted`, MEDIDO (não calculado) em
              6,36:1 no claro / 5,59:1 no escuro sobre o `bg-surface` deste
              cartão (`grade-hierarquia.spec.ts`, anotação "cargo da pessoa
              ativa"). Ver o bloco de contraste no topo de
              `GradeHierarquia.tsx` para o ponto mais apertado do app. */}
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
    </div>
  );
}
