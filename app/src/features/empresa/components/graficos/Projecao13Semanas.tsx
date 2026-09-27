/** @jsxImportSource react */
import { cn } from '../../../../components/ui';
import { diaMes, formatarCentavos } from '../painel/formatacaoDoPainel';
import { BarraAnimada } from './BarraAnimada';
import { alturasDaProjecao } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * A projeção de caixa em 13 semanas (spec §6.3; `12.5`): uma coluna por
 * semana, acima do zero quando o saldo projetado é positivo, abaixo quando
 * negativo. Barras por `scaleY`.
 */
export function Projecao13Semanas({
  semanas,
  destinoNoToque = null,
}: {
  semanas: readonly { inicio: string; saldo_cent: number }[];
  destinoNoToque?: string | null;
}) {
  const alturas = alturasDaProjecao(semanas.map((s) => s.saldo_cent));
  const nomes = semanas.map((s) => `Semana de ${diaMes(s.inicio)}: saldo projetado ${formatarCentavos(s.saldo_cent)}`);
  return (
    <ListaNavegavel rotulo="Projeção de caixa em 13 semanas" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <div data-grafico="projecao-13-semanas" className="flex h-28 items-stretch gap-1">
          {semanas.map((s, i) => {
            const a = alturas[i]!;
            return (
              <div
                key={s.inicio}
                className={cn(
                  'flex flex-1 flex-col transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                  ativo === i ? 'scale-y-105' : ativo !== null ? 'scale-y-95 opacity-70' : '',
                )}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') aoApontar(i);
                }}
                onPointerLeave={() => aoApontar(null)}
              >
                <div className="flex flex-1 items-end">
                  {!a.negativa ? <BarraAnimada eixo="y" fracao={a.fracao} indice={i} tom="acento" destacada={ativo === i} /> : null}
                </div>
                <div aria-hidden="true" className="h-px bg-border-glass-strong" />
                <div className="flex flex-1 items-start">
                  {a.negativa ? (
                    <BarraAnimada eixo="y" fracao={a.fracao} indice={i} tom="negativo" origem="fim" destacada={ativo === i} />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ListaNavegavel>
  );
}
