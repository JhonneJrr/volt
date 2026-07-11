import { useMemo } from 'react';
import { Badge, Button } from '../../../components/ui';
import { ProjecaoMeta } from '../../../components/charts';
import { formatBRL, formatBRLSemCentavos, formatData } from '../../../lib/format';
import { acumularAportes, calcularProjecaoMeta } from '../../../lib/metas';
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

  const projFrase = textoProjecao(proj);
  const concluida = meta.status === 'concluida' || proj.concluida;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={`${meta.icone ?? '🎯'} ${meta.nome}`}
      descricao={
        meta.prazo
          ? `Alvo de ${formatBRL(meta.valor_alvo)} até ${formatData(meta.prazo)}.`
          : `Alvo de ${formatBRL(meta.valor_alvo)}.`
      }
      footer={
        <Button fullWidth onClick={onAportar}>
          <span aria-hidden className="text-base leading-none">
            +
          </span>
          Registrar aporte
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-2xl font-bold tabular-nums leading-tight text-text-primary">
              {formatBRL(proj.valorAtual)}
            </p>
            <p className="text-sm text-text-muted">
              de {formatBRL(meta.valor_alvo)}
              {!concluida ? ` · faltam ${formatBRLSemCentavos(proj.valorRestante)}` : ''}
            </p>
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
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
