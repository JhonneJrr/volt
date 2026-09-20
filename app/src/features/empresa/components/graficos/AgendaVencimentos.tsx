import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { diasAteVencer, seloDeVencimento } from '../../../../lib/aging';
import { formatBRL, paraData } from '../../../../lib/format';
import { useHojeDoEspaco } from '../../../../lib/hooks';
import { destinoDeTitulo } from '../../destinoDeTitulo';
import type { TituloEmAberto } from '../../../../types';

export interface AgendaVencimentosProps {
  /** Pendentes das duas queries (a pagar + a receber), já mescladas e
   *  ordenadas por `data` crescente -- ver `PainelPage.tsx`.
   *  🔴 `TituloEmAberto`, não `Transacao`: desde a `0067` o Painel lê
   *  `useTitulosEmAberto`, e o que chega aqui é a linha da view, com `valor`
   *  (FACE) e `saldo` (o que ainda se deve) lado a lado. */
  titulos: TituloEmAberto[];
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
 *
 * 🔴 O número de cada linha é o SALDO, nunca o valor de face (T16, 0067): a
 * agenda responde "quanto ainda entra/sai", e um título de R$ 1.000 que já
 * recebeu R$ 300 entra por R$ 700. Quando a baixa foi PARCIAL (`saldo <
 * valor`), a linha mostra também o face -- "de R$ 1.000,00" na linha de
 * baixo e "R$ 1.000,00, restam R$ 700,00" no nome acessível (spec §4.2) --
 * para a pessoa não achar que o título encolheu.
 */
export function AgendaVencimentos({ titulos }: AgendaVencimentosProps) {
  // 🔴 I2 da revisão final: o hoje é o DO ESPAÇO (o fuso do calendário padrão,
  // a mesma coluna que `hoje_no_espaco` lê), nunca o de São Paulo fixo. Num
  // espaço fora de SP o selo dizia "venceu há 1d" para o que vence hoje.
  // `useHojeDoEspaco` também reconfere na virada do dia.
  const { hoje: hojeISO, isError: hojeFalhou } = useHojeDoEspaco();

  if (hojeISO === null) {
    return (
      <p className="text-sm text-text-muted">
        {hojeFalhou ? 'Não consegui saber o dia de hoje desta empresa.' : 'Apurando os vencimentos…'}
      </p>
    );
  }

  if (titulos.length === 0) {
    return <p className="text-sm text-text-muted">Nenhum título em aberto.</p>;
  }

  return (
    <ul className="relative flex flex-col gap-1">
      <span aria-hidden className="pointer-events-none absolute inset-y-2 left-3 w-px bg-border-glass" />
      {titulos.map((t) => {
        const entrada = t.tipo === 'entrada';
        const dias = diasAteVencer(t.data, hojeISO);
        const atrasado = dias < 0;
        const urgente = !atrasado && dias <= 5;
        const selo = seloDeVencimento(dias);
        const parcial = t.saldo < t.valor;
        const quanto = parcial
          ? `${formatBRL(t.valor)}, restam ${formatBRL(t.saldo)}`
          : formatBRL(t.saldo);
        const quando = paraData(t.data)
          .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
          .replace('.', '');

        return (
          <li key={t.id}>
            <Link
              to={destinoDeTitulo(entrada ? 'receber' : 'pagar')}
              aria-label={`${t.descricao || 'Sem descrição'}, ${entrada ? 'a receber' : 'a pagar'}, ${selo}, ${quanto}`}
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
                  {parcial ? (
                    <>
                      {' · de '}
                      <span className="num font-dado">{formatBRL(t.valor)}</span>
                    </>
                  ) : null}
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
                {entrada ? '+' : '−'} {formatBRL(t.saldo)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
