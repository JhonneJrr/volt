/** @jsxImportSource react */
import { cn } from '../../../../components/ui';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { BarraAnimada } from './BarraAnimada';
import { rotuloDeEstouro } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

/** Orçado × realizado por centro (spec §6.11; `2.6`): o trilho é o orçado; a barra, o realizado. */
export function OrcadoPorCentro({
  centros,
  destinoNoToque = null,
}: {
  centros: readonly { chave: string; nome: string; orcado: NumeroChave; realizado: NumeroChave; fracao: number; estourou: boolean }[];
  destinoNoToque?: string | null;
}) {
  const nomes = centros.map(
    (c) => `${c.nome}: realizado ${c.realizado.texto} de ${c.orcado.texto} orçado${c.estourou ? ', acima do teto' : ''}`,
  );
  return (
    <ListaNavegavel rotulo="Orçado e realizado por centro" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <ul data-grafico="orcado-por-centro" className="flex flex-col gap-2">
          {centros.map((c, i) => {
            const estouro = rotuloDeEstouro(c.fracao);
            return (
              <li
                key={c.chave}
                className={cn(
                  'grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-xs transition-opacity duration-[var(--duration-fast)]',
                  ativo !== null && ativo !== i ? 'opacity-60' : '',
                )}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') aoApontar(i);
                }}
                onPointerLeave={() => aoApontar(null)}
              >
                <span className="truncate text-text-primary">{c.nome}</span>
                <span
                  className={cn(
                    'h-3 origin-center rounded-[2px] bg-surface-sunken transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                    ativo === i ? 'scale-y-125' : ativo !== null ? 'scale-y-90' : '',
                  )}
                >
                  <BarraAnimada eixo="x" fracao={c.fracao} indice={i} tom={c.estourou ? 'negativo' : 'acento'} destacada={ativo === i} />
                </span>
                <span className={cn('num font-dado', c.estourou ? 'text-negative' : 'text-text-secondary')}>
                  {c.realizado.texto}
                  {estouro !== null ? <span className="ml-1 font-semibold">{estouro}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </ListaNavegavel>
  );
}
