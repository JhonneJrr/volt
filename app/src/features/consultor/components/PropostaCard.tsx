import type { ReactNode } from 'react';
import { GlassCard, Button, cn } from '../../../components/ui';
import { formatBRL, formatData } from '../../../lib/format';
import type { StatusMeta, TipoTransacao } from '../../../types';
import type {
  Proposta,
  PropostaAjusteMeta,
  PropostaAporte,
  PropostaCriarMeta,
  PropostaEdicaoTransacao,
  PropostaEsquecerFato,
  PropostaExclusaoTransacao,
  PropostaLancamento,
  PropostaLembrarFato,
  PropostaOrcamento,
} from '../types';

type PropostaCardProps = {
  proposta: Proposta;
  /** Status após a decisão do usuário; `undefined` enquanto pendente. */
  status?: 'confirmada' | 'descartada';
  onConfirmar: () => void;
  onDescartar: () => void;
  /** Desabilita as ações enquanto uma gravação/conversa está em andamento. */
  ocupado: boolean;
};

const TIPO_TRANSACAO_LABEL: Record<TipoTransacao, string> = {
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
  edicao_transacao: 'Confirmar edição?',
  exclusao_transacao: 'Confirmar exclusão?',
  orcamento: 'Confirmar orçamento?',
  lembrar_fato: 'Memorizar isto?',
  esquecer_fato: 'Esquecer isto?',
};

/** Texto do selo verde após confirmar, por tipo. */
const SELO_CONFIRMADA: Record<Proposta['tipo'], string> = {
  transacao: 'Lançamento registrado ✅',
  aporte: 'Aporte registrado ✅',
  meta: 'Meta criada ✅',
  ajuste_meta: 'Meta atualizada ✅',
  edicao_transacao: 'Transação atualizada ✅',
  exclusao_transacao: 'Transação excluída ✅',
  orcamento: 'Orçamento salvo ✅',
  lembrar_fato: 'Memória salva 🧠',
  esquecer_fato: 'Memória removida 🗑️',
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

/** Linha "campo: atual → novo" para propostas de ajuste/edição. */
function LinhaMudanca({ rotulo, de, para }: { rotulo: string; de: ReactNode; para: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <dt className="text-text-muted">{rotulo}:</dt>
      <dd className="line-through decoration-text-muted/60">{de}</dd>
      <span aria-hidden className="text-text-muted">
        →
      </span>
      <dd className="font-semibold text-text-primary">{para}</dd>
    </div>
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
          <LinhaMudanca
            key={campo}
            rotulo={ROTULO_CAMPO_META[campo]}
            de={valorCampoMeta(campo, dados.atual[campo])}
            para={valorCampoMeta(campo, dados.alteracoes[campo])}
          />
        ))}
      </dl>
    </div>
  );
}

/** Campos de edição de transação exibidos no de→para (os *_id são só de escrita). */
const CAMPOS_EDICAO_TX: { campo: keyof PropostaEdicaoTransacao['alteracoes']; rotulo: string }[] = [
  { campo: 'valor', rotulo: 'Valor' },
  { campo: 'descricao', rotulo: 'Descrição' },
  { campo: 'data', rotulo: 'Data' },
  { campo: 'tipo', rotulo: 'Tipo' },
  { campo: 'categoria_nome', rotulo: 'Categoria' },
  { campo: 'conta_nome', rotulo: 'Conta' },
];

function fmtCampoTx(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined) return '—';
  if (campo === 'valor') return formatBRL(Number(valor));
  if (campo === 'data') return formatData(String(valor));
  if (campo === 'tipo') return TIPO_TRANSACAO_LABEL[valor as TipoTransacao];
  return String(valor);
}

function CorpoEdicaoTransacao({ dados }: { dados: PropostaEdicaoTransacao }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">{dados.descricao_atual}</p>
      <dl className="flex flex-col gap-1 text-sm text-text-secondary">
        {CAMPOS_EDICAO_TX.filter(({ campo }) => dados.alteracoes[campo] !== undefined).map(({ campo, rotulo }) => {
          const atualKey = campo === 'categoria_nome' ? 'categoria_nome' : campo === 'conta_nome' ? 'conta_nome' : campo;
          return (
            <LinhaMudanca
              key={campo}
              rotulo={rotulo}
              de={fmtCampoTx(campo, (dados.atual as Record<string, unknown>)[atualKey])}
              para={fmtCampoTx(campo, dados.alteracoes[campo])}
            />
          );
        })}
      </dl>
    </div>
  );
}

function CorpoExclusaoTransacao({ dados }: { dados: PropostaExclusaoTransacao }) {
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
        {dados.categoria_nome ? (
          <>
            <Ponto />
            <Campo rotulo="Categoria">{dados.categoria_nome}</Campo>
          </>
        ) : null}
        <Ponto />
        <Campo rotulo="Data">{formatData(dados.data)}</Campo>
      </dl>
      <p className="text-xs text-negative">Esta ação exclui a transação e não pode ser desfeita.</p>
    </div>
  );
}

function CorpoOrcamento({ dados }: { dados: PropostaOrcamento }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-text-primary">{dados.categoria_nome}</p>
      <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
        <Campo rotulo="Mês">{dados.mes_referencia}</Campo>
        <Ponto />
        {dados.orcamento_id && dados.limite_anterior !== undefined ? (
          <LinhaMudanca rotulo="Limite" de={formatBRL(dados.limite_anterior)} para={formatBRL(dados.limite)} />
        ) : (
          <Campo rotulo="Limite" destaque>
            {formatBRL(dados.limite)}
          </Campo>
        )}
      </dl>
    </div>
  );
}

function CorpoLembrarFato({ dados }: { dados: PropostaLembrarFato }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium text-text-primary">{dados.conteudo}</p>
      {dados.chave ? (
        <span className="w-fit rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">
          {dados.chave}
        </span>
      ) : null}
    </div>
  );
}

function CorpoEsquecerFato({ dados }: { dados: PropostaEsquecerFato }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium text-text-primary">{dados.conteudo}</p>
      <p className="text-xs text-negative">A IA vai apagar isto da memória e não poderá desfazer.</p>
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
    case 'edicao_transacao':
      return <CorpoEdicaoTransacao dados={proposta.dados} />;
    case 'exclusao_transacao':
      return <CorpoExclusaoTransacao dados={proposta.dados} />;
    case 'orcamento':
      return <CorpoOrcamento dados={proposta.dados} />;
    case 'lembrar_fato':
      return <CorpoLembrarFato dados={proposta.dados} />;
    case 'esquecer_fato':
      return <CorpoEsquecerFato dados={proposta.dados} />;
  }
}

/**
 * Card de confirmação inline exibido quando a IA sugere uma ação por linguagem
 * natural (lançamento, aporte, criar/ajustar meta, editar/excluir transação,
 * orçamento). Só ao Confirmar é que se grava; Descartar não escreve nada. Após a
 * decisão, os botões dão lugar a um selo. O corpo varia por `proposta.tipo`; a
 * moldura é comum. Exclusão usa botão de tom destrutivo.
 */
export function PropostaCard({
  proposta,
  status,
  onConfirmar,
  onDescartar,
  ocupado,
}: PropostaCardProps) {
  const decidido = status !== undefined;
  const destrutivo = proposta.tipo === 'exclusao_transacao' || proposta.tipo === 'esquecer_fato';
  const rotuloDestrutivo = proposta.tipo === 'esquecer_fato' ? 'Esquecer' : 'Excluir';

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
          {destrutivo ? (
            <button
              type="button"
              onClick={onConfirmar}
              disabled={ocupado}
              className={cn(
                'inline-flex h-9 select-none items-center justify-center rounded-control px-3 text-sm font-medium',
                'border border-negative/50 bg-negative-soft text-negative',
                'transition-[background-color,border-color,filter] duration-[var(--duration-fast)] ease-glass',
                'hover:border-negative hover:brightness-105',
                'focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2',
                'disabled:pointer-events-none disabled:opacity-50',
              )}
            >
              {rotuloDestrutivo}
            </button>
          ) : (
            <Button size="sm" onClick={onConfirmar} disabled={ocupado}>
              Confirmar
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={onDescartar} disabled={ocupado}>
            Descartar
          </Button>
        </div>
      )}
    </GlassCard>
  );
}
