/** @jsxImportSource react */
import { cn } from '../../../../components/ui';
import { formatarCompacto, formatarPercentual } from '../painel/formatacaoDoPainel';
import type { NumeroChave } from '../painel/modelosDosBlocos';
import { EstadoVazioRecorte } from '../EstadoVazioRecorte';
import { BarraB2 } from './BarraB2';
import { ListaNavegavel } from './ListaNavegavel';

/**
 * Gasto por setor (B2, canvas `Claro-2` "(e) Gasto por setor · % da despesa";
 * CSS `proposta-B2.html:505-510`; spec §6.4; `2.3`): só saídas, do maior para o
 * menor, com o balde "Sem setor" -- nome, barra no trilho, valor compacto e %.
 * A honestidade do recorte (achado A2) continua: escopo `setor` diz qual
 * setor a pessoa vê.
 */
export function BarrasPorSetor({
  linhas,
  setorDoRecorte,
  destinoNoToque = null,
}: {
  linhas: readonly { chave: string; nome: string; total: NumeroChave; fracao: number }[];
  setorDoRecorte: string | null;
  destinoNoToque?: string | null;
}) {
  const maximo = Math.max(0, ...linhas.map((l) => l.fracao));
  const nomes = linhas.map((l) => `${l.nome}: ${l.total.texto}, ${formatarPercentual(l.fracao)} do total`);
  return (
    <div data-testid="gasto-por-setor" className="flex flex-col gap-3">
      {linhas.length === 0 ? (
        <EstadoVazioRecorte setorNome={setorDoRecorte} mensagem="Nenhuma saída lançada neste mês." />
      ) : (
        <ListaNavegavel rotulo="Gasto por setor" nomes={nomes} destinoNoToque={destinoNoToque}>
          {({ ativo, aoApontar }) => (
            <ul className={cn('setores', ativo !== null && 'mirando')}>
              {linhas.map((l, i) => (
                <li
                  key={l.chave}
                  className={cn('alvo', ativo === i && 'foco')}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') aoApontar(i);
                  }}
                  onPointerLeave={() => aoApontar(null)}
                >
                  <span className="nome">{l.nome}</span>
                  <span className="barra">
                    <BarraB2 fracao={maximo > 0 ? l.fracao / maximo : 0} indice={i} />
                  </span>
                  <span className="val">{formatarCompacto(l.total.valor / 100)}</span>
                  <span className="pc">{formatarPercentual(l.fracao)}</span>
                </li>
              ))}
            </ul>
          )}
        </ListaNavegavel>
      )}
      {setorDoRecorte !== null ? (
        <p data-testid="gasto-por-setor-rodape" className="border-t border-border-glass pt-3 text-xs text-text-secondary">
          Você vê o setor {setorDoRecorte}
        </p>
      ) : null}
    </div>
  );
}
