import { Badge, Icone } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import type { Categoria, Conta, OrigemTransacao, Transacao } from '../../../types';

const ORIGEM_LABEL: Record<Exclude<OrigemTransacao, 'manual'>, string> = {
  notificacao: 'Automático',
  boleto: 'Boleto',
  banco: 'Banco',
};

type Grupo = { data: string; itens: Transacao[]; total: number };

/** Agrupa as transações (já ordenadas desc.) por dia, preservando a ordem. */
function agruparPorDia(transacoes: Transacao[]): Grupo[] {
  const grupos: Grupo[] = [];
  const indicePorData = new Map<string, number>();
  for (const t of transacoes) {
    let idx = indicePorData.get(t.data);
    if (idx === undefined) {
      idx = grupos.length;
      indicePorData.set(t.data, idx);
      grupos.push({ data: t.data, itens: [], total: 0 });
    }
    grupos[idx].itens.push(t);
    grupos[idx].total += t.valor;
  }
  return grupos;
}

export type ListaGastosProps = {
  transacoes: Transacao[];
  categoriaPorId: Map<string, Categoria>;
  contaPorId: Map<string, Conta>;
  /** Ao acionar um item, abre o diálogo em modo edição daquele lançamento. */
  onEditar?: (transacao: Transacao) => void;
};

function ItemGasto({
  transacao,
  categoria,
  conta,
  onEditar,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
}) {
  const cor = categoria?.cor ?? '#8A90A6';
  const legenda = [categoria?.nome ?? 'Sem categoria', conta?.nome].filter(Boolean).join(' · ');

  const conteudo = (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm text-lg"
        style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
      >
        <Icone nome={categoria?.icone ?? 'tag'} size={20} style={{ color: cor }} />
      </span>

      <div className="min-w-0 flex-1 text-left">
        <p className="truncate font-medium text-text-primary">{transacao.descricao}</p>
        <p className="truncate text-xs text-text-muted">{legenda}</p>
      </div>

      <div className="flex flex-col items-end gap-1">
        <span className="font-semibold tabular-nums text-negative">
          − {formatBRL(transacao.valor)}
        </span>
        {transacao.origem !== 'manual' ? (
          <Badge variant="neutral" className="py-0.5">
            {ORIGEM_LABEL[transacao.origem]}
          </Badge>
        ) : null}
      </div>
    </>
  );

  if (!onEditar) {
    return <li className="flex items-center gap-3 py-3">{conteudo}</li>;
  }

  return (
    <li>
      <button
        type="button"
        onClick={() => onEditar(transacao)}
        aria-label={`Editar gasto ${transacao.descricao}, ${formatBRL(transacao.valor)}`}
        className={cn(
          'flex w-full items-center gap-3 rounded-glass-sm px-1 py-3 text-left',
          'transition-colors duration-[var(--duration-fast)] ease-glass',
          'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        {conteudo}
      </button>
    </li>
  );
}

export function ListaGastos({ transacoes, categoriaPorId, contaPorId, onEditar }: ListaGastosProps) {
  const grupos = agruparPorDia(transacoes);

  return (
    <div className="flex flex-col gap-5">
      {grupos.map((grupo) => (
        <section key={grupo.data} aria-label={`Gastos de ${formatDiaMes(grupo.data)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {formatDiaMes(grupo.data)}
            </h3>
            <span className="text-xs tabular-nums text-text-muted">
              {formatBRL(grupo.total)}
            </span>
          </div>
          <ul className="divide-y divide-border-glass">
            {grupo.itens.map((t) => (
              <ItemGasto
                key={t.id}
                transacao={t}
                categoria={t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined}
                conta={contaPorId.get(t.conta_id)}
                onEditar={onEditar}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
