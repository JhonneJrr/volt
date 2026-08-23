import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import { useAtualizarTransacao } from '../../../lib/hooks';

/**
 * Conferência (Task 4) — o que "Conciliação" virou. Conciliação bancária de
 * verdade pressupõe extrato importado (OFX/Open Finance) e é projeto próprio;
 * esta tela cobre o microprocesso `12.4` (conciliação bancária) numa forma
 * reduzida e declarada: lista o que ainda não foi conferido e deixa marcar
 * manualmente como liquidado (`efetivada = true`) — sem comparar contra
 * extrato nenhum.
 *
 * Mesma gramática de `TitulosPage.tsx`: `h1` + subtítulo em
 * `text-text-secondary`, dentro de `p-6 lg:p-8`. A lista vem de
 * `ListaDeLancamentos` (Task 2), filtrada por `efetivada: false` — pendente é
 * justamente o que ainda não foi conferido — com a prop `acao` (também da
 * Task 2) acrescentando o botão "Conferir" por linha.
 */
export function ConferenciaPage() {
  const atualizar = useAtualizarTransacao();

  return (
    <div data-conferencia className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">Conferência</h1>
        <p className="text-sm text-text-secondary">
          Lançamentos ainda não conferidos. Conferir marca o lançamento como liquidado — não importa extrato
          bancário.
        </p>
      </header>
      <ListaDeLancamentos
        filtro={{ efetivada: false }}
        vazio="Nada pendente de conferência."
        idDoTotal="total-a-conferir"
        acao={{
          rotulo: 'Conferir',
          aoClicar: (t) => atualizar.mutate({ id: t.id, alteracoes: { efetivada: true } }),
        }}
      />
    </div>
  );
}
