import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Badge, GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatPercent } from '../../../lib/format';
import { variacao } from '../../../lib/agregacao';

export interface MedidoresDaDreProps {
  receita: number;
  despesa: number;
  saldo: number;
  receitaAnterior: number;
  despesaAnterior: number;
  saldoAnterior: number;
  /** Rótulo do mês de comparação, minúsculo: "julho". */
  rotuloAnterior: string;
  quantidadeDeSetores: number;
  /**
   * A consulta do mês anterior (`itensAnteriores`, `DrePage`) ainda não
   * resolveu ou falhou — achado da revisão final da Fase B. Sem este flag, o
   * medidor "Resultado" mostra `VS. JULHO R$ 0,00` (o valor anterior chega
   * `0` porque a query falhou, não porque o mês anterior fechou zerado) — um
   * número FALSO. Com o flag, a nota vira `VS. JULHO —`. Os selos de
   * variação não precisam do flag: `variacao(atual, 0)` já devolve `null`
   * sozinho, e `SeloVariacao` já trata `null` como "—".
   */
  comparacaoIndisponivel?: boolean;
}

/** Ponto percentual, sempre em módulo: `0,026` → "2,6 p.p.". A margem compara em
 * PONTOS percentuais, não em variação relativa (Global Constraints do brief). */
const ppFormatter = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function formatPP(fracao: number): string {
  return `${ppFormatter.format(Math.abs(fracao) * 100)} p.p.`;
}

/**
 * O selo de variação em pill de cada medidor. `cresceEhBom` decide a cor: em
 * Despesas crescer é RUIM, então um `+1,9%` pinta vermelho — a MESMA seta
 * para cima que em Receita pintaria verde. `null` (de `variacao()`, anterior
 * zero) pinta "—", nunca `Infinity%`.
 */
function SeloVariacao({
  valor,
  cresceEhBom,
  formatar,
}: {
  valor: number | null;
  cresceEhBom: boolean;
  formatar: (valor: number) => string;
}) {
  if (valor === null) {
    return (
      <Badge variant="neutral" className="px-2 py-0.5 text-[10px] font-bold">
        —
      </Badge>
    );
  }
  const cresceu = valor >= 0;
  const bom = cresceu === cresceEhBom;
  const Icone = cresceu ? ArrowUp : ArrowDown;
  return (
    <Badge variant={bom ? 'positive' : 'negative'} className="gap-[3px] px-2 py-0.5 text-[10px] font-bold">
      <Icone aria-hidden className="size-[9px]" strokeWidth={2.5} />
      {formatar(valor)}
    </Badge>
  );
}

/** Faixa de cor de 3px à esquerda de cada cartão — geometria do canvas aprovado. */
const FAIXA_CLASSES = {
  accent: 'bg-accent',
  positive: 'bg-positive',
  negative: 'bg-negative',
} as const;

function Medidor({
  testId,
  faixa,
  rotulo,
  valor,
  valorClasse,
  selo,
  nota,
}: {
  testId: string;
  faixa: keyof typeof FAIXA_CLASSES;
  rotulo: ReactNode;
  valor: string;
  valorClasse?: string;
  selo: ReactNode;
  nota: string;
}) {
  return (
    // Altura fixa (98px) medida no canvas aprovado -- os quatro cartões
    // ficam no mesmo grid, sem o conteúdo variável de cada um "respirar"
    // alturas diferentes.
    <GlassCard padding="none" className="flex h-[98px] overflow-hidden">
      <span aria-hidden className={cn('w-[3px] shrink-0', FAIXA_CLASSES[faixa])} />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-4 py-3">
        <span className="num font-dado text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
          {rotulo}
        </span>
        <span data-testid={testId} className={cn('num font-numero text-[26px] font-bold', valorClasse ?? 'text-text-primary')}>
          {valor}
        </span>
        <div className="flex items-center gap-1.5">
          {selo}
          <span className="num font-dado text-[9.5px] tracking-[0.04em] text-text-muted">{nota}</span>
        </div>
      </div>
    </GlassCard>
  );
}

/**
 * A faixa de topo da DRE (microprocesso `2.3`, Fase B): quatro medidores —
 * Resultado, Margem, Receita, Despesas — SEMPRE da empresa inteira, nunca do
 * setor filtrado (Task 4 filtra a tabela e o cartão de despesa, não isto
 * aqui). O rótulo do primeiro medidor diz essa regra por escrito, porque
 * filtrar o topo em silêncio mentiria sobre o que ele mostra.
 *
 * Cada número vem pronto (`resultado`/`resultadoPorSetor` de quem chama);
 * este componente só formata e decide cor — nenhuma soma acontece aqui.
 */
export function MedidoresDaDre(p: MedidoresDaDreProps) {
  const margem = p.receita > 0 ? p.saldo / p.receita : null;
  const margemAnterior = p.receitaAnterior > 0 ? p.saldoAnterior / p.receitaAnterior : null;
  const deltaMargemPP = margem !== null && margemAnterior !== null ? margem - margemAnterior : null;
  const despesaSobreReceita = p.receita > 0 ? p.despesa / p.receita : null;

  return (
    <div data-testid="dre-faixa-medidores" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Medidor
        testId="dre-medidor-resultado"
        faixa="accent"
        rotulo="Resultado do período · empresa inteira"
        valor={formatBRL(p.saldo)}
        valorClasse={p.saldo >= 0 ? 'text-positive' : 'text-negative'}
        selo={
          <SeloVariacao
            valor={variacao(p.saldo, p.saldoAnterior)}
            cresceEhBom
            formatar={(v) => formatPercent(Math.abs(v))}
          />
        }
        nota={`VS. ${p.rotuloAnterior.toUpperCase()} ${p.comparacaoIndisponivel ? '—' : formatBRL(p.saldoAnterior)}`}
      />
      <Medidor
        testId="dre-medidor-margem"
        faixa="positive"
        rotulo="Margem líquida"
        valor={margem !== null ? formatPercent(margem) : '—'}
        selo={<SeloVariacao valor={deltaMargemPP} cresceEhBom formatar={formatPP} />}
        nota={margemAnterior !== null ? `ERA ${formatPercent(margemAnterior)}` : 'ERA —'}
      />
      <Medidor
        testId="dre-medidor-receita"
        faixa="accent"
        rotulo="Receita"
        valor={formatBRL(p.receita)}
        selo={
          <SeloVariacao
            valor={variacao(p.receita, p.receitaAnterior)}
            cresceEhBom
            formatar={(v) => formatPercent(Math.abs(v))}
          />
        }
        nota={`${p.quantidadeDeSetores} SETOR${p.quantidadeDeSetores === 1 ? '' : 'ES'}`}
      />
      <Medidor
        testId="dre-medidor-despesas"
        faixa="negative"
        rotulo="Despesas"
        valor={formatBRL(p.despesa)}
        selo={
          <SeloVariacao
            valor={variacao(p.despesa, p.despesaAnterior)}
            cresceEhBom={false}
            formatar={(v) => formatPercent(Math.abs(v))}
          />
        }
        nota={despesaSobreReceita !== null ? `${formatPercent(despesaSobreReceita)} DA RECEITA` : '—'}
      />
    </div>
  );
}
