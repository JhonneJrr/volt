import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { GlassCard } from '../../../../components/ui';
import { paths } from '../../../../routes/paths';
import { useInsightProativo } from '../../../consultor/useInsightProativo';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';

/**
 * O cartão do Consultor no Painel (1.5) — só para quem tem `usar_consultor`.
 *
 * 🔴 E UM COMPONENTE porque `useInsightProativo` dispara CINCO consultas
 * (transações, categorias, orçamentos, metas, aportes). Deixá-lo na página e só
 * esconder o cartão faria um cargo sem o verbo pagar por todas elas — e, desde
 * a 0071, três delas voltariam vazias de qualquer forma.
 */
export function BlocoDoConsultor() {
  const { insight } = useInsightProativo();
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4">
      <RotuloDeMicroprocesso codigo="1.5" texto="consultor" />
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          <Sparkles size={18} strokeWidth={2} />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Consultor Volt</h2>
          <p className="text-xs text-text-muted">{insight ? 'Insight do dia' : 'Sempre disponível'}</p>
        </div>
      </div>
      <p className="text-sm text-text-secondary">
        {insight
          ? insight.texto
          : 'Pergunte ao Consultor sobre o fluxo de caixa, as pendências ou o orçamento do mês.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to={paths.empresaConsultor}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          {insight ? 'Perguntar sobre isso' : 'Abrir o Consultor'}
        </Link>
      </div>
    </GlassCard>
  );
}
