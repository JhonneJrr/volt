import { useMemo } from 'react';
import { GlassCard } from '../../../components/ui';
import { useContas, useTransacoes } from '../../../lib/hooks';
import { CartaoConta } from '../../carteira/components/CartaoConta';

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão que
 * `PainelPage.tsx`/`DrePage.tsx`/`LancamentosPage.tsx`/`HierarquiaPage.tsx`
 * já usam. Copiada como função local de propósito (Global Constraint desta
 * fase): `Eyebrow` NÃO é um componente compartilhado, é uma cópia de 9 linhas
 * em cada página que a usa.
 */
function Eyebrow({ codigo, texto }: { codigo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
      <span className="text-accent-strong">{codigo}</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}

/**
 * Contas (Task 8, microprocessos `12.4`–`12.5` — ver
 * `docs/MAPA-DE-PROCESSOS.md`): a lista de contas bancárias/caixa/cartões da
 * empresa, com o saldo de cada uma. Rota + navegação + a LISTA, read-only —
 * criar/editar/apagar conta é a Task 9, um dispatch separado.
 *
 * **Não é a `CarteiraPage` do Pessoal reaproveitada** (423 linhas presas a
 * `CardInvestimentos`/`EvolucaoPatrimonio`/`Reservatorio`/`GotaCriacao`/
 * `LequeMagnetico` — nenhum desses conceitos existe aqui). O que se reusa é o
 * cartão apresentacional `CartaoConta` (`features/carteira/components`, sem
 * callbacks) e os hooks `useContas`/`useTransacoes`, que já são cientes de
 * espaço (0024).
 *
 * O saldo de cada conta é DERIVADO, nunca uma coluna: `saldo_inicial +
 * entradas − saídas`, somado em CENTAVOS inteiros (nunca float — mesma
 * disciplina de `lib/agregacao.ts`) e só dividido por 100 na hora de montar o
 * objeto que `CartaoConta` recebe. Cartão de crédito é tratado dentro do
 * próprio `CartaoConta` (fatura = saldo negativo virado positivo) — esta
 * página não replica essa regra.
 *
 * Duas queries, cada uma com o próprio gate de `isPending`/`isError` — mesma
 * disciplina do Painel/DRE: nunca uma lista fabricada enquanto o dado ainda
 * está em voo ou falhou.
 *
 * Estado vazio HONESTO: uma empresa sempre nasce com ao menos a conta "Caixa"
 * do seed — uma lista vazia aqui nunca é "a empresa não tem conta", é falha de
 * rede, e o texto diz isso.
 *
 * Sem recorte por permissão: toda pessoa da empresa vê onde o dinheiro está.
 */
export function ContasPage() {
  const contas = useContas();
  // Todas as transações do espaço, sem filtro de período: o saldo de uma
  // conta é histórico completo, não só o mês ativo (diferente do Painel).
  const transacoes = useTransacoes();

  const saldosPorContaCentavos = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const t of transacoes.data ?? []) {
      const centavos = Math.round(t.valor * 100);
      const atual = mapa.get(t.conta_id) ?? 0;
      mapa.set(t.conta_id, atual + (t.tipo === 'entrada' ? centavos : -centavos));
    }
    return mapa;
  }, [transacoes.data]);

  const carregando = contas.isPending || transacoes.isPending;
  const algumErro = contas.isError || transacoes.isError;

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">Contas</h1>
        <p className="text-sm text-text-secondary">
          Onde o dinheiro está: o saldo de cada conta, carteira e cartão da empresa.
        </p>
      </header>

      <GlassCard className="flex flex-col gap-4">
        <Eyebrow codigo="12.4–12.5" texto="contas" />

        {algumErro ? (
          <p role="alert" className="text-sm text-negative">
            Não consegui carregar as contas agora. Recarregue a página.
          </p>
        ) : carregando ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-live="polite">
            <span className="sr-only">Carregando contas…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[68px] animate-pulse rounded-glass-sm bg-surface" />
            ))}
          </div>
        ) : (contas.data?.length ?? 0) === 0 ? (
          // Toda empresa nasce com ao menos a conta "Caixa" (seed) — chegar
          // aqui de verdade é falha de rede, nunca ausência genuína. O texto
          // não afirma "você não tem contas", que seria mentira de contexto.
          <p className="text-sm text-text-muted">
            Não consegui carregar suas contas agora. Recarregue a página.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {contas.data?.map((conta) => (
              <CartaoConta
                key={conta.id}
                conta={conta}
                saldo={Math.round(conta.saldo_inicial * 100 + (saldosPorContaCentavos.get(conta.id) ?? 0)) / 100}
              />
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
