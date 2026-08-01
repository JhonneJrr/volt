import { Badge, Button, GlassCard, Icone } from '../../../components/ui';
import { formatBRL, formatPercent, formatQuantidade } from '../../../lib/format';
import { centavosParaReais, posicaoDoAtivo } from '../../../lib/investimentos';
import type { Ativo, ClasseAtivo } from '../../../types';

/** Rótulo escrito da classe — o Badge não pode informar só por cor/forma. */
const ROTULO_CLASSE: Record<ClasseAtivo, string> = {
  acao: 'Ação',
  fii: 'FII',
  cripto: 'Cripto',
};

const ICONE_CLASSE: Record<ClasseAtivo, string> = {
  acao: 'trending-up',
  fii: 'landmark',
  cripto: 'gem',
};

const COR_CLASSE: Record<ClasseAtivo, string> = {
  acao: 'var(--color-accent)',
  fii: 'var(--color-positive)',
  cripto: '#F2A03D',
};

export type CardAtivoProps = {
  ativo: Ativo;
  /** Preço atual por unidade em REAIS, já resolvido com `precoDeCotacao`. */
  preco: number | null;
  /** Variação do dia em pontos percentuais, quando a fonte informa. */
  variacaoPct?: number | null;
  onEditar: () => void;
};

/** Uma linha "rótulo · valor" do miolo do card. */
function Linha({ rotulo, valor, mono = true }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs text-text-secondary">{rotulo}</span>
      <span className={'text-sm text-text-primary' + (mono ? ' tabular-nums' : '')}>{valor}</span>
    </div>
  );
}

/**
 * Boia de UM ativo da carteira: posição, preço médio, preço atual e resultado.
 *
 * TRÊS REGRAS que este card existe para cumprir:
 *
 * 1. Todo valor devolvido por `lib/investimentos` está em CENTAVOS INTEIROS —
 *    daí o `centavosParaReais` antes de todo `formatBRL`.
 * 2. `resultadoPct` é BASE 100: sem `{ base100: true }` um lucro de 12,5%
 *    apareceria como "1250%".
 * 3. Sem cotação a posição vale o preço médio e o resultado é ZERO — mas isso
 *    NÃO é empate de mercado, e por isso a ausência vem ESCRITA ("Cotação
 *    indisponível"), nunca deduzida de uma cor apagada. Pela mesma razão, lucro
 *    e prejuízo trazem a palavra junto do sinal: cor não é o único portador.
 */
export function CardAtivo({ ativo, preco, variacaoPct, onEditar }: CardAtivoProps) {
  const pos = posicaoDoAtivo(ativo, preco);
  const cor = COR_CLASSE[ativo.classe];

  const ganhou = pos.resultadoCentavos > 0;
  const perdeu = pos.resultadoCentavos < 0;
  const rotuloResultado = pos.cotacaoAusente
    ? 'Sem cotação'
    : ganhou
      ? 'Lucro'
      : perdeu
        ? 'Prejuízo'
        : 'No zero a zero';

  const classeResultado = pos.cotacaoAusente
    ? 'text-text-secondary'
    : ganhou
      ? 'text-positive'
      : perdeu
        ? 'text-negative'
        : 'text-text-secondary';

  return (
    <GlassCard data-ativo={ativo.ticker} className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm"
            style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}45` }}
          >
            <Icone nome={ICONE_CLASSE[ativo.classe]} size={22} style={{ color: cor }} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold uppercase text-text-primary">
              {ativo.ticker}
            </h3>
            <p className="truncate text-xs text-text-muted">{ativo.nome}</p>
          </div>
        </div>
        <Badge className="shrink-0">{ROTULO_CLASSE[ativo.classe]}</Badge>
      </div>

      <div className="flex flex-col gap-1.5">
        <Linha rotulo="Quantidade" valor={formatQuantidade(ativo.quantidade)} />
        <Linha rotulo="Preço médio" valor={formatBRL(ativo.preco_medio)} />
        <Linha
          rotulo="Preço atual"
          valor={preco === null ? '—' : formatBRL(preco)}
          mono={preco !== null}
        />
        <Linha
          rotulo="Investido"
          valor={formatBRL(centavosParaReais(pos.investidoCentavos))}
        />
      </div>

      <div className="flex items-end justify-between gap-2 border-t border-border-glass pt-3">
        <div className="min-w-0">
          <p className="text-xs text-text-secondary">Valor atual</p>
          <p className="num text-lg font-bold leading-tight text-text-primary">
            {formatBRL(centavosParaReais(pos.atualCentavos))}
          </p>
        </div>
        <div className={'min-w-0 text-right ' + classeResultado}>
          <p className="text-xs font-semibold">{rotuloResultado}</p>
          {pos.cotacaoAusente ? null : (
            <p className="text-sm font-semibold tabular-nums">
              {formatBRL(centavosParaReais(pos.resultadoCentavos))} ·{' '}
              {formatPercent(pos.resultadoPct, { base100: true, sinal: true })}
            </p>
          )}
        </div>
      </div>

      {pos.cotacaoAusente ? (
        <p
          data-sem-cotacao
          className="rounded-glass-sm border border-border-glass bg-surface px-3 py-2 text-xs text-text-secondary"
        >
          <strong className="font-semibold">Cotação indisponível.</strong> A posição está pelo
          preço médio que você informou — o resultado ainda não pôde ser calculado.
        </p>
      ) : variacaoPct !== null && variacaoPct !== undefined && Number.isFinite(variacaoPct) ? (
        <p className="text-xs text-text-muted">
          {variacaoPct >= 0 ? 'Subiu' : 'Caiu'}{' '}
          <span className="tabular-nums">
            {formatPercent(variacaoPct, { base100: true, sinal: true })}
          </span>{' '}
          hoje
        </p>
      ) : null}

      <Button
        size="sm"
        variant="secondary"
        fullWidth
        onClick={onEditar}
        aria-label={`Editar ${ativo.ticker} — ${ativo.nome}`}
        className="mt-auto"
      >
        Editar posição
      </Button>
    </GlassCard>
  );
}
