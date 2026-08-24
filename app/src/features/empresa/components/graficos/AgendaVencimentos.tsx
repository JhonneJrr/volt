import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { formatBRL, hojeBrasilISO } from '../../../../lib/format';
import { paths } from '../../../../routes/paths';
import type { Transacao } from '../../../../types';

export interface AgendaVencimentosProps {
  /** Pendentes das duas queries (a pagar + a receber), já mescladas e
   *  ordenadas por `data` crescente -- ver `PainelPage.tsx`. */
  titulos: Transacao[];
}

/**
 * Converte uma data só-data (`YYYY-MM-DD`) num `Date` LOCAL -- nunca
 * `new Date(string)`, que interpreta a string como meia-noite UTC e "volta"
 * um dia no fuso do Brasil (mesma armadilha documentada em
 * `lib/format.ts:paraData`, não exportada de lá).
 */
function dataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

/** Dias entre hoje e `iso`: positivo = no futuro, negativo = já venceu. */
function diasAte(iso: string, hojeISO: string): number {
  const alvo = dataLocal(iso).getTime();
  const hoje = dataLocal(hojeISO).getTime();
  return Math.round((alvo - hoje) / 86_400_000);
}

/**
 * AgendaVencimentos -- a espinha vertical de vencimentos do painel (Task 7,
 * microprocessos `12.1`-`12.3`, ver `docs/MAPA-DE-PROCESSOS.md`): os títulos
 * pendentes (a pagar + a receber) mesclados por data, com selo de urgência e
 * clique que leva para a sub-aba certa de Pendências. Porta a régua/espinha
 * vertical do protótipo v4 (`.agenda`/`.ag-row`,
 * `.superpowers/brainstorm/prototipo-funcional/index.html`), com as cores
 * dos tokens reais do app (nunca `--indigo`/`--pink` do protótipo solto).
 *
 * O ponto usa `--color-accent` para entrada e `--color-negative` para saída
 * -- a MESMA distinção de cor que `RioFluxo` já faz para as duas pernas do
 * rio, para o olho reconhecer o mesmo código em toda a tela.
 */
export function AgendaVencimentos({ titulos }: AgendaVencimentosProps) {
  // `hojeBrasilISO()` muda por segundo (fuso de São Paulo) -- computado uma
  // vez por render é suficiente aqui; a agenda não precisa reagir à
  // passagem do relógio dentro da MESMA sessão.
  const hojeISO = useMemo(hojeBrasilISO, []);

  if (titulos.length === 0) {
    return <p className="text-sm text-text-muted">Nenhum título em aberto.</p>;
  }

  return (
    <ul className="relative flex flex-col gap-1">
      <span aria-hidden className="pointer-events-none absolute inset-y-2 left-3 w-px bg-border-glass" />
      {titulos.map((t) => {
        const entrada = t.tipo === 'entrada';
        const dias = diasAte(t.data, hojeISO);
        const atrasado = dias < 0;
        const urgente = !atrasado && dias <= 5;
        const selo = atrasado ? `venceu há ${Math.abs(dias)}d` : `em ${dias}d`;
        const quando = dataLocal(t.data)
          .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
          .replace('.', '');

        return (
          <li key={t.id}>
            <Link
              to={`${paths.empresaPendencias}?aba=${entrada ? 'receber' : 'pagar'}`}
              aria-label={`${t.descricao || 'Sem descrição'}, ${entrada ? 'a receber' : 'a pagar'}, ${selo}, ${formatBRL(t.valor)}`}
              className={cn(
                'relative flex min-h-11 w-full items-center gap-3 rounded-glass-sm py-2 pr-2 text-left',
                'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              )}
            >
              <span className="flex w-6 shrink-0 items-center justify-center">
                <span
                  aria-hidden
                  className={cn(
                    'relative z-10 size-3 rounded-full border-2 bg-surface',
                    entrada ? 'border-accent' : 'border-negative',
                  )}
                />
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-text-primary">
                  {t.descricao || 'Sem descrição'}
                </span>
                <span className="block text-xs text-text-muted">
                  {quando} · {entrada ? 'a receber' : 'a pagar'}
                </span>
              </span>

              <span
                className={cn(
                  'shrink-0 rounded-pill px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
                  atrasado
                    ? 'bg-negative-soft text-negative'
                    : urgente
                      ? 'bg-alerta-soft text-alerta'
                      : 'bg-surface-hover text-text-muted',
                )}
              >
                {selo}
              </span>

              <span
                className={cn(
                  'num font-dado shrink-0 text-sm font-semibold',
                  entrada ? 'text-positive' : 'text-negative',
                )}
              >
                {entrada ? '+' : '−'} {formatBRL(t.valor)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
