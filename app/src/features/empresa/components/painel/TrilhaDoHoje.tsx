/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { AnimatePresence } from 'motion/react';
import { IDS_DO_HOJE } from '../../../../lib/painel/tipos';
import type { IdDoItemDoHoje } from '../../../../lib/painel/tipos';
import { SeloDeTrilha } from '../terminal/SeloDeTrilha';
import { ItemDoHoje } from './ItemDoHoje';
import type { ItemExibido } from './modeloDaFaixa';
import type { Trilha } from './reguaDoHoje';

const POSICAO = new Map<IdDoItemDoHoje, number>(IDS_DO_HOJE.map((id, i) => [id, i]));

/**
 * Uma trilha da faixa (spec §5.4): `<ul>` rotulada, na ordem da régua. O
 * `SeloDeTrilha` (visível, não `aria-hidden`) é o próprio nome acessível do
 * título — "Atrasado 3" — sem repetir o rótulo por fora. Trilha que zera SE
 * ACALMA: o selo perde o preenchimento e a frase substitui a lista vazia.
 */
export function TrilhaDoHoje({
  trilha,
  itens,
  filas,
  resolvidos,
  novas,
  atravessados,
}: {
  trilha: Trilha;
  itens: readonly ItemExibido[];
  filas: number;
  resolvidos: ReadonlySet<IdDoItemDoHoje>;
  novas: ReadonlySet<IdDoItemDoHoje>;
  atravessados: ReadonlyMap<IdDoItemDoHoje, number>;
}) {
  const idDoTitulo = `t-trilha-${trilha}`;
  const ordenados = [...itens].sort((a, b) => (POSICAO.get(a.id) ?? 0) - (POSICAO.get(b.id) ?? 0));
  const calma = filas === 0;
  return (
    <div data-trilha={trilha} className="flex flex-col gap-2">
      <h3 id={idDoTitulo}>
        <SeloDeTrilha trilha={trilha} filas={filas} calma={calma} />
      </h3>
      {calma && ordenados.length === 0 ? (
        <p className="num font-dado text-[11px] text-positive">✓ em dia nesta faixa</p>
      ) : null}
      <ul aria-labelledby={idDoTitulo} className="flex flex-col gap-1">
        <AnimatePresence initial={false}>
          {ordenados.map((item, i) => (
            <ItemDoHoje
              key={item.id}
              item={item}
              indice={i}
              nova={novas.has(item.id)}
              resolvido={resolvidos.has(item.id)}
              atravessou={atravessados.get(item.id) ?? null}
            />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
