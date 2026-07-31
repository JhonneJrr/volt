import { Badge, Icone } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import type { Categoria, Conta, OrigemTransacao, Transacao } from '../../../types';

const ORIGEM_LABEL: Record<Exclude<OrigemTransacao, 'manual'>, string> = {
  notificacao: 'Automático',
  boleto: 'Boleto',
  banco: 'Banco',
};

type Grupo = { data: string; itens: Transacao[]; saldo: number };

/** Agrupa as movimentações (já ordenadas desc.) por dia; total do dia = líquido. */
function agruparPorDia(transacoes: Transacao[]): Grupo[] {
  const grupos: Grupo[] = [];
  const indicePorData = new Map<string, number>();
  for (const t of transacoes) {
    let idx = indicePorData.get(t.data);
    if (idx === undefined) {
      idx = grupos.length;
      indicePorData.set(t.data, idx);
      grupos.push({ data: t.data, itens: [], saldo: 0 });
    }
    grupos[idx].itens.push(t);
    grupos[idx].saldo += t.tipo === 'entrada' ? t.valor : -t.valor;
  }
  return grupos;
}

/** Formata o líquido do dia com sinal explícito. */
function formatLiquido(valor: number): string {
  const sinal = valor > 0 ? '+ ' : valor < 0 ? '− ' : '';
  return `${sinal}${formatBRL(Math.abs(valor))}`;
}

export type ListaMovimentacoesProps = {
  transacoes: Transacao[];
  categoriaPorId: Map<string, Categoria>;
  contaPorId: Map<string, Conta>;
  /** Ao acionar um item, abre o diálogo em modo edição daquele lançamento. */
  onEditar?: (transacao: Transacao) => void;
};

function ItemMovimentacao({
  transacao,
  categoria,
  conta,
  onEditar,
  microBolha,
  indiceNoGrupo,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
  /** Teto de custo: só os 3 primeiros itens do PRIMEIRO grupo de dia. */
  microBolha: boolean;
  indiceNoGrupo: number;
}) {
  const entrada = transacao.tipo === 'entrada';
  const cor = categoria?.cor ?? '#8A90A6';
  // Entrada é dinheiro subindo: o nó dela é sempre positivo, mesmo sem categoria.
  const corDoNo = entrada ? 'var(--positive)' : cor;
  const legenda = [categoria?.nome ?? 'Sem categoria', conta?.nome]
    .filter(Boolean)
    .join(' · ');

  const conteudo = (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm"
        style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
      >
        <Icone
          nome={categoria?.icone ?? (entrada ? 'banknote' : 'tag')}
          size={20}
          style={{ color: categoria?.cor ?? undefined }}
        />
      </span>

      <div className="min-w-0 flex-1 text-left">
        <p className="truncate font-medium text-text-primary">{transacao.descricao}</p>
        <p className="truncate text-xs text-text-muted">{legenda}</p>
      </div>

      <div className="flex flex-col items-end gap-1">
        <span className={'num font-semibold ' + (entrada ? 'text-positive' : 'text-negative')}>
          {entrada ? '+ ' : '− '}
          {formatBRL(transacao.valor)}
        </span>
        {transacao.origem !== 'manual' ? (
          <Badge variant="neutral" className="py-0.5">
            {ORIGEM_LABEL[transacao.origem]}
          </Badge>
        ) : null}
      </div>
    </>
  );

  // O nó que amarra o item ao Fio. Decorativo: o tipo do lançamento continua
  // escrito no sinal do valor e no rótulo do botão, então a cor nunca informa
  // sozinha.
  const no = (
    <span
      aria-hidden
      className="no-categoria"
      data-bolha={microBolha ? String(indiceNoGrupo) : undefined}
      style={{ backgroundColor: corDoNo, color: corDoNo }}
    />
  );

  if (!onEditar) {
    return (
      <li className="relative flex items-center gap-3 py-3">
        {no}
        {conteudo}
      </li>
    );
  }

  const rotulo = `Editar ${entrada ? 'entrada' : 'saída'} ${transacao.descricao}, ${formatBRL(
    transacao.valor,
  )}`;

  return (
    <li className="relative">
      {no}
      <button
        type="button"
        onClick={() => onEditar(transacao)}
        aria-label={rotulo}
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

export function ListaMovimentacoes({
  transacoes,
  categoriaPorId,
  contaPorId,
  onEditar,
}: ListaMovimentacoesProps) {
  const grupos = agruparPorDia(transacoes);

  return (
    <div className="flex flex-col gap-5">
      {grupos.map((grupo, indiceGrupo) => (
        <section
          key={grupo.data}
          aria-label={`Movimentações de ${formatDiaMes(grupo.data)}`}
          className="relative pl-[22px]"
        >
          {/* O Fio: a prumada que costura o dia. Absoluto, logo zero altura no
              fluxo; a única medida nova no fluxo é o pl-[22px] CONSTANTE. */}
          <span
            aria-hidden
            className="absolute bottom-[4px] left-[7px] top-[26px] w-0.5 rounded-full opacity-50"
            style={{ backgroundImage: 'linear-gradient(180deg, var(--accent), var(--positive))' }}
          />
          <div className="-ml-[22px] mb-2 flex items-center gap-2">
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-full"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 35% 30%, var(--accent), var(--positive))',
                boxShadow: '0 0 0 3px var(--accent-soft)',
              }}
            />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {formatDiaMes(grupo.data)}
            </h3>
            {/* O líquido do dia mantém sinal E cor: aqui a cor carrega
                informação que a pílula de água apagaria. */}
            <span
              className={
                'num ml-auto text-xs ' +
                (grupo.saldo > 0
                  ? 'text-positive'
                  : grupo.saldo < 0
                    ? 'text-negative'
                    : 'text-text-muted')
              }
            >
              {formatLiquido(grupo.saldo)}
            </span>
          </div>
          <ul className="divide-y divide-border-glass">
            {grupo.itens.map((t, indice) => (
              <ItemMovimentacao
                key={t.id}
                transacao={t}
                categoria={t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined}
                conta={contaPorId.get(t.conta_id)}
                onEditar={onEditar}
                microBolha={indiceGrupo === 0 && indice < 3}
                indiceNoGrupo={indice}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
