/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { NumeroVivo, cn } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { atrasoDoPulso } from '../graficos/escalas';
import { formatarInteiro } from './formatacaoDoPainel';
import type { ItemExibido } from './modeloDaFaixa';

/** Menos filas em jogo é bom, mais é ruim -- regra local (D19), não a
 * polaridade genérica de métrica financeira: aqui QUALQUER item que sobe é
 * ruim e qualquer item que desce é bom (fix round 1, achado 1). */
function tomDoNumero(antes: number, atual: number): 'positivo' | 'negativo' | null {
  if (atual < antes) return 'positivo';
  if (atual > antes) return 'negativo';
  return null;
}

/**
 * Um item da faixa Hoje (spec §5.4, §8.3, §8.6): um LINK com o nome completo
 * que leva à fila filtrada. No foco/hover, a linha de área vira o caminho. O
 * "chamados em risco" pulsa em fase com o bloco Suporte.
 */
export function ItemDoHoje({
  item,
  indice,
  nova,
  resolvido,
  atravessou,
}: {
  item: ItemExibido;
  indice: number;
  nova: boolean;
  resolvido: boolean;
  atravessou: number | null;
}) {
  const menos = useMenosMovimento();
  const pulsa = item.id === 'suporte.sla_em_risco' && !resolvido && !menos;
  //  Onda final (achado do Codex, mesmo defeito do BlocoDoPainel): com menos
  //  movimento, a faixa Hoje também aparece pronta -- ver `entradaDaCascata`.
  const entrada = entradaDaCascata(menos, indice * PASSO_DA_CASCATA_MS);
  return (
    <m.li
      layout
      initial={entrada.pularEntrada ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
      data-item-do-hoje={item.id}
      data-resolvido={resolvido ? item.id : undefined}
      className="relative"
    >
      <Link
        to={item.destino}
        aria-label={item.nome}
        className={cn(
          'group relative flex min-h-11 flex-col gap-0.5 rounded-control px-3 py-2',
          'transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
          'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          resolvido && 'bg-positive-soft',
        )}
      >
        <span aria-hidden="true" className="num font-dado flex items-center gap-1.5 text-[9.5px] tracking-[0.14em] text-text-muted uppercase">
          <span className="flex items-center gap-1.5 group-hover:hidden group-focus-visible:hidden">
            {pulsa ? (
              <span
                className="size-[6px] shrink-0 rounded-full bg-alerta animate-[pulso-led_2s_ease-in-out_infinite] motion-reduce:animate-none"
                style={{ animationDelay: `${atrasoDoPulso(Date.now())}ms` }}
              />
            ) : null}
            ({item.codigo}) {item.area}
          </span>
          <span className="hidden group-hover:inline group-focus-visible:inline">{item.caminho}</span>
        </span>
        <span aria-hidden="true" className={cn('text-sm text-text-primary', resolvido && 'text-text-secondary line-through')}>
          {/* O número-líder rola (fix round 1, achado 1): odômetro, não texto
           * seco -- e é ele que conta até 0 quando o item resolve, em vez de
           * ficar congelado no valor antigo. */}
          <NumeroVivo valor={item.quantidade} formatar={formatarInteiro} tomDoFlash={menos ? undefined : tomDoNumero} className="num font-dado" />{' '}
          {item.restoDoRotulo}
          {item.valor !== null ? <span className="num font-dado ml-2 text-text-secondary">{item.valor}</span> : null}
        </span>
        {nova ? (
          <span aria-hidden="true" className="absolute top-1 right-2 rounded-[2px] bg-accent-soft px-1 text-[9.5px] font-semibold text-accent-strong">
            nova
          </span>
        ) : null}
        {resolvido ? (
          <span aria-hidden="true" className="absolute top-1 right-2 rounded-[2px] bg-positive-soft px-1 text-[9.5px] font-semibold text-positive">
            ✓ resolvido
          </span>
        ) : null}
      </Link>
      {atravessou !== null ? (
        <m.span
          aria-hidden="true"
          data-atravessou={item.id}
          className="num pointer-events-none absolute -top-2 right-10 rounded-[2px] bg-negative px-1 text-[9.5px] font-semibold text-accent-contrast"
          initial={{ opacity: 0, x: -32, y: -24 }}
          animate={{ opacity: [0, 1, 1, 0], x: 0, y: 0 }}
          transition={{ duration: 1.4, times: [0, 0.3, 0.8, 1] }}
        >
          +{atravessou}
        </m.span>
      ) : null}
    </m.li>
  );
}
