/**
 * A pergunta de cargo -- Task 3 do plano A3b, spec B6.
 * Canvas: https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73 (artboard Main)
 *
 * Quando `resolverSoltura` (Task 1, `destinosDoArrasto.ts`) devolve
 * `'perguntar'`, o grau de destino tem MAIS DE UM cargo que quem arrasta pode
 * outorgar -- e chutar um deles seria pior do que perguntar (docblock de
 * `destinosDoArrasto.ts`). Este componente é só a PERGUNTA: a autoridade (quais
 * cargos aparecem) já veio pronta em `pergunta.cargos` (`cargosOutorgaveis`),
 * calculada em `ArrastarNaHierarquia`, nunca recalculada aqui.
 *
 * Molde de `DialogoCriarCargo.tsx`: mesma casca (`Dialog` compartilhado, que
 * já resolve foco preso, Esc, `role="dialog"` e rolagem do body), foco inicial
 * no primeiro botão de cargo.
 */
import { Button } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import type { Cargo } from '../../../lib/services/hierarquia';
import type { FaixaDeGrau, PessoaNaMatriz } from './montarMatriz';
import type { UUID } from '../../../types';

/**
 * O que `ArrastarNaHierarquia` guarda quando `resolverSoltura` devolve
 * `'perguntar'`. `faixa` vem inteira (não só `cargos`) para este componente
 * ler `quantidadePorCargo` sem uma segunda estrutura -- o mesmo Map que a
 * Grade já usa para o headcount de cada chip (`GradeHierarquia.tsx`).
 */
export interface PerguntaDeCargo {
  pessoa: PessoaNaMatriz;
  setorId: UUID | null;
  /** Nome do setor de destino, só para a frase -- não decide autoridade nenhuma. */
  nomeDoSetor: string;
  /** Já filtrados por outorga (`cargosOutorgaveis`) -- nunca todos os da faixa. */
  cargos: Cargo[];
  faixa: FaixaDeGrau;
}

export function DialogoCargoDoDestino({
  pergunta,
  aoEscolher,
  aoFechar,
}: {
  /** `null` = fechado. */
  pergunta: PerguntaDeCargo | null;
  aoEscolher: (cargoId: UUID) => void;
  aoFechar: () => void;
}) {
  // `faixa.nivel` é sempre um número aqui: `resolverSoltura` só devolve
  // 'perguntar' depois de já ter descartado a faixa "Sem cargo definido"
  // (`if (faixa.nivel === null) return { tipo: 'mover', ... }`).
  const nivel = pergunta?.faixa.nivel ?? null;

  return (
    <Dialog
      open={pergunta !== null}
      onClose={aoFechar}
      titulo={nivel !== null ? `Qual cargo do grau ${nivel}?` : 'Qual cargo?'}
      descricao={pergunta ? `${pergunta.pessoa.nome} vai para ${pergunta.nomeDoSetor}.` : undefined}
    >
      {pergunta && (
        <div className="flex flex-col gap-2">
          {pergunta.cargos.map((cargo, indice) => (
            <button
              key={cargo.id}
              type="button"
              // Só o PRIMEIRO leva o marcador de foco inicial -- `Dialog` foca
              // o primeiro `[data-foco-inicial]` que encontrar; dois quebrariam
              // o contrato de "o foco vai para UM lugar previsível".
              data-foco-inicial={indice === 0 ? true : undefined}
              onClick={() => aoEscolher(cargo.id)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-glass-sm border border-border-glass bg-surface px-3 text-left text-sm font-semibold text-text-primary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              <span className="truncate">{cargo.nome}</span>
              {/* O headcount é conteúdo de primeira classe (spec B3), como o
                  chip da Grade já trata -- mesmo `font-numero` + token neutro. */}
              <span className="font-numero text-xs font-semibold text-text-muted">
                {pergunta.faixa.quantidadePorCargo.get(cargo.id) ?? 0}
              </span>
            </button>
          ))}
          <Button type="button" variant="secondary" onClick={aoFechar}>
            Cancelar
          </Button>
        </div>
      )}
    </Dialog>
  );
}
