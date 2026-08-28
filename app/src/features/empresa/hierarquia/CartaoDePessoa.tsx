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
        'flex min-h-11 w-full items-center gap-2 rounded-glass-sm border',
        'bg-surface px-2.5 py-1.5 text-left shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        // A DESLIGADA continua lendo como desligada — só que pelo contorno e
        // pelo avatar, não apagando o texto. O `opacity-55` que ficava no
        // BOTÃO INTEIRO derrubava o nome para 4,30:1 e o rótulo "Desligada"
        // para 2,65:1 no claro (medidos em pixel; achado Important 2 da
        // revisão final), e a isenção do WCAG para controle desabilitado não
        // se aplica: este botão continua clicável e focável.
        //
        // `border-border-glass` saiu da base e vive nos dois ramos de
        // propósito: `cn()` deste projeto é `join(' ')` puro, então uma classe
        // de borda na base venceria a do ramo em silêncio.
        pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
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
        {/* `text-text-secondary`, não `text-text-muted`: sob `.tema-empresa` o
            token muted vale #918dab/#7d7996 e mede 3,18:1 / 4,03:1 — reprovado
            nos dois temas. Ver o bloco de contraste no topo de
            `GradeHierarquia.tsx`. */}
        <span
          className={cn(
            'block truncate text-[10px]',
            pessoa.ativo ? 'text-text-secondary' : 'font-medium text-negative',
          )}
        >
          {pessoa.ativo ? (pessoa.cargoNome ?? 'Sem cargo') : 'Desligada'}
        </span>
      </span>
    </button>
  );
}
