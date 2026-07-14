import type { ReactNode } from 'react';
import { GlassCard, Button } from '../../../components/ui';
import { formatBRL, formatData } from '../../../lib/format';
import type { StatusMeta } from '../../../types';
import type {
  ChatMessage,
  Proposta,
  PropostaAjusteMeta,
  PropostaAporte,
  PropostaCriarMeta,
  PropostaLancamento,
} from '../types';

type PropostaCardProps = {
  proposta: Proposta;
  status: ChatMessage['propostaStatus'];
  onConfirmar: () => void;
  onDescartar: () => void;
  /** Desabilita as ações enquanto uma gravação/conversa está em andamento. */
  ocupado: boolean;
};

const TIPO_TRANSACAO_LABEL: Record<PropostaLancamento['tipo'], string> = {
  entrada: 'Entrada',
  saida: 'Saída',
};

const STATUS_META_LABEL: Record<StatusMeta, string> = {
  ativa: 'Ativa',
  concluida: 'Concluída',
  arquivada: 'Arquivada',
};

/** Título "Confirmar …?" por tipo de proposta. */
const TITULO: Record<Proposta['tipo'], string> = {
  transacao: 'Confirmar lançamento?',
  aporte: 'Confirmar aporte?',
  meta: 'Criar meta?',
  ajuste_meta: 'Ajustar meta?',
};

/** Texto do selo verde após confirmar, por tipo. */
const SELO_CONFIRMADA: Record<Proposta['tipo'], string> = {
  transacao: 'Lançamento registrado ✅',
  aporte: 'Aporte registrado ✅',
  meta: 'Meta criada ✅',
  ajuste_meta: 'Meta atualizada ✅',
};

/** Um "chip" do corpo do card: rótulo acessível + valor. */
function Campo({ rotulo, children, destaque }: { rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <dt className="sr-only">{rotulo}</dt>
      <dd className={destaque ? 'font-semibold text-text-primary' : undefined}>{children}</dd>
    </div>
  );
}

/** Separador "·" entre chips. */
function Ponto() {
  return (
    <span aria-hidden className="text-text-muted">
      ·
    </span>
  );
}

function CorpoTransacao({ dados }: { dados: PropostaLancamento }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">{dados.descricao}</p>
      <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
        <div className="flex items-center gap-1">
          <dt className="sr-only">Tipo</dt>
          <dd className={dados.tipo === 'entrada' ? 'text-positive' : 'text-negative'}>
            {TIPO_TRANSACAO_LABEL[dados.tipo]}
          </dd>
        </div>
        <Ponto />
        <Campo rotulo="Valor" destaque>
          {formatBRL(dados.valor)}
        </Campo>
        <Ponto />
        <Campo rotulo="Categoria">{dados.categoria_nome}</Campo>
        <Ponto />
        <Campo rotulo="Data">{formatData(dados.data)}</Campo>
      </dl>
    </div>
  );
}

function CorpoAporte({ dados }: { dados: PropostaAporte }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">Aporte em {dados.meta_nome}</p>
      <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
        <Campo rotulo="Valor" destaque>
          {formatBRL(dados.valor)}
        </Campo>
        <Ponto />
        <Campo rotulo="Data">{formatData(dados.data)}</Campo>
        {dados.observacao ? (
          <>
            <Ponto />
            <Campo rotulo="Observação">{dados.observacao}</Campo>
          </>
        ) : null}
      </dl>
    </div>
  );
}

function CorpoMeta({ dados }: { dados: PropostaCriarMeta }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">{dados.nome}</p>
      <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
        <Campo rotulo="Valor-alvo" destaque>
          {formatBRL(dados.valor_alvo)}
        </Campo>
        <Ponto />
        <Campo rotulo="Prazo">{dados.prazo ? formatData(dados.prazo) : 'Sem prazo'}</Campo>
      </dl>
    </div>
  );
}

/** Formata um campo de meta (atual/novo) para exibição no de→para do ajuste. */
function valorCampoMeta(campo: keyof PropostaAjusteMeta['atual'], valor: unknown): string {
  if (campo === 'valor_alvo') return formatBRL(Number(valor));
  if (campo === 'prazo') return valor ? formatData(String(valor)) : 'Sem prazo';
  if (campo === 'status') return STATUS_META_LABEL[valor as StatusMeta];
  return String(valor ?? '');
}

const ROTULO_CAMPO_META: Record<keyof PropostaAjusteMeta['atual'], string> = {
  nome: 'Nome',
  valor_alvo: 'Alvo',
  prazo: 'Prazo',
  status: 'Status',
};

function CorpoAjusteMeta({ dados }: { dados: PropostaAjusteMeta }) {
  const campos = Object.keys(dados.alteracoes) as (keyof PropostaAjusteMeta['atual'])[];
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">{dados.meta_nome}</p>
      <dl className="flex flex-col gap-1 text-sm text-text-secondary">
        {campos.map((campo) => (
          <div key={campo} className="flex flex-wrap items-center gap-1.5">
            <dt className="text-text-muted">{ROTULO_CAMPO_META[campo]}:</dt>
            <dd className="line-through decoration-text-muted/60">{valorCampoMeta(campo, dados.atual[campo])}</dd>
            <span aria-hidden className="text-text-muted">
              →
            </span>
            <dd className="font-semibold text-text-primary">
              {valorCampoMeta(campo, dados.alteracoes[campo])}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CorpoProposta({ proposta }: { proposta: Proposta }) {
  switch (proposta.tipo) {
    case 'transacao':
      return <CorpoTransacao dados={proposta.dados} />;
    case 'aporte':
      return <CorpoAporte dados={proposta.dados} />;
    case 'meta':
      return <CorpoMeta dados={proposta.dados} />;
    case 'ajuste_meta':
      return <CorpoAjusteMeta dados={proposta.dados} />;
  }
}

/**
 * Card de confirmação inline exibido quando a IA sugere uma ação por linguagem
 * natural (lançamento, aporte, criar/ajustar meta). Só ao Confirmar é que se
 * grava; Descartar não escreve nada. Após a decisão, os botões dão lugar a um selo.
 * O corpo do card varia por `proposta.tipo`; a moldura é comum a todos.
 */
export function PropostaCard({
  proposta,
  status,
  onConfirmar,
  onDescartar,
  ocupado,
}: PropostaCardProps) {
  const decidido = status !== undefined;

  return (
    <GlassCard strong padding="sm" className="mt-2 flex flex-col gap-3" aria-label="Proposta de ação">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{TITULO[proposta.tipo]}</p>
        <CorpoProposta proposta={proposta} />
      </div>

      {decidido ? (
        <p
          className={
            status === 'confirmada'
              ? 'text-sm font-medium text-positive'
              : 'text-sm font-medium text-text-muted'
          }
        >
          {status === 'confirmada' ? SELO_CONFIRMADA[proposta.tipo] : 'Proposta descartada'}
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
