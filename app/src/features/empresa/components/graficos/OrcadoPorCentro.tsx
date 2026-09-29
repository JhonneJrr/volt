/** @jsxImportSource react */
import { cn } from '../../../../components/ui';
import { formatarCompacto } from '../painel/formatacaoDoPainel';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { BarraB2 } from './BarraB2';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * Orçado × realizado por centro (B2, canvas `Claro-4` Orçamento; CSS
 * `proposta-B2.html:567-574`; spec §6.11; `2.6`): nome, "realizado de orçado", o
 * selo do percentual e a barra no trilho com o MARCADOR do orçado (a 80 % do
 * trilho: a escala vai até 125 %). Vermelha quando estoura.
 */
export function OrcadoPorCentro({
  centros,
  destinoNoToque = null,
}: {
  centros: readonly { chave: string; nome: string; orcado: NumeroChave; realizado: NumeroChave; fracao: number; estourou: boolean }[];
  destinoNoToque?: string | null;
}) {
  const nomes = centros.map(
    (c) => `${c.nome}: realizado ${c.realizado.texto} de ${c.orcado.texto} orçado${c.estourou ? ', acima do teto' : ''}`,
  );
  return (
    <ListaNavegavel rotulo="Orçado e realizado por centro" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <ul data-grafico="orcado-por-centro" className={cn('orc', ativo !== null && 'mirando')}>
          {centros.map((c, i) => {
            const pct = c.fracao * 100;
            const tom = pct > 100 ? 'neg' : pct > 95 ? 'ale' : 'neu';
            return (
              <li
                key={c.chave}
                className={cn('alvo', ativo === i && 'foco')}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') aoApontar(i);
                }}
                onPointerLeave={() => aoApontar(null)}
              >
                <span className="orc-nome">{c.nome}</span>
                <span className="orc-num">
                  {formatarCompacto(c.realizado.valor / 100)} de {formatarCompacto(c.orcado.valor / 100)}
                </span>
                <span className={`selo ${tom}`}>{Math.round(pct)}%</span>
                <span className="barra">
                  <BarraB2 fracao={Math.min(c.fracao, 1.25) / 1.25} indice={i} classe={c.estourou ? 'acima' : undefined} />
                  <span className="orc-marca" aria-hidden="true" />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </ListaNavegavel>
  );
}
