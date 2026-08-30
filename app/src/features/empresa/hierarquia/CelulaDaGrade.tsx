/**
 * O `<td>` que recebe uma pessoa arrastada. Vive fora da `GradeHierarquia`
 * porque `useDroppable` é um hook e precisa de UM componente por célula — um
 * hook dentro do `.map()` da grade seria chamada condicional de hook.
 *
 * Os três estados durante o arrasto vêm do canvas (artboard `Main`) e há uma
 * decisão de desenho dentro deles, medida no protótipo em 29/08: o que ACENDE
 * é o que se pode fazer; o que não se pode apenas APAGA. Pintar toda célula
 * recusada de laranja transformava a tela num muro — um gerente delegado vê 18
 * das 20 células fora do próprio alcance — e afogava o alvo real. A recusa fica
 * para a célula sob o cursor, onde ela responde a uma intenção.
 */
import { useDroppable } from '@dnd-kit/core';
import { cn } from '../../../components/ui/utils';
import { celulaAceita, idDaCelula, type QuemOlha } from './destinosDoArrasto';
import type { FaixaDeGrau } from './montarMatriz';
import type { UUID } from '../../../types';

export type EstadoDeArrasto = 'parado' | 'aceso' | 'sobre' | 'apagado' | 'recusado';

export function CelulaDaGrade({
  setorId,
  nomeDoSetor,
  faixa,
  quem,
  arrastando,
  children,
}: {
  setorId: UUID | null;
  /**
   * Nome da coluna -- viaja no `data` do `useDroppable` só para a Task 3
   * (`ArrastarNaHierarquia`) montar a frase do diálogo de pergunta de cargo
   * ("Fulana vai para o Financeiro") sem duplicar a lista de setores num
   * segundo lugar. Não decide autoridade nenhuma.
   */
  nomeDoSetor: string;
  faixa: FaixaDeGrau;
  quem: QuemOlha;
  /** Há alguém pego agora? Só então os estados de arrasto existem. */
  arrastando: boolean;
  children: React.ReactNode;
}) {
  const id = idDaCelula(setorId, faixa.nivel);
  const { setNodeRef, isOver } = useDroppable({ id, data: { setorId, faixa, nomeDoSetor } });
  const aceita = celulaAceita(setorId, faixa, quem);

  const estado: EstadoDeArrasto = !arrastando
    ? 'parado'
    : !aceita.pode
      ? (isOver ? 'recusado' : 'apagado')
      : (isOver ? 'sobre' : 'aceso');

  return (
    <td ref={setNodeRef} data-celula={id} data-estado-arrasto={estado} className="px-1 py-1.5 align-top">
      <div
        className={cn(
          'relative flex h-full min-h-14 flex-col gap-1 rounded-glass p-1.5',
          estado === 'aceso' && 'outline outline-[1.5px] outline-dashed outline-accent/45 -outline-offset-1',
          estado === 'sobre' && 'outline outline-2 outline-accent -outline-offset-1 ring-[6px] ring-accent/10',
          estado === 'apagado' && 'opacity-45',
          estado === 'recusado' && 'outline outline-2 outline-negative/55 -outline-offset-1',
        )}
      >
        {estado === 'recusado' ? (
          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-surface/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-negative">
            {/* cadeado: SVG inline, 12px, mesmo traço 1,7 do resto da tela */}
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
              <rect x="2.6" y="5.4" width="6.8" height="5" rx="1.2" />
              <path d="M4.2 5.4V3.9a1.8 1.8 0 0 1 3.6 0v1.5" />
            </svg>
            {aceita.motivo === 'fora-do-setor' ? 'outro setor' : 'sem alcance'}
          </span>
        ) : null}
        {children}
      </div>
    </td>
  );
}
