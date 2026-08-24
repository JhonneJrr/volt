import { Badge, Icone } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import type { Categoria, Conta, OrigemTransacao, Transacao } from '../../../types';

const ORIGEM_LABEL: Record<Exclude<OrigemTransacao, 'manual'>, string> = {
  notificacao: 'Automático',
  boleto: 'Boleto',
  banco: 'Banco',
};

export type Grupo = { data: string; itens: Transacao[]; total: number };

/**
 * Agrupa as transações (já ordenadas — desc. aqui em Gastos, asc. em
 * Pendências, Task 3) por dia, preservando a ordem de entrada. Exportada
 * (Task 3) para `ListaDeLancamentos.tsx` reaproveitar em vez de duplicar.
 */
export function agruparPorDia(transacoes: Transacao[]): Grupo[] {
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
  microBolha,
  indiceNoGrupo,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
  /**
   * Teto de custo: só os 3 primeiros itens do PRIMEIRO grupo de dia soltam
   * micro-bolha. Vem por prop, nunca por seletor global — uma lista de 60
   * lançamentos não pode virar 60 animações infinitas.
   */
  microBolha: boolean;
  indiceNoGrupo: number;
}) {
  const cor = categoria?.cor ?? '#8A90A6';
  const legenda = [categoria?.nome ?? 'Sem categoria', conta?.nome].filter(Boolean).join(' · ');
  // Achado da revisão da Task 17 (Important 2): sinal e cor eram
  // incondicionais ("−" / text-negative pra tudo). Inofensivo em
  // `GastosPage` (app pessoal) — ela só lista saída, o ramo `entrada` é
  // inalcançável ali, `useGastosData()` sem `todosOsTipos` sempre filtra
  // `tipo: 'saida'`. Mas em Lançamentos (Volt Empresa), que agora cria os
  // dois tipos, uma entrada de R$ 500 aparecia como "− R$ 500,00" em
  // vermelho — o sinal contrário do que a feature acabou de gravar. Mesmo
  // par de tons que `AddGastoDialog.TipoOpcao` já usa pro seletor
  // (positive/negative).
  const ehEntrada = transacao.tipo === 'entrada';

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
        <span className={cn('num font-semibold', ehEntrada ? 'text-positive' : 'text-negative')}>
          {ehEntrada ? '+' : '−'} {formatBRL(transacao.valor)}
        </span>
        {transacao.origem !== 'manual' ? (
          <Badge variant="neutral" className="py-0.5">
            {ORIGEM_LABEL[transacao.origem]}
          </Badge>
        ) : null}
      </div>
    </>
  );

  // O nó da categoria: a bolha que amarra o item ao Fio, na cor que já colore o
  // ícone do lançamento. Decorativo — o nome da categoria continua escrito na
  // legenda do item, então a cor nunca informa sozinha.
  const no = (
    <span
      aria-hidden
      className="no-categoria"
      data-bolha={microBolha ? String(indiceNoGrupo) : undefined}
      style={{ backgroundColor: cor, color: cor }}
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

  return (
    <li className="relative">
      {no}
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
      {grupos.map((grupo, indiceGrupo) => (
        <section
          key={grupo.data}
          aria-label={`Gastos de ${formatDiaMes(grupo.data)}`}
          className="relative pl-[22px]"
        >
          {/* O Fio: a prumada de correnteza que costura o dia. Absoluto, logo
              zero altura no fluxo; a única medida nova no fluxo é o pl-[22px]
              CONSTANTE desta seção. */}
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
            {/*
              Desvio consciente do mockup: ele pinta a pílula com
              `linear-gradient(90deg, var(--agua-1), var(--agua-2))` e texto
              branco — medido, ≈2,5:1 no tema claro, e `text-shadow` não
              conserta. Aqui a água é a versão SOFT dos mesmos tokens e o texto é
              `--text-primary`: mesma ideia (o total do dia vira um selo de
              água), contraste de sobra.

              `backgroundImage` e não `background`: o CSSOM serializa
              atalho-com-`var()` como string vazia, e o teste lê este valor.
            */}
            <span
              data-pilula-dia
              className="num ml-auto rounded-pill px-2.5 py-[3px] text-[0.7rem] font-bold text-text-primary"
              style={{
                backgroundImage:
                  'linear-gradient(90deg, var(--accent-soft), var(--positive-soft))',
              }}
            >
              {formatBRL(grupo.total)}
            </span>
          </div>
          <ul className="divide-y divide-border-glass">
            {grupo.itens.map((t, indice) => (
              <ItemGasto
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
