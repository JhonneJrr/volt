import { GlassCard, Button } from '../../../components/ui';
import { formatBRL, formatData } from '../../../lib/format';
import type { ChatMessage, PropostaLancamento } from '../types';

type PropostaCardProps = {
  proposta: PropostaLancamento;
  status: ChatMessage['propostaStatus'];
  onConfirmar: () => void;
  onDescartar: () => void;
  /** Desabilita as ações enquanto uma gravação/conversa está em andamento. */
  ocupado: boolean;
};

const TIPO_LABEL: Record<PropostaLancamento['tipo'], string> = {
  entrada: 'Entrada',
  saida: 'Saída',
};

/**
 * Card de confirmação inline exibido quando a IA sugere um lançamento por
 * linguagem natural. Só ao Confirmar é que se grava (via `useCriarTransacao`);
 * Descartar não escreve nada. Após a decisão, os botões dão lugar a um selo.
 */
export function PropostaCard({
  proposta,
  status,
  onConfirmar,
  onDescartar,
  ocupado,
}: PropostaCardProps) {
  const tipoLabel = TIPO_LABEL[proposta.tipo];
  const decidido = status !== undefined;

  return (
    <GlassCard
      strong
      padding="sm"
      className="mt-2 flex flex-col gap-3"
      aria-label="Proposta de lançamento"
    >
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
          Confirmar lançamento?
        </p>
        <p className="text-sm font-semibold text-text-primary">
          {proposta.descricao}
        </p>
        <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
          <div className="flex items-center gap-1">
            <dt className="sr-only">Tipo</dt>
            <dd
              className={
                proposta.tipo === 'entrada' ? 'text-positive' : 'text-negative'
              }
            >
              {tipoLabel}
            </dd>
          </div>
          <span aria-hidden className="text-text-muted">
            ·
          </span>
          <div className="flex items-center gap-1">
            <dt className="sr-only">Valor</dt>
            <dd className="font-semibold text-text-primary">
              {formatBRL(proposta.valor)}
            </dd>
          </div>
          <span aria-hidden className="text-text-muted">
            ·
          </span>
          <div className="flex items-center gap-1">
            <dt className="sr-only">Categoria</dt>
            <dd>{proposta.categoria_nome}</dd>
          </div>
          <span aria-hidden className="text-text-muted">
            ·
          </span>
          <div className="flex items-center gap-1">
            <dt className="sr-only">Data</dt>
            <dd>{formatData(proposta.data)}</dd>
          </div>
        </dl>
      </div>

      {decidido ? (
        <p
          className={
            status === 'confirmada'
              ? 'text-sm font-medium text-positive'
              : 'text-sm font-medium text-text-muted'
          }
        >
          {status === 'confirmada' ? 'Lançamento registrado ✅' : 'Proposta descartada'}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onConfirmar} disabled={ocupado}>
            Confirmar
          </Button>
          <Button size="sm" variant="secondary" onClick={onDescartar} disabled={ocupado}>
            Descartar
          </Button>
        </div>
      )}
    </GlassCard>
  );
}
