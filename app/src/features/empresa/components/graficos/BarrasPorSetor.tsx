/** @jsxImportSource react */
import { cn } from '../../../../components/ui';
import { formatarPercentual } from '../painel/formatacaoDoPainel';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { EstadoVazioRecorte } from '../EstadoVazioRecorte';
import { BarraAnimada } from './BarraAnimada';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * Gasto por setor (spec §6.4; `2.3`): só saídas, do maior para o menor, com o
 * balde "Sem setor". A honestidade do recorte (achado A2) continua: escopo
 * `setor` diz qual setor a pessoa vê.
 */
export function BarrasPorSetor({
  linhas,
  setorDoRecorte,
  destinoNoToque = null,
}: {
  linhas: readonly { chave: string; nome: string; total: NumeroChave; fracao: number }[];
  setorDoRecorte: string | null;
  destinoNoToque?: string | null;
}) {
  const maximo = Math.max(0, ...linhas.map((l) => l.fracao));
  const nomes = linhas.map((l) => `${l.nome}: ${l.total.texto}, ${formatarPercentual(l.fracao)} do total`);
  return (
    <div data-testid="gasto-por-setor" className="flex flex-col gap-3">
      {linhas.length === 0 ? (
        <EstadoVazioRecorte setorNome={setorDoRecorte} mensagem="Nenhuma saída lançada neste mês." />
      ) : (
        <ListaNavegavel rotulo="Gasto por setor" nomes={nomes} destinoNoToque={destinoNoToque}>
          {({ ativo, aoApontar }) => (
            <ul className="flex flex-col gap-2">
              {linhas.map((l, i) => (
                <li
                  key={l.chave}
                  className={cn(
                    'grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-xs transition-opacity duration-[var(--duration-fast)]',
                    ativo !== null && ativo !== i ? 'opacity-60' : '',
                  )}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                >
                  <span className="truncate text-text-primary">{l.nome}</span>
                  <span
                    className={cn(
                      'h-3 origin-center transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                      ativo === i ? 'scale-y-125' : ativo !== null ? 'scale-y-90' : '',
                    )}
                  >
                    <BarraAnimada eixo="x" fracao={maximo > 0 ? l.fracao / maximo : 0} indice={i} tom="negativo" destacada={ativo === i} />
                  </span>
                  <span className="num font-dado text-text-secondary">
                    {l.total.texto} · {formatarPercentual(l.fracao)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ListaNavegavel>
      )}
      {setorDoRecorte !== null ? (
        <p data-testid="gasto-por-setor-rodape" className="border-t border-border-glass pt-3 text-xs text-text-secondary">
          Você vê o setor {setorDoRecorte}
        </p>
      ) : null}
    </div>
  );
}
