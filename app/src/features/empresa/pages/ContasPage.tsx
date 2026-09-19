import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import {
  useAtualizarConta,
  useAtualizarTransacao,
  useBaixarTitulo,
  useContas,
  useCriarConta,
  useDesconferirTitulo,
  useFaturasDeCartao,
  useGuardaDePeriodoFechado,
  useMeuVinculo,
  usePagarFaturaDeCartao,
  useRemoverConta,
  useTituloEmAberto,
  useTransacoes,
  useTransferirEntreContas,
} from '../../../lib/hooks';
import { podeBaixarTitulo, podeMoverEntreContas } from '../../../lib/permissoes';
import { avisar } from '../../../lib/avisos';
import type { MovimentoNaConta } from '../../../lib/guardaDePeriodoFechado';
import { CartaoConta } from '../../carteira/components/CartaoConta';
import { AddContaDialog } from '../../ajustes/components/AddContaDialog';
import { ExcluirDialog } from '../../ajustes/components/ExcluirDialog';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import { PosicaoDeCaixa } from '../components/financeiro/PosicaoDeCaixa';
import { TitulosPorFaixa } from '../components/financeiro/TitulosPorFaixa';
import { ExtratoDaConta } from '../components/financeiro/ExtratoDaConta';
import { PainelDeConciliacao } from '../components/financeiro/PainelDeConciliacao';
import { FluxoDeCaixa } from '../components/financeiro/FluxoDeCaixa';
import { CartaoDeCredito } from '../components/financeiro/CartaoDeCredito';
import { DialogoDeBaixa } from '../components/financeiro/DialogoDeBaixa';
import { DialogoDeTransferencia } from '../components/financeiro/DialogoDeTransferencia';
import { DialogoDePagamentoDeFatura } from '../components/financeiro/DialogoDePagamentoDeFatura';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import type { AbaDeTitulos } from '../destinoDeTitulo';
import type { Conta, ContaInput } from '../../../types';

function ehAbaDeTitulos(valor: string | null): valor is AbaDeTitulos {
  return valor === 'pagar' || valor === 'receber' || valor === 'conferir';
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
  // T21: a sub-aba do bloco 2 mora em `?aba=` e sobrevive a um reload — o
  // mesmo código de `PendenciasPage.tsx` (que este bloco absorve).
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaDeTitulos = ehAbaDeTitulos(abaParam) ? abaParam : 'pagar';
  function irPara(nova: AbaDeTitulos) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  // 🔴 T22 rodada 1 (I4, spec §6.3): o "Conferir" de um clique é uma BAIXA
  // TOTAL, nunca mais `efetivada: true` gravado na mão — isso diria "pago" sem
  // dizer quanto, quando nem onde. Os três dados têm padrão honesto:
  //   valor = o SALDO da linha da view (nunca o face);
  //   data  = `null`: `baixar_titulo` resolve o hoje DO ESPAÇO no banco;
  //   conta = a conta do próprio título.
  // Título cuja conta é CARTÃO (ou sem conta conhecida) não tem destino honesto
  // para o dinheiro: abre o `DialogoDeBaixa` para a pessoa escolher a conta.
  // Desconferir é ESTORNO (`useDesconferirTitulo` → `estornarUltimaBaixa` →
  // `estornar_baixa`), que respeita a conciliação fechada no banco (55000).
  const atualizarTransacao = useAtualizarTransacao();
  const desconferir = useDesconferirTitulo();
  async function aoBaixar(t: { id: string; conta_id: string; saldo: number }) {
    const contaDoTitulo = (contas.data ?? []).find((c) => c.id === t.conta_id);
    if (!contaDoTitulo || contaDoTitulo.tipo === 'cartao') {
      mudarParametro('baixa', t.id);
      return;
    }
    //  🔴 Rodada 2: `data: null` vira o HOJE DO ESPAÇO no banco — e hoje pode
    //  estar dentro de uma conciliação fechada. A guarda confere ANTES.
    if (!(await liberadoPelaGuarda([{ contaId: t.conta_id, data: null }]))) return;
    baixarTitulo.mutate({ transacaoId: t.id, valor: t.saldo, data: null, contaId: t.conta_id, origem: 'manual' });
  }
  function aoDesconferir(id: string) {
    desconferir.mutate(id);
  }
  //  Só os campos do lançamento (descrição, data, valor, tipo): a pendência já
  //  foi desviada para baixa/estorno dentro de `TitulosPorFaixa`, e nunca vira
  //  `efetivada` gravado direto.
  function aoEditarInline(id: string, campos: Partial<NovoGastoInput>) {
    const resto = { ...campos };
    delete resto.pendente;
    if (Object.keys(resto).length > 0) atualizarTransacao.mutate({ id, alteracoes: resto });
  }

  // ── T22: os três diálogos, com o estado de sub-visão na URL ────────────
  //  `?baixa=<id>`, `?transferencia=1` e `?pagarFatura=<id>` — o mesmo contrato
  //  do `?aba=`: sobrevive a reload e é o deep link. Fechar tira o parâmetro.
  const baixaId = searchParams.get('baixa');
  const transferenciaAberta = searchParams.get('transferencia') === '1';
  const pagarFaturaId = searchParams.get('pagarFatura');
  function mudarParametro(nome: string, valor: string | null) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        if (valor === null) proximo.delete(nome);
        else proximo.set(nome, valor);
        return proximo;
      },
      { replace: true },
    );
  }

  //  O título do diálogo de baixa é a LINHA DA VIEW (ruling R2): `saldo` e
  //  `conta_id` prontos do banco, nunca `Transacao` com o face. Rodada 2: busca
  //  o título ESPECÍFICO (`buscarTituloEmAberto`), nunca procura numa lista que
  //  pode ter parado no teto de 1.000 linhas. "Em aberto" = não efetivado e com
  //  saldo — a view devolve também o liquidado.
  const tituloBuscado = useTituloEmAberto(baixaId);
  const tituloDaBaixa =
    tituloBuscado.data && !tituloBuscado.data.efetivada && tituloBuscado.data.saldo > 0 ? tituloBuscado.data : null;
  const baixarTitulo = useBaixarTitulo();
  const transferir = useTransferirEntreContas();
  const pagarFatura = usePagarFaturaDeCartao();
  const faturasDeCartao = useFaturasDeCartao();
  const faturaAPagar =
    pagarFaturaId === null ? null : (faturasDeCartao.data ?? []).find((f) => f.id === pagarFaturaId) ?? null;

  const contas = useContas();
  // Todas as transações do espaço, sem filtro de período: o saldo de uma
  // conta é histórico completo, não só o mês ativo (diferente do Painel).
  // `incluirTransferencias: true` porque uma transferência MOVE dinheiro entre
  // duas contas de verdade — recortá-la aqui faria os dois saldos mentirem.
  // É o oposto da DRE, que a exclui por omissão (migration 0068 bloco 8, `12.5`).
  const transacoes = useTransacoes({ incluirTransferencias: true });
  const { vinculo } = useMeuVinculo();
  const souDono = vinculo?.papel === 'dono';
  //  FAIL-CLOSED (ruling R7): sem vínculo resolvido, nenhum diálogo que escreve
  //  abre — nem pelo deep link. As RPCs recusariam do mesmo jeito.
  const podeMover = podeMoverEntreContas(vinculo);
  const podeDarBaixa = tituloDaBaixa !== null && podeBaixarTitulo(vinculo, tituloDaBaixa);
  //  Deep link para título que NÃO está em aberto (liquidado, apagado, id
  //  errado): o diálogo abre com a frase de domínio, nunca em silêncio.
  const baixaDeTituloFechado = baixaId !== null && tituloBuscado.isSuccess && tituloDaBaixa === null;

  //  🔴 RODADA 2 — A GUARDA ÚNICA DE PERÍODO CONCILIADO (`lib/guardaDePeriodoFechado`).
  //  Todo caminho de escrita que move dinheiro desta página passa por
  //  `liberadoPelaGuarda` ANTES da mutação: Conferir, interruptor de pendência
  //  (que chega aqui por `aoBaixar`), baixa detalhada, transferência e pagamento
  //  de fatura. Fail-closed: conciliações carregando ou com erro BLOQUEIAM. O
  //  tripwire `tests/tripwire-guarda-de-periodo.spec.ts` falha se um hook de
  //  escrita for chamado numa tela sem esta guarda.
  const guarda = useGuardaDePeriodoFechado((contas.data ?? []).filter((c) => !c.arquivada).map((c) => c.id));
  async function liberadoPelaGuarda(movimentos: MovimentoNaConta[]): Promise<boolean> {
    const veredito = await guarda.conferir(movimentos);
    if (!veredito.permitido) avisar.erro(veredito.motivo);
    return veredito.permitido;
  }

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
      {/* T21/T22 (fase Contas): os blocos nascem numa ContasPage PROVISÓRIA,
          acrescentados sem tirar nada — a T23 reorganiza a tela única.
          `aoTransferir` (T22, ruling R6) abre `DialogoDeTransferencia`, e só
          é passado a quem pode transferir: sem ele o bloco 1 não desenha o
          botão (nunca um botão que o banco vai recusar). */}
      <PosicaoDeCaixa aoTransferir={podeMover ? () => mudarParametro('transferencia', '1') : undefined} />
      <TitulosPorFaixa
        aba={aba}
        aoTrocarAba={irPara}
        aoBaixar={aoBaixar}
        aoDesconferir={aoDesconferir}
        aoEditarInline={aoEditarInline}
        aoRegistrarBaixa={(id) => mudarParametro('baixa', id)}
      />
      <ExtratoDaConta contaId={null} />
      <PainelDeConciliacao contaId={null} />
      <FluxoDeCaixa />
      <CartaoDeCredito aoPagar={(id) => mudarParametro('pagarFatura', id)} />

      {podeDarBaixa || baixaDeTituloFechado ? (
        <DialogoDeBaixa
          key={tituloDaBaixa?.id}
          aberto
          titulo={tituloDaBaixa}
          enviando={baixarTitulo.isPending}
          onFechar={() => mudarParametro('baixa', null)}
          onConfirmar={async (input) => {
            if (!(await liberadoPelaGuarda([{ contaId: input.contaId, data: input.data }]))) return;
            baixarTitulo.mutate(input, { onSuccess: () => mudarParametro('baixa', null) });
          }}
        />
      ) : null}
      {transferenciaAberta && podeMover ? (
        <DialogoDeTransferencia
          aberto
          enviando={transferir.isPending}
          onFechar={() => mudarParametro('transferencia', null)}
          onConfirmar={async (i) => {
            if (!(await liberadoPelaGuarda([{ contaId: i.origem, data: i.data }, { contaId: i.destino, data: i.data }])))
              return;
            transferir.mutate(
              { origemId: i.origem, destinoId: i.destino, valor: i.valor, data: i.data, descricao: i.descricao },
              { onSuccess: () => mudarParametro('transferencia', null) },
            );
          }}
        />
      ) : null}
      {pagarFaturaId !== null && podeMover ? (
        <DialogoDePagamentoDeFatura
          key={pagarFaturaId}
          aberto
          fatura={faturaAPagar}
          nomeDoCartao={(contas.data ?? []).find((c) => c.id === faturaAPagar?.conta_id)?.nome ?? ''}
          enviando={pagarFatura.isPending}
          onFechar={() => mudarParametro('pagarFatura', null)}
          onConfirmar={async (i) => {
            if (!faturaAPagar) return;
            if (
              !(await liberadoPelaGuarda([
                { contaId: i.contaOrigemId, data: i.data },
                { contaId: faturaAPagar.conta_id, data: i.data },
              ]))
            )
              return;
            pagarFatura.mutate(
              { faturaId: faturaAPagar.id, contaOrigemId: i.contaOrigemId, data: i.data },
              { onSuccess: () => mudarParametro('pagarFatura', null) },
            );
          }}
        />
      ) : null}

      {/* h1 removido -- título vem da Topbar (AppShellEmpresa). O LED de "em
          desenvolvimento" foi junto: agora mora dentro do <h1> da Topbar
          (ver TopbarEmpresa.tsx), condicionado ao mesmo `emDesenvolvimento`
          de `itensDeNavegacao.ts`. */}
      <header className="flex items-start justify-end gap-4">
        <Button onClick={abrirNovaConta} className="shrink-0">
          Nova conta
        </Button>
      </header>

      <GlassCard className="flex flex-col gap-4">
        <RotuloDeMicroprocesso codigo="12.4–12.5" texto="contas" />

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
              Isso também apaga TODAS as transações desta conta — e, quando alguma delas
              for uma transferência, a outra ponta some da outra conta junto. Esta ação
              não pode ser desfeita.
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
