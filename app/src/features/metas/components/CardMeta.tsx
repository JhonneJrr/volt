import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, GlassCard, Icone } from '../../../components/ui';
import { AnelProgressoMeta } from '../../../components/charts';
import { formatBRLSemCentavos, formatData } from '../../../lib/format';
import { calcularProjecaoMeta, metaEstaConcluida } from '../../../lib/metas';
import type { Aporte, Meta } from '../../../types';
import { textoProjecao, type TomProjecao } from '../projecaoTexto';

const COR_PADRAO = 'var(--color-accent)';

const tomTexto: Record<TomProjecao, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-text-secondary',
};

function IconePrazo() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden>
      <path
        d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type CardMetaProps = {
  meta: Meta;
  aportes: Aporte[];
  onAportar: () => void;
  onDetalhes: () => void;
};

/**
 * Card de uma meta: anel de progresso como destaque emocional, valores, prazo e
 * o texto de projeção. Metas concluídas ganham um selo comemorativo e um leve
 * tom positivo. Ações (aportar / detalhes) são botões próprios — o card não é um
 * botão gigante, evitando interativos aninhados e mantendo a navegação limpa.
 */
export function CardMeta({ meta, aportes, onAportar, onDetalhes }: CardMetaProps) {
  const cor = meta.cor ?? COR_PADRAO;

  const proj = useMemo(
    () =>
      calcularProjecaoMeta(
        aportes.map((a) => ({ valor: a.valor, data: a.data })),
        meta.valor_alvo,
        { prazo: meta.prazo },
      ),
    [aportes, meta.valor_alvo, meta.prazo],
  );

  const concluida = metaEstaConcluida(meta, proj.concluida);
  const projFrase = textoProjecao(proj, concluida);

  const tituloDetalhes = `Ver detalhes da meta ${meta.nome}`;
  const tituloAportar = `Registrar aporte em ${meta.nome}`;

  return (
    <GlassCard
      className={
        'flex flex-col gap-4' +
        (concluida ? ' border-positive/40 bg-positive-soft/20' : '')
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm text-xl"
            style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
          >
            <Icone nome={meta.icone ?? 'target'} size={22} style={{ color: cor }} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-text-primary">{meta.nome}</h3>
            {meta.prazo ? (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
                <IconePrazo />
                <span>até {formatData(meta.prazo)}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-text-muted">Sem prazo definido</p>
            )}
          </div>
        </div>
        {concluida ? (
          <Badge variant="positive" className="shrink-0">
            <span aria-hidden>✓</span> Concluída
          </Badge>
        ) : null}
      </div>

      <div className="flex justify-center py-1">
        <AnelProgressoMeta
          valorAtual={proj.valorAtual}
          valorAlvo={meta.valor_alvo}
          cor={cor}
          tamanho={150}
          concluida={concluida}
        />
      </div>

      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-text-secondary">
          {aportes.length} {aportes.length === 1 ? 'aporte' : 'aportes'}
        </span>
        {!concluida && proj.valorRestante > 0 ? (
          <span className="tabular-nums text-text-muted">
            faltam {formatBRLSemCentavos(proj.valorRestante)}
          </span>
        ) : null}
      </div>

      <p className={'text-sm ' + tomTexto[projFrase.tom]}>{projFrase.texto}</p>

      <div className="mt-auto flex gap-2 pt-1">
        <Button size="sm" fullWidth onClick={onAportar} aria-label={tituloAportar}>
          <Plus size={16} strokeWidth={2.5} aria-hidden />
          Aportar
        </Button>
        <Button
          size="sm"
          variant="secondary"
          fullWidth
          onClick={onDetalhes}
          aria-label={tituloDetalhes}
        >
          Detalhes
        </Button>
      </div>
    </GlassCard>
  );
}
