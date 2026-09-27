/** @jsxImportSource react */
import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { paths } from '../../../../routes/paths';
import { plural } from '../painel/formatacaoDoPainel';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { BarraAnimada } from './BarraAnimada';
import { fracaoDoMaximo } from './escalas';
import { ListaNavegavel } from './ListaNavegavel';

/** O funil por estágio (spec §6.5; `4.2`), de hoje. Os três estágios, inclusive vazios. */
export function FunilDoPainel({
  funil,
  vazio,
  destinoNoToque = null,
}: {
  funil: readonly { estagio: string; rotulo: string; quantidade: number; valor: NumeroChave }[];
  vazio: boolean;
  destinoNoToque?: string | null;
}) {
  if (vazio) {
    return (
      <p className="text-sm text-text-secondary">
        Nenhuma oportunidade no funil.{' '}
        <Link
          to={`${paths.empresaComercial}?aba=oportunidades`}
          className="inline-flex min-h-11 items-center rounded-control font-medium text-accent-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Abrir Comercial
        </Link>
      </p>
    );
  }
  const maximo = Math.max(0, ...funil.map((f) => f.quantidade));
  const nomes = funil.map((f) => `${f.rotulo}: ${plural(f.quantidade, 'oportunidade', 'oportunidades')}, ${f.valor.texto}`);
  return (
    <ListaNavegavel rotulo="Funil por estágio" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <ul data-grafico="funil" className="flex flex-col gap-2">
          {funil.map((f, i) => (
            <li
              key={f.estagio}
              className={cn(
                'grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-xs transition-opacity duration-[var(--duration-fast)]',
                ativo !== null && ativo !== i ? 'opacity-60' : '',
              )}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') aoApontar(i);
              }}
              onPointerLeave={() => aoApontar(null)}
            >
              <span className="num font-dado tracking-[0.12em] text-text-secondary uppercase">{f.rotulo}</span>
              <span
                className={cn(
                  'h-3 origin-center transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                  ativo === i ? 'scale-y-125' : ativo !== null ? 'scale-y-90' : '',
                )}
              >
                <BarraAnimada eixo="x" fracao={fracaoDoMaximo(f.quantidade, maximo)} indice={i} tom="acento" destacada={ativo === i} />
              </span>
              <span className="num font-dado text-text-primary">
                {f.quantidade} · {f.valor.texto}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ListaNavegavel>
  );
}
