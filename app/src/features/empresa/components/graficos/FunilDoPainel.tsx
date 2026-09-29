/** @jsxImportSource react */
import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { paths } from '../../../../routes/paths';
import { formatarCompacto, plural } from '../painel/formatacaoDoPainel';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { BarraB2 } from './BarraB2';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * O funil por estágio (B2, canvas `Claro-3` "(d) Funil por estágio · qtd. e
 * valor"; CSS `proposta-B2.html:511-524`; spec §6.5; `4.2`), de hoje: estágio,
 * barra centrada (a maior é a 1ª, +2%), quantidade e valor. Os estágios do
 * contrato, inclusive vazios.
 */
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
  const maximo = Math.max(0, ...funil.map((f) => f.valor.valor)) * 1.02;
  const nomes = funil.map((f) => `${f.rotulo}: ${plural(f.quantidade, 'oportunidade', 'oportunidades')}, ${f.valor.texto}`);
  return (
    <ListaNavegavel rotulo="Funil por estágio" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <div data-grafico="funil" className={cn('funil', ativo !== null && 'mirando')}>
          {funil.map((f, i) => (
            <div
              key={f.estagio}
              className={cn('funil-l alvo', ativo === i && 'foco')}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') aoApontar(i);
              }}
              onPointerLeave={() => aoApontar(null)}
            >
              <span className="nome">{f.rotulo}</span>
              <span className="barra">
                <BarraB2 fracao={maximo > 0 ? f.valor.valor / maximo : 0} indice={i} origem="centro" />
              </span>
              <span className="q">{f.quantidade}</span>
              <span className="val">{formatarCompacto(f.valor.valor / 100)}</span>
            </div>
          ))}
        </div>
      )}
    </ListaNavegavel>
  );
}
