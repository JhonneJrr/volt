import { useMemo } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Icone } from '../../../components/ui';
import { ProjecaoMeta } from '../../../components/charts';
import { formatBRL, formatBRLSemCentavos, formatData } from '../../../lib/format';
import { acumularAportes, calcularProjecaoMeta, metaEstaConcluida } from '../../../lib/metas';
import type { Aporte, Meta } from '../../../types';
import { Dialog } from '../../gastos/components/Dialog';
import { textoProjecao, type TomProjecao } from '../projecaoTexto';

const COR_PADRAO = 'var(--color-accent)';

const tomTexto: Record<TomProjecao, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-text-secondary',
};

export type DetalheMetaDialogProps = {
  open: boolean;
  onClose: () => void;
  meta: Meta | null;
  aportes: Aporte[];
  onAportar: () => void;
  /** Abre a edição da meta (o diálogo de detalhe fecha antes). */
  onEditarMeta?: () => void;
  /**
   * Registra a decisão humana de status: 'ativa' (Reabrir), 'concluida'
   * (Concluir agora) ou null (Voltar ao automático). Escreve só `status_manual`.
   */
  onDefinirStatusManual?: (status: Meta['status_manual']) => void;
  /** Abre a edição de um aporte específico. */
  onEditarAporte?: (aporte: Aporte) => void;
  /** Aciona a exclusão (com confirmação) de um aporte. */
  onExcluirAporte?: (aporte: Aporte) => void;
};

/**
 * Visão detalhada de uma meta: gráfico `ProjecaoMeta` (acumulado vs. alvo, com
 * projeção do ritmo e marcação do prazo) e a lista de aportes daquela meta.
 */
export function DetalheMetaDialog({
  open,
  onClose,
  meta,
  aportes,
  onAportar,
  onEditarMeta,
  onDefinirStatusManual,
  onEditarAporte,
  onExcluirAporte,
}: DetalheMetaDialogProps) {
  const cor = meta?.cor ?? COR_PADRAO;

  const serie = useMemo(
    () => acumularAportes(aportes.map((a) => ({ valor: a.valor, data: a.data }))),
    [aportes],
  );

  const proj = useMemo(
    () =>
      meta
        ? calcularProjecaoMeta(
            aportes.map((a) => ({ valor: a.valor, data: a.data })),
            meta.valor_alvo,
            { prazo: meta.prazo },
          )
        : null,
    [aportes, meta],
  );

  const aportesOrdenados = useMemo(
    () =>
      [...aportes].sort((a, b) => {
        if (a.data !== b.data) return a.data < b.data ? 1 : -1;
        return a.criado_em < b.criado_em ? 1 : -1;
      }),
    [aportes],
  );

  if (!meta || !proj) return null;

  const concluida = metaEstaConcluida(meta, proj.concluida);
  const projFrase = textoProjecao(proj, concluida);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={meta.nome}
      descricao={
        meta.prazo
          ? `Alvo de ${formatBRL(meta.valor_alvo)} até ${formatData(meta.prazo)}.`
          : `Alvo de ${formatBRL(meta.valor_alvo)}.`
      }
      footer={
        <div className="flex flex-col gap-3">
          <Button fullWidth onClick={onAportar}>
            <Plus size={18} strokeWidth={2.5} aria-hidden />
            Registrar aporte
          </Button>
          {onDefinirStatusManual ? (
            // Decisão humana sobre o status (0017): o par Reabrir/Concluir agora
            // evita a via de mão única, e "Voltar ao automático" desfaz o override.
            <div className="flex gap-3">
              {concluida ? (
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => onDefinirStatusManual('ativa')}
                >
                  Reabrir meta
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => onDefinirStatusManual('concluida')}
                >
                  Concluir agora
                </Button>
              )}
              {meta.status_manual !== null ? (
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => onDefinirStatusManual(null)}
                >
                  Voltar ao automático
                </Button>
              ) : null}
            </div>
          ) : null}
          {onEditarMeta ? (
            <Button variant="secondary" fullWidth onClick={onEditarMeta}>
              Editar meta
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm"
              style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
            >
              <Icone nome={meta.icone ?? 'target'} size={22} style={{ color: cor }} />
            </span>
            <div>
              <p className="text-2xl font-bold tabular-nums leading-tight text-text-primary">
                {formatBRL(proj.valorAtual)}
              </p>
              <p className="text-sm text-text-muted">
                de {formatBRL(meta.valor_alvo)}
                {!concluida && proj.valorRestante > 0
                  ? ` · faltam ${formatBRLSemCentavos(proj.valorRestante)}`
                  : ''}
              </p>
            </div>
          </div>
          {concluida ? (
            <Badge variant="positive">
              <span aria-hidden>✓</span> Concluída
            </Badge>
          ) : (
            <Badge variant="accent">{Math.round(proj.percentual * 100)}%</Badge>
          )}
        </div>

        <p className={'text-sm ' + tomTexto[projFrase.tom]}>{projFrase.texto}</p>

        <ProjecaoMeta
          data={serie}
          valorAlvo={meta.valor_alvo}
          prazo={meta.prazo}
          cor={cor}
          altura={220}
        />

        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-primary">
            Aportes{' '}
            <span className="font-normal text-text-muted">({aportesOrdenados.length})</span>
          </h3>
          {aportesOrdenados.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-muted">
              Nenhum aporte registrado ainda.
            </p>
          ) : (
            <ul className="divide-y divide-border-glass">
              {aportesOrdenados.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">{formatData(a.data)}</p>
                    {a.observacao ? (
                      <p className="truncate text-xs text-text-muted">{a.observacao}</p>
                    ) : null}
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-positive">
                    + {formatBRL(a.valor)}
                  </span>
                  {onEditarAporte || onExcluirAporte ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {onEditarAporte ? (
                        <button
                          type="button"
                          onClick={() => onEditarAporte(a)}
                          aria-label={`Editar aporte de ${formatData(a.data)}, ${formatBRL(a.valor)}`}
                          className="flex size-8 items-center justify-center rounded-glass-sm text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                        >
                          <Pencil size={16} strokeWidth={2} aria-hidden />
                        </button>
                      ) : null}
                      {onExcluirAporte ? (
                        <button
                          type="button"
                          onClick={() => onExcluirAporte(a)}
                          aria-label={`Excluir aporte de ${formatData(a.data)}, ${formatBRL(a.valor)}`}
                          className="flex size-8 items-center justify-center rounded-glass-sm text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-negative-soft hover:text-negative focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2"
                        >
                          <Trash2 size={16} strokeWidth={2} aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
