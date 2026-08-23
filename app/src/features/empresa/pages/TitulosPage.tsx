import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import type { TipoTransacao } from '../../../types';

/**
 * "A pagar" e "A receber" (Task 3) — mesma página, parametrizada por `tipo`:
 * a diferença entre as duas abas é só o rótulo, a frase de vazio e o lado da
 * transação (`saida`/`entrada`). O dado vem de `ListaDeLancamentos` (Task 2),
 * filtrado por `efetivada: false` — pendente é justamente o que ainda não foi
 * liquidado, o motivo de a conta aparecer numa lista de cobrança/recebimento.
 * Mesma gramática de cabeçalho de `PessoasPage`/`HierarquiaPage`: `h1` +
 * subtítulo em `text-text-secondary`, dentro de `p-6 lg:p-8`.
 */
const COPIA = {
  saida: {
    titulo: 'A pagar',
    subtitulo: 'Saídas ainda não liquidadas, das mais próximas de vencer.',
    vazio: 'Nenhuma conta em aberto. Toda saída lançada já foi liquidada.',
    idDoTotal: 'total-a-pagar',
  },
  entrada: {
    titulo: 'A receber',
    subtitulo: 'Entradas previstas que ainda não caíram.',
    vazio: 'Nada a receber em aberto no momento.',
    idDoTotal: 'total-a-receber',
  },
} as const satisfies Record<TipoTransacao, { titulo: string; subtitulo: string; vazio: string; idDoTotal: string }>;

export function TitulosPage({ tipo }: { tipo: TipoTransacao }) {
  const copia = COPIA[tipo];
  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">{copia.titulo}</h1>
        <p className="text-sm text-text-secondary">{copia.subtitulo}</p>
      </header>
      <ListaDeLancamentos filtro={{ tipo, efetivada: false }} vazio={copia.vazio} idDoTotal={copia.idDoTotal} />
    </div>
  );
}
