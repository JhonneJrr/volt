/**
 * "Copiar permissões de outro cargo…" (proposta B; spec
 * 2026-09-24-tela-de-cargo-folha §5.3). Referências de mercado: o "Copy Role"
 * do Power Platform e o "Duplicate" da Adobe (pesquisa de 24/09).
 *
 * ── Por que uma LISTA na barra, e não um diálogo (divergência D-P1) ────────
 * `features/gastos/components/Dialog.tsx:76-80` fecha no `Esc` sem ceder a um
 * diálogo mais interno. Aninhado em `DialogoCriarCargo`, um `Esc` fecharia o
 * diálogo de cópia E o de criação — e o cargo em digitação iria junto.
 *
 * Cada cargo aparece com o PRÓPRIO resumo (`fraseDoResumo`) — a pessoa escolhe
 * pelo que ele pode, não só pelo nome. Sem cargo nenhum para copiar, o botão
 * não é desenhado: oferecer o que não serve é o mesmo defeito de oferecer o
 * que o servidor recusa.
 */
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Copy } from 'lucide-react';
import { cn } from '../../../components/ui';
import type { Cargo } from '../../../lib/services/hierarquia';
import { fraseDoResumo, resumoDoCargo } from '../../../lib/resumoDoCargo';

export function CopiarPermissoes({
  cargos,
  aoEscolher,
}: {
  cargos: readonly Cargo[];
  aoEscolher: (cargo: Cargo) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const idLista = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  if (cargos.length === 0) return null;

  /**
   * `Esc` com a lista aberta fecha SÓ a lista (achado 1.1 da auditoria externa
   * de 24/09). `Dialog.tsx` e `PainelHierarquia.tsx` ouvem o `keydown` no
   * `document`; o `stopPropagation` do React (17+) para o evento nativo antes
   * de ele chegar lá — sem isto, o `Esc` fecharia o diálogo "Criar cargo" (ou
   * a folha) inteiro, com o que já foi digitado. Mora nos BOTÕES (o de abrir e
   * os da lista), que são os elementos focáveis — não num contêiner estático.
   */
  function fecharComEsc(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key !== 'Escape' || !aberta) return;
    evento.preventDefault();
    evento.stopPropagation();
    setAberta(false);
    botaoRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-1 @3xl:basis-full">
      <button
        ref={botaoRef}
        type="button"
        aria-expanded={aberta}
        aria-controls={aberta ? idLista : undefined}
        onClick={() => setAberta((a) => !a)}
        onKeyDown={fecharComEsc}
        className={cn(
          'inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill px-3 text-[12.5px] font-semibold text-accent-strong',
          'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        <Copy size={13} aria-hidden />
        Copiar permissões de outro cargo
      </button>
      {aberta && (
        <ul
          id={idLista}
          aria-label="Cargos para copiar"
          className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-[12px] border border-border-glass bg-surface p-1"
        >
          {cargos.map((cargo) => (
            <li key={cargo.id}>
              <button
                type="button"
                onClick={() => {
                  aoEscolher(cargo);
                  setAberta(false);
                  botaoRef.current?.focus();
                }}
                onKeyDown={fecharComEsc}
                className={cn(
                  'flex min-h-11 w-full flex-col items-start gap-0.5 rounded-[10px] px-3 py-2 text-left',
                  'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
                )}
              >
                <span className="text-[13px] font-semibold text-text-primary">{cargo.nome}</span>
                <span className="text-[11.5px] leading-snug text-text-secondary">
                  {fraseDoResumo(resumoDoCargo(cargo.escopo, cargo.permissoes))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
