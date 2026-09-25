/**
 * "Resumo do cargo" — o bloco da proposta A que o dono mandou trazer para a B
 * (spec 2026-09-24-tela-de-cargo-folha §5.2, decisão D2): a frase em
 * linguagem de gente que responde "o que este cargo já pode" sem reler a
 * grade.
 *
 * O TEXTO de `[data-frase-do-resumo]` é, letra a letra, o de `fraseDoResumo`
 * (`lib/resumoDoCargo.ts`) — os testes comparam os dois. As etiquetas de
 * módulo são só o desenho por cima do mesmo texto.
 *
 * NÃO é `aria-live`: anunciar um parágrafo a cada clique atrapalharia quem usa
 * leitor de tela. Os anúncios pontuais (cascata, cópia) são `role="status"`
 * na própria matriz.
 */
import { Fragment, useId } from 'react';
import { ListChecks } from 'lucide-react';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import { juntarComE, resumoDoCargo } from '../../../lib/resumoDoCargo';

export function FaixaDeResumo({ escopo, permissoes }: { escopo: Escopo; permissoes: Iterable<Permissao> }) {
  const idRotulo = useId();
  const r = resumoDoCargo(escopo, permissoes);
  const pode = r.pode.length > 0 ? `Pode ${juntarComE(r.pode)}.` : 'Não tem nenhuma ação marcada.';
  return (
    <section
      aria-labelledby={idRotulo}
      data-resumo-do-cargo
      className="flex gap-3 rounded-[12px] border border-l-4 border-border-glass border-l-accent bg-surface px-4 py-3"
    >
      <span
        aria-hidden
        className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[8px] bg-accent-soft text-accent-strong"
      >
        <ListChecks size={16} strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p
          id={idRotulo}
          data-rotulo-do-resumo
          className="text-[10.5px] font-bold tracking-[0.12em] text-accent-strong uppercase"
        >
          Resumo do cargo
        </p>
        <p data-frase-do-resumo className="text-[13.5px] leading-relaxed text-text-primary">
          {'Este cargo vê '}
          {r.ve.map((rotulo, i) => (
            <Fragment key={rotulo}>
              {i === 0 ? '' : i === r.ve.length - 1 ? ' e ' : ', '}
              <span
                data-etiqueta-modulo
                className="inline-flex rounded-pill bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent-strong"
              >
                {rotulo}
              </span>
            </Fragment>
          ))}
          {`. ${pode} ${r.escopo}.`}
        </p>
        <p className="text-[11.5px] text-text-secondary">
          {r.modulosComAcesso} {r.modulosComAcesso === 1 ? 'módulo com acesso' : 'módulos com acesso'} ·{' '}
          {r.acoes} {r.acoes === 1 ? 'ação' : 'ações'}
        </p>
      </div>
    </section>
  );
}
