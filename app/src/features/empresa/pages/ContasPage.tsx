import { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import {
  useAtualizarConta,
  useContas,
  useCriarConta,
  useMeuVinculo,
  useRemoverConta,
  useTransacoes,
} from '../../../lib/hooks';
import { CartaoConta } from '../../carteira/components/CartaoConta';
import { AddContaDialog } from '../../ajustes/components/AddContaDialog';
import { ExcluirDialog } from '../../ajustes/components/ExcluirDialog';
import { itensParaNav } from '../itensDeNavegacao';
import type { Conta, ContaInput } from '../../../types';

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
 * empresa, com o saldo de cada uma. Task 9 acrescenta o CRUD: criar, editar e
 * remover.
 *
 * **Não é a `CarteiraPage` do Pessoal reaproveitada** (423 linhas presas a
 * `CardInvestimentos`/`EvolucaoPatrimonio`/`Reservatorio`/`GotaCriacao`/
 * `LequeMagnetico` — nenhum desses conceitos existe aqui). O que se reusa é o
 * cartão apresentacional `CartaoConta` (`features/carteira/components`, sem
 * callbacks), os hooks `useContas`/`useTransacoes`/`useCriarConta`/
 * `useAtualizarConta`/`useRemoverConta` (já cientes de espaço, 0024) e o
 * `AddContaDialog` do Pessoal (`features/ajustes/components`) — um dialog
 * limpo, sem acoplamento à tela de Ajustes.
 *
 * `ContaInput` (o payload do `onSalvar` do dialog) mora em `types/conta.ts`
 * desde esta task — antes vivia dentro de `features/ajustes/useAjustesData.ts`,
 * uma feature do Pessoal que esta página não deveria importar. O
 * `arquivada: false` que o seam de Ajustes injeta ao criar
 * (`useAjustesData.ts`) é injetado aqui também: `AddContaDialog` não faz
 * isso sozinho, é responsabilidade de quem o chama.
 *
 * Remover é gated a `souDono` NA TELA (achado da Fase 3: "+ Novo oferecido a
 * quem o RLS recusa" — nunca oferecer um botão que o backend vai recusar). A
 * policy `contas_delete` (0032) já é dono-only no banco; aqui é só a mesma
 * regra refletida na UI, via `useMeuVinculo` (fail-closed: enquanto o vínculo
 * não resolveu, `souDono` é `false`, nunca um botão otimista). Editar é
 * aberto a qualquer pessoa da empresa, como o resto da tela.
 *
 * O saldo de cada conta é DERIVADO, nunca uma coluna: `saldo_inicial +
 * entradas − saídas`, somado em CENTAVOS inteiros (nunca float — mesma
 * disciplina de `lib/agregacao.ts`) e só dividido por 100 na hora de montar o
 * objeto que `CartaoConta` recebe. Cartão de crédito é tratado dentro do
 * próprio `CartaoConta` (fatura = saldo negativo virado positivo) — esta
 * página não replica essa regra.
 *
 * Duas queries de leitura, cada uma com o próprio gate de
 * `isPending`/`isError` — mesma disciplina do Painel/DRE: nunca uma lista
 * fabricada enquanto o dado ainda está em voo ou falhou.
 *
 * Estado vazio HONESTO: uma empresa sempre nasce com ao menos a conta "Caixa"
 * do seed — uma lista vazia aqui nunca é "a empresa não tem conta", é falha de
 * rede, e o texto diz isso.
 *
 * Sem recorte por permissão na LEITURA: toda pessoa da empresa vê onde o
 * dinheiro está.
 */
export function ContasPage() {
  const contas = useContas();
  // Todas as transações do espaço, sem filtro de período: o saldo de uma
  // conta é histórico completo, não só o mês ativo (diferente do Painel).
  const transacoes = useTransacoes();
  const { vinculo } = useMeuVinculo();
  const souDono = vinculo?.papel === 'dono';

  // Busca o item "Contas" para verificar se está em desenvolvimento
  const itemContas = useMemo(() => itensParaNav(true).find((i) => i.rotulo === 'Contas'), []);

  const criarConta = useCriarConta();
  const atualizarConta = useAtualizarConta();
  const removerConta = useRemoverConta();

  const [dialogAberto, setDialogAberto] = useState(false);
  const [contaEmEdicao, setContaEmEdicao] = useState<Conta | null>(null);
  const [contaParaRemover, setContaParaRemover] = useState<Conta | null>(null);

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
  const contasAtivas = (contas.data ?? []).filter((c) => !c.arquivada).length;

  function abrirNovaConta() {
    setContaEmEdicao(null);
    setDialogAberto(true);
  }

  function abrirEdicao(conta: Conta) {
    setContaEmEdicao(conta);
    setDialogAberto(true);
  }

  function fecharDialog() {
    setDialogAberto(false);
  }

  function salvar(input: ContaInput) {
    if (contaEmEdicao) {
      atualizarConta.mutate({ id: contaEmEdicao.id, alteracoes: input });
    } else {
      // Mesmo seam de `useAjustesData.ts`: uma conta nasce sempre não-arquivada.
      criarConta.mutate({ ...input, arquivada: false });
    }
    fecharDialog();
  }

  function solicitarRemocao(conta: Conta) {
    setContaParaRemover(conta);
    fecharDialog();
  }

  function confirmarRemocao() {
    if (contaParaRemover) removerConta.mutate(contaParaRemover.id);
    setContaParaRemover(null);
  }

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-text-primary">Contas</h1>
          {itemContas?.emDesenvolvimento && (
            <span aria-hidden className="led-wip size-[6px] shrink-0 rounded-full bg-warning" title="Em desenvolvimento" />
          )}
        </div>
        <Button onClick={abrirNovaConta} className="shrink-0">
          Nova conta
        </Button>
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
              <div key={conta.id} className="group relative">
                <CartaoConta
                  conta={conta}
                  saldo={
                    Math.round(conta.saldo_inicial * 100 + (saldosPorContaCentavos.get(conta.id) ?? 0)) / 100
                  }
                />
                <div className="absolute right-3 top-3 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => abrirEdicao(conta)}
                    aria-label={`Editar conta ${conta.nome}`}
                    title={`Editar conta ${conta.nome}`}
                    className={cn(
                      'flex size-7 items-center justify-center rounded-glass-sm',
                      'text-text-secondary opacity-0 transition-[opacity,background-color,color]',
                      'duration-[var(--duration-fast)] ease-glass group-hover:opacity-100 group-focus-within:opacity-100',
                      'hover:bg-surface-hover hover:text-text-primary',
                      'focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    )}
                  >
                    <Pencil size={14} aria-hidden />
                  </button>
                  {souDono ? (
                    <button
                      type="button"
                      onClick={() => solicitarRemocao(conta)}
                      disabled={removerConta.isPending}
                      aria-label={`Remover conta ${conta.nome}`}
                      title={`Remover conta ${conta.nome}`}
                      className={cn(
                        'flex size-7 items-center justify-center rounded-glass-sm',
                        'text-text-secondary opacity-0 transition-[opacity,background-color,color]',
                        'duration-[var(--duration-fast)] ease-glass group-hover:opacity-100 group-focus-within:opacity-100',
                        'hover:bg-negative-soft hover:text-negative',
                        'focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2',
                        'disabled:opacity-60',
                      )}
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <AddContaDialog
        open={dialogAberto}
        onClose={fecharDialog}
        onSalvar={salvar}
        registroEmEdicao={contaEmEdicao}
        onExcluir={contaEmEdicao && souDono ? () => solicitarRemocao(contaEmEdicao) : undefined}
      />

      <ExcluirDialog
        open={contaParaRemover !== null}
        onClose={() => setContaParaRemover(null)}
        titulo={`Excluir "${contaParaRemover?.nome ?? 'conta'}"?`}
        confirmLabel="Excluir tudo"
        jaArquivada={contaParaRemover?.arquivada ?? false}
        descricao={
          <div className="flex flex-col gap-3">
            <p
              role="alert"
              className="rounded-glass-sm border border-negative/40 bg-negative-soft p-3 font-medium text-negative"
            >
              Isso também apaga TODAS as transações desta conta. Esta ação não pode ser desfeita.
            </p>
            <p>
              Se você só quer tirar a conta das listas sem perder o histórico,{' '}
              <strong className="text-text-primary">arquive</strong> em vez de excluir.
              {contasAtivas <= 1 && !contaParaRemover?.arquivada ? (
                <> Sem nenhuma conta ativa você não conseguirá lançar novas transações.</>
              ) : null}
            </p>
          </div>
        }
        onArquivar={() => {
          if (contaParaRemover) atualizarConta.mutate({ id: contaParaRemover.id, alteracoes: { arquivada: true } });
          setContaParaRemover(null);
        }}
        onConfirm={confirmarRemocao}
      />
    </div>
  );
}
