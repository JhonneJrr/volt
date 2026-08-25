import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { gastoPorSetor } from '../../../../lib/agregacao';
import type { Setor } from '../../../../lib/services/hierarquia';
import { useMeuVinculo, useSetores } from '../../../../lib/hooks';
import { paths } from '../../../../routes/paths';
import { EstadoVazioRecorte } from '../EstadoVazioRecorte';
import type { Transacao, UUID } from '../../../../types';

/**
 * Nome de exibição de um setor NESTE bloco — irmã de `nomeDoCentro`
 * (`lib/agregacao.ts`), mas com um rótulo DIFERENTE para o balde nulo: "Sem
 * setor", não "Sem centro definido". São o mesmo dado (`setor_id`), mas
 * `OrcadoCompacto` fala de CENTRO DE CUSTO (o vocabulário do orçamento,
 * microprocesso `2.6`) e este bloco fala de SETOR (o vocabulário da
 * hierarquia, microprocesso `1.2`) — o brief da Task 6 pede o termo próprio
 * desta tela, não o herdado do orçamento.
 */
function nomeDoSetor(setorId: UUID | null, setores: Setor[] | undefined, setoresPending: boolean): string {
  if (setorId === null) return 'Sem setor';
  if (setoresPending) return 'Carregando…';
  return setores?.find((s) => s.id === setorId)?.nome ?? 'Setor removido';
}

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão de
 * `PainelPage.tsx`/`OrcadoCompacto.tsx`.
 */
function Eyebrow({ codigo, texto }: { codigo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
      <span className="text-accent-strong">{codigo}</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}

/**
 * Gasto por setor (microprocesso `1.2` — ver `docs/MAPA-DE-PROCESSOS.md`) —
 * a segunda etapa do Painel-hub (Onda B, Task 6): barras horizontais do %
 * que cada setor consumiu do total de SAÍDAS do mês, com o balde "Sem
 * setor" para o que não tem centro atribuído.
 *
 * A soma vem de `gastoPorSetor` (`lib/agregacao.ts`), função pura — mesma
 * disciplina de `OrcadoCompacto`/`agregarOrcadoPorCentro`: nenhuma query de
 * transação própria, reusa `itens` que o `PainelPage` já buscou. Busca por
 * conta própria só o que mais ninguém no Painel busca: nomes de setor
 * (`useSetores`) e o PRÓPRIO vínculo de quem olha (`useMeuVinculo`).
 *
 * ── A honestidade do recorte (achado A2) ────────────────────────────────────
 * O RLS já filtrou `itens` ANTES de chegar aqui: um cargo com `escopo: 'setor'`
 * só recebe as transações do próprio setor. Sem dizer isso na tela, "só
 * aparece um setor" e "vazio" ficam indistinguíveis de "a empresa realmente só
 * tem um setor" ou "não houve gasto nenhum" — mentiras por omissão. Por isso,
 * quando `useMeuVinculo` confirma `escopo === 'setor'`, o rodapé conta essa
 * história ("você vê o setor X"), e o vazio usa `EstadoVazioRecorte` com o
 * mesmo nome — a mesma explicação nos dois estados, cheio ou vazio.
 *
 * Ao contrário de `OrcadoCompacto` (que SOME quando não há orçamento — a aba
 * Orçamento já conta aquela história), este bloco NUNCA desaparece: o vazio
 * É o conteúdo que ele existe para mostrar.
 */
export function GastoPorSetor({
  espacoId,
  itens,
  itensPending,
  itensError,
  mesLabel,
}: {
  espacoId: UUID | null;
  itens: Transacao[];
  itensPending: boolean;
  itensError: boolean;
  /** `mes.rotulo` do mês em foco -- só para o `aria-label`, mesmo padrão de `OrcadoCompacto`. */
  mesLabel: string;
}) {
  const setoresQuery = useSetores(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();

  const isPending = itensPending || setoresQuery.isPending || vinculoPending;
  const isError = itensError || setoresQuery.isError;

  const linhas = useMemo(() => {
    if (isPending || isError) return [];
    return gastoPorSetor(itens);
  }, [isPending, isError, itens]);

  const totalCent = useMemo(
    () => linhas.reduce((acc, l) => acc + Math.round(l.total * 100), 0),
    [linhas],
  );

  // Escopo `'setor'` é o único que RECORTA a leitura por setor -- `'tudo'`
  // enxerga a empresa inteira e `'proprios'` recorta por AUTOR, não por
  // setor, então nenhum dos dois justifica o rodapé "você vê o setor X".
  const vejoUmSoSetor = vinculo !== null && vinculo.escopo === 'setor' && vinculo.setorNome !== null;
  const meuSetorNome = vejoUmSoSetor ? vinculo.setorNome : null;

  return (
    <Link
      to={paths.empresaLancamentos}
      aria-label={`Gasto por setor, ${mesLabel}. Ver lançamentos.`}
      data-testid="gasto-por-setor"
      className={cn(
        'flex flex-col gap-4 rounded-glass border border-border-glass bg-surface p-6',
        'text-text-primary shadow-boia',
        'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
        'motion-reduce:transition-none',
        'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
        'motion-reduce:hover:translate-y-0',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        'active:translate-y-0 active:scale-[0.99]',
      )}
    >
      <Eyebrow codigo="1.2" texto="por setor" />

      {isError ? (
        <p className="py-4 text-center text-sm text-text-muted">Não consegui carregar os setores agora.</p>
      ) : isPending ? (
        <p className="py-4 text-center text-sm text-text-muted">Carregando…</p>
      ) : linhas.length === 0 ? (
        <EstadoVazioRecorte setorNome={meuSetorNome} mensagem="Nenhuma saída lançada neste mês." />
      ) : (
        <ul className="flex flex-col gap-3">
          {linhas.map((l) => {
            const nome = nomeDoSetor(l.setorId, setoresQuery.data, setoresQuery.isPending);
            const centavos = Math.round(l.total * 100);
            const percentual = totalCent > 0 ? (centavos / totalCent) * 100 : 0;

            return (
              <li key={l.setorId ?? 'sem-setor'} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-text-primary">{nome}</span>
                  <span className="num font-dado text-[11px] text-text-muted">
                    {formatBRL(l.total)} · {percentual.toFixed(0)}%
                  </span>
                </div>
                <div
                  aria-hidden
                  className="h-2 overflow-hidden rounded-pill border border-border-glass bg-surface-hover"
                >
                  <div className="h-full rounded-pill bg-accent-soft" style={{ width: `${percentual}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {vejoUmSoSetor && (
        <p
          data-testid="gasto-por-setor-rodape"
          className="border-t border-border-glass pt-3 text-xs text-text-secondary"
        >
          Você vê o setor {meuSetorNome}
        </p>
      )}
    </Link>
  );
}
