import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GlassCard, cn } from '../../../components/ui';
import { agruparPorFaixa, type Faixa } from '../../../lib/aging';
import { formatBRL, hojeBrasilISO } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useAtualizarTransacao, useMeuVinculo, useSetores, useTransacoes } from '../../../lib/hooks';
import { podeEditarTransacao } from '../../../lib/permissoes';
import type { Transacao } from '../../../types';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import { FaixaDeAging } from '../components/FaixaDeAging';
import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';

/**
 * Pendências (Task 3) — o que "A pagar", "A receber" e "Conferência" viram:
 * três telas que eram o MESMO componente (`TitulosPage`, parametrizado por
 * `tipo`) mais uma quase-cópia (`ConferenciaPage`), agora um item de
 * navegação só, com sub-abas (Pagar | Receber | Conferir) — mesmo padrão de
 * casco que `HierarquiaPage` já usa para Pessoas/Cargos/Setores. Cobre os
 * microprocessos `12.1`–`12.4` do `docs/MAPA-DE-PROCESSOS.md`.
 *
 * As rotas ANTIGAS (`empresaPagar`/`empresaReceber`/`empresaConciliacao`)
 * viraram redirects pra cá na Task 4, que também apagou
 * `TitulosPage.tsx`/`ConferenciaPage.tsx`.
 *
 * **Task 8 (Onda C, spec §6, dor 4 do dono):** as 3 sub-abas passam `setores`
 * (via `useSetores(espacoId)`, o MESMO hook de `LancamentosPage`/
 * `GastoPorSetor`) para `ListaDeLancamentos` — puramente aditivo, não mudou
 * nenhum outro comportamento desta tela naquela task.
 *
 * **Task 7 (Onda 2, `12.2`/`12.6`, dívida 24):** as 3 sub-abas agora agrupam
 * seus itens em FAIXAS de vencimento (`agruparPorFaixa`, `lib/aging.ts` —
 * extraído de `AgendaVencimentos.tsx` na Task 6) — um `FaixaDeAging` (rótulo +
 * contagem + soma, cor por urgência) antes de cada `ListaDeLancamentos` da
 * faixa, faixas vazias omitidas. Isto muda a fonte dos itens de cada
 * `ListaDeLancamentos`: em vez de cada uma buscar sozinha via `filtro`, esta
 * página busca (`pendentesSaida`/`pendentesEntrada`, as MESMAS duas queries
 * que já alimentavam os totalizadores do cabeçalho — nenhuma requisição nova)
 * e fatia o resultado por faixa via `itensPreCarregados`. "Conferir" mescla as
 * duas listas client-side (mesma ordenação `data` ascendente) em vez de abrir
 * uma terceira query.
 *
 * Esta mesma task fechou a dívida 24 (dono: "não dá pra dar baixa sem trocar
 * de aba") ligando `edicaoInline` nas 3 sub-abas — a prop já existia em
 * `ListaDeLancamentos` (Task 3 da Fase 3, usada por `LancamentosPage`); aqui
 * ela chega pela primeira vez em Pendências. Como Pendências não tem o estado
 * local que `LancamentosPage.editarCampo` lê para reenviar os 5 campos-base
 * idempotentes, `aoEditarInline` abaixo só repassa os campos que o USUÁRIO
 * tocou direto para `useAtualizarTransacao` (não precisa reenviar nada — o
 * PATCH do Supabase já é parcial por natureza), só traduzindo `pendente`
 * (idioma de `NovoGastoInput`) para `efetivada` (coluna real).
 *
 * `useMesAtivo` (Task 2) — CONTINUA não consumido aqui, de propósito:
 * pendência não é um corte de mês, é atemporal (uma conta vencida em julho
 * continua "a pagar" em agosto até ser liquidada). Trocar o mês na topbar não
 * esvazia esta lista — decisão que não tinha teste até a Task 7
 * (`aging-pendencias.spec.ts`, último teste do arquivo).
 *
 * **Achado da revisão da Task 7 (fix nesta mesma task):** como as 3 sub-abas
 * agora SEMPRE passam `itensPreCarregados` (mesmo `[]`) para
 * `ListaDeLancamentos`, o guard interno dela de `isPending`/`isError`
 * (`buscaPropriaHabilitada && isPending`, `ListaDeLancamentos.tsx:295-309`)
 * nunca dispara — ela não sabe distinguir "ainda carregando" de "carreguei e
 * é zero". Sem um guard NESTA página, o primeiro load mostrava o texto de
 * "vazio" por um instante, antes do conteúdo real chegar. `EstadoDaBusca`
 * abaixo replica o padrão de `LancamentosPage.tsx:292` (skeleton
 * `animate-pulse`/`role="status"` enquanto `isPending`, mensagem de erro
 * `role="alert"` enquanto `isError`) por cima de `PainelPorFaixas`.
 *
 * ── A barra de sub-abas ──────────────────────────────────────────────────
 * O brief pede "o MESMO componente de sub-abas da Hierarquia". Não existe um
 * componente exportado para importar: `BarraDeAbas` mora dentro de
 * `HierarquiaPage.tsx`, sem `export` (arquivo só exporta `HierarquiaPage`) —
 * e ela guarda a aba ativa em `useState` local, que reseta ao recarregar a
 * página. Esta tela precisa que a aba sobreviva a um reload (`?aba=` na
 * URL), o que `BarraDeAbas` não faz. Por isso `BarraDeSubAbas` abaixo é uma
 * cópia do MESMO padrão visual/a11y (mesmo `role="tablist"`, mesmo
 * sublinhado `border-accent-strong` na aba ativa, mesmo par
 * `aria-selected`/`aria-controls`), só trocando a fonte da verdade de
 * `useState` para `useSearchParams`.
 */

const ABAS = [
  { id: 'pagar', rotulo: 'Pagar' },
  { id: 'receber', rotulo: 'Receber' },
  { id: 'conferir', rotulo: 'Conferir' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pagar' || valor === 'receber' || valor === 'conferir';
}

/** Soma em centavos inteiros — float diverge do numeric exato do Postgres. */
function somarCentavos(itens: { valor: number }[] | undefined): number {
  return (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100;
}

export function PendenciasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'pagar';

  function irPara(nova: AbaId) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  // Task 8: mesmo hook que `LancamentosPage`/`GastoPorSetor` já usam.
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);

  // Ajustes pós-teste (02/09): a lista só OFERECE "Conferir"/edição para a
  // linha que a policy `transacoes_update` deixaria alterar. Enquanto o
  // vínculo não resolveu (ou falhou), ninguém recebe a ação — nunca oferecer
  // o que pode ser recusado; quem decide de verdade continua sendo o RLS.
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const podeEditar = (t: Transacao) => !vinculoPending && podeEditarTransacao(t, vinculo, usuarioId);

  // "Conferir" funciona a partir das 3 sub-abas — mesma mutação de
  // `ConferenciaPage.tsx`, uma instância só, compartilhada.
  const atualizar = useAtualizarTransacao();
  const acaoConferir = {
    rotulo: 'Conferir',
    aoClicar: (t: { id: string }) => atualizar.mutate({ id: t.id, alteracoes: { efetivada: true } }),
  };

  // Task 7 (dívida 24): mesma mutação acima, só com os campos que o USUÁRIO
  // tocou em `ListaDeLancamentos` — nenhum reenvio idempotente dos 5 campos-
  // base (aquilo é problema de `LancamentosPage.editarCampo`, que precisa
  // reconstruir um `NovoGastoInput` inteiro; um PATCH parcial no Supabase não
  // exige isso). Só `pendente` (idioma de formulário) não é coluna: vira
  // `efetivada` invertida, a mesma tradução de `useGastosData.editarGasto`.
  function aoEditarInline(id: string, campos: Partial<NovoGastoInput>) {
    const { pendente, ...resto } = campos;
    atualizar.mutate({
      id,
      alteracoes: {
        ...resto,
        ...(pendente !== undefined ? { efetivada: !pendente } : {}),
      },
    });
  }
  const edicaoInline = { aoEditar: aoEditarInline };

  // Totalizadores do cabeçalho: independem de qual sub-aba está aberta. Os
  // mesmos filtros que alimentam as faixas de Pagar/Receber abaixo — mesma
  // `queryKey`, então não duplica requisição enquanto a aba correspondente
  // estiver montada.
  const pendentesSaida = useTransacoes({ tipo: 'saida', efetivada: false, ordem: 'asc' });
  const pendentesEntrada = useTransacoes({ tipo: 'entrada', efetivada: false, ordem: 'asc' });
  const totalAPagar = somarCentavos(pendentesSaida.data);
  const totalAReceber = somarCentavos(pendentesEntrada.data);
  const liquido = Math.round((totalAReceber - totalAPagar) * 100) / 100;

  const hojeISO = useMemo(hojeBrasilISO, []);
  //  ⚠️ `(t) => t.valor` é o valor de FACE, e aqui é dito em voz alta (T16):
  // esta página ainda lê `Transacao`, que não carrega a baixa. Quem a troca
  // pelo saldo é a `ContasPage` (T23), que absorve esta página inteira.
  const faixasPagar = useMemo(
    () => agruparPorFaixa(pendentesSaida.data ?? [], hojeISO, (t) => t.valor),
    [pendentesSaida.data, hojeISO],
  );
  const faixasReceber = useMemo(
    () => agruparPorFaixa(pendentesEntrada.data ?? [], hojeISO, (t) => t.valor),
    [pendentesEntrada.data, hojeISO],
  );
  // "Conferir" mescla as duas queries acima (mesmo `ordem: 'asc'`, refeito
  // aqui porque juntar dois arrays já ordenados não preserva a ordem) em vez
  // de abrir uma terceira query igual à antiga `filtro: { efetivada: false,
  // ordem: 'asc' }` sem `tipo`.
  const itensConferir = useMemo(
    () => [...(pendentesSaida.data ?? []), ...(pendentesEntrada.data ?? [])].sort((a, b) => (a.data < b.data ? -1 : 1)),
    [pendentesSaida.data, pendentesEntrada.data],
  );
  const faixasConferir = useMemo(() => agruparPorFaixa(itensConferir, hojeISO, (t) => t.valor), [itensConferir, hojeISO]);

  // Achado da revisão (ver docblock): cada sub-aba só depende das query(ies)
  // que a alimentam -- "Conferir" mescla as duas, então só termina de
  // carregar quando AMBAS resolverem.
  const carregandoPagar = pendentesSaida.isPending;
  const erroPagar = pendentesSaida.isError;
  const carregandoReceber = pendentesEntrada.isPending;
  const erroReceber = pendentesEntrada.isError;
  const carregandoConferir = pendentesSaida.isPending || pendentesEntrada.isPending;
  const erroConferir = pendentesSaida.isError || pendentesEntrada.isError;

  return (
    <div data-pendencias className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 px-6 pt-6 lg:px-8 lg:pt-8">
        {/* h1 removido -- título vem da Topbar (AppShellEmpresa) */}
        <RotuloDeMicroprocesso codigo="12.1–12.4" texto="pendências" />
        {/* Achado #7 da revisão final: esta página, ao contrário das outras 4
            (Painel/Lançamentos/DRE/Orçamento), já tem um `Eyebrow` de PÁGINA
            logo acima ("12.1–12.4 · pendências") -- reusar o MESMO tratamento
            uppercase/tracked (o que as outras 4 fazem para o subtítulo delas,
            sem um Eyebrow de página por cima) lia como um segundo Eyebrow
            colado no primeiro. O spec original (Task 11, `task-11-brief.md`)
            já pedia "uma linha, `text-text-muted`" -- texto simples, sem
            caixa alta nem tracking, é o que separa visualmente o subtítulo do
            Eyebrow acima dele. */}
        <p className="text-sm text-text-muted">cobrar e pagar</p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Totalizador rotulo="a pagar" valor={totalAPagar} tom="negativo" testId="pendencias-total-a-pagar" />
          <Totalizador rotulo="a receber" valor={totalAReceber} tom="positivo" testId="pendencias-total-a-receber" />
          <Totalizador
            rotulo="líquido"
            valor={liquido}
            tom={liquido >= 0 ? 'positivo' : 'negativo'}
            testId="pendencias-total-liquido"
          />
        </div>

        <BarraDeSubAbas ativa={aba} aoTrocar={irPara} />
      </div>

      {/* Mesmo cuidado de `HierarquiaPage`: só o painel ativo é MONTADO — um
          `hidden` deixaria os três `ListaDeLancamentos` rodando `useTransacoes`
          ao mesmo tempo, sem necessidade nenhuma (o cabeçalho já tem suas
          próprias duas queries, acima). */}
      {aba === 'pagar' && (
        <div id="painel-pagar" role="tabpanel" aria-labelledby="aba-pagar" className="px-6 pb-8 lg:px-8">
          <EstadoDaBusca carregando={carregandoPagar} erro={erroPagar}>
            <PainelPorFaixas
              faixas={faixasPagar}
              vazio="Nenhuma conta em aberto. Toda saída lançada já foi liquidada."
              idDoTotalBase="total-a-pagar"
              acao={acaoConferir}
              setores={setores}
              edicaoInline={edicaoInline}
              podeEditar={podeEditar}
            />
          </EstadoDaBusca>
        </div>
      )}

      {aba === 'receber' && (
        <div id="painel-receber" role="tabpanel" aria-labelledby="aba-receber" className="px-6 pb-8 lg:px-8">
          <EstadoDaBusca carregando={carregandoReceber} erro={erroReceber}>
            <PainelPorFaixas
              faixas={faixasReceber}
              vazio="Nada a receber em aberto no momento."
              idDoTotalBase="total-a-receber"
              acao={acaoConferir}
              setores={setores}
              edicaoInline={edicaoInline}
              podeEditar={podeEditar}
            />
          </EstadoDaBusca>
        </div>
      )}

      {aba === 'conferir' && (
        <div id="painel-conferir" role="tabpanel" aria-labelledby="aba-conferir" className="px-6 pb-8 lg:px-8">
          <EstadoDaBusca carregando={carregandoConferir} erro={erroConferir}>
            <PainelPorFaixas
              faixas={faixasConferir}
              vazio="Nada pendente de conferência."
              idDoTotalBase="total-a-conferir"
              acao={acaoConferir}
              setores={setores}
              edicaoInline={edicaoInline}
              podeEditar={podeEditar}
            />
          </EstadoDaBusca>
        </div>
      )}
    </div>
  );
}

/**
 * Achado da revisão da Task 7: guard de `isPending`/`isError` NO NÍVEL DA
 * PÁGINA, mesmo padrão de `LancamentosPage.tsx:292` (skeleton
 * `animate-pulse`/`role="status"` enquanto carrega, mensagem `role="alert"`
 * em erro) — necessário porque `PainelPorFaixas` sempre passa
 * `itensPreCarregados` para `ListaDeLancamentos`, desligando o guard PRÓPRIO
 * dela (`buscaPropriaHabilitada` fica `false`).
 */
function EstadoDaBusca({
  carregando,
  erro,
  children,
}: {
  carregando: boolean;
  erro: boolean;
  children: ReactNode;
}) {
  if (carregando) {
    return (
      <div className="h-72 animate-pulse rounded-glass bg-surface" role="status" aria-live="polite">
        <span className="sr-only">Carregando lançamentos…</span>
      </div>
    );
  }

  if (erro) {
    return (
      <GlassCard padding="none">
        <p role="alert" className="p-5 text-sm text-negative">
          Não consegui carregar agora. Recarregue a página.
        </p>
      </GlassCard>
    );
  }

  return <>{children}</>;
}

/**
 * Task 7: uma sub-aba inteira, em faixas de aging. Sem faixas (a busca ainda
 * não voltou, ou não há nenhum item pendente), cai para UMA
 * `ListaDeLancamentos` com `itensPreCarregados={[]}` — é ela quem já sabe
 * desenhar o cartão de "vazio" (`vazio`), sem duplicar aquele texto aqui.
 * `filtro={{}}` em toda chamada: com `itensPreCarregados` presente, `filtro`
 * fica ignorado (busca própria desligada) — ver o comentário da prop em
 * `ListaDeLancamentos.tsx`.
 */
function PainelPorFaixas({
  faixas,
  vazio,
  idDoTotalBase,
  acao,
  setores,
  edicaoInline,
  podeEditar,
}: {
  faixas: Faixa<Transacao>[];
  vazio: string;
  idDoTotalBase: string;
  acao: { rotulo: string; aoClicar: (t: { id: string }) => void };
  setores: { id: string; nome: string }[] | undefined;
  edicaoInline: { aoEditar: (id: string, campos: Partial<NovoGastoInput>) => void };
  podeEditar: (t: Transacao) => boolean;
}) {
  if (faixas.length === 0) {
    return (
      <ListaDeLancamentos
        filtro={{}}
        itensPreCarregados={[]}
        vazio={vazio}
        idDoTotal={idDoTotalBase}
        acao={acao}
        setores={setores}
        edicaoInline={edicaoInline}
        podeEditar={podeEditar}
      />
    );
  }

  // Soma de TODAS as faixas -- mantém o `data-testid={idDoTotalBase}` que já
  // existia ANTES desta task (`total-a-pagar`/`total-a-receber`/
  // `total-a-conferir`, consumido por `checkbox-pendente.spec.ts`/
  // `eixo-saida-entrada.spec.ts`), agora como o total GERAL da sub-aba — cada
  // `ListaDeLancamentos` de faixa continua com o seu próprio total PARCIAL
  // (rótulo "Total" de dentro do card, escopado à faixa), sob um id distinto
  // (`${idDoTotalBase}-${faixa.id}`). Achado Minor da revisão: "Total geral"
  // aqui embaixo, para não ler como repetição do "Total" de cada card.
  const totalGeral = faixas.reduce((soma, faixa) => soma + faixa.total, 0);

  return (
    <div className="flex flex-col gap-4">
      {faixas.map((faixa) => (
        <div key={faixa.id} className="flex flex-col gap-2">
          <FaixaDeAging faixa={faixa} />
          <ListaDeLancamentos
            filtro={{}}
            itensPreCarregados={faixa.itens}
            vazio={vazio}
            idDoTotal={`${idDoTotalBase}-${faixa.id}`}
            acao={acao}
            setores={setores}
            edicaoInline={edicaoInline}
            podeEditar={podeEditar}
          />
        </div>
      ))}
      <div className="flex justify-between rounded-glass-sm bg-surface px-4 py-3 text-sm font-semibold text-text-primary">
        <span>Total geral</span>
        <span data-testid={idDoTotalBase} className="num font-dado">
          {formatBRL(totalGeral)}
        </span>
      </div>
    </div>
  );
}

/** Mesmo estilo `.vt` do protótipo (`prototipo-funcional/index.html`): pílula
 *  compacta, rótulo em caixa baixa, valor em destaque — aqui via tokens
 *  semânticos (`bg-positive-soft`/`bg-negative-soft`), nunca cor crua. */
function Totalizador({
  rotulo,
  valor,
  tom,
  testId,
}: {
  rotulo: string;
  valor: number;
  tom: 'positivo' | 'negativo';
  testId: string;
}) {
  return (
    <div
      className={cn(
        'flex-1 rounded-glass-sm p-3 font-dado text-xs',
        tom === 'positivo' ? 'bg-positive-soft text-positive' : 'bg-negative-soft text-negative',
      )}
    >
      {rotulo}
      <span data-testid={testId} className="num font-dado mt-0.5 block text-sm font-bold">
        {formatBRL(valor)}
      </span>
    </div>
  );
}

/** Cópia do padrão visual/a11y de `BarraDeAbas` (`HierarquiaPage.tsx`), com a
 *  fonte da verdade em `?aba=` (via `useSearchParams`) em vez de `useState`
 *  local — ver o docblock do arquivo para o porquê de não importar de lá. */
function BarraDeSubAbas({ ativa, aoTrocar }: { ativa: AbaId; aoTrocar: (a: AbaId) => void }) {
  return (
    <div role="tablist" aria-label="Pendências" className="flex gap-6 border-b border-border-glass text-sm">
      {ABAS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`aba-${item.id}`}
          aria-selected={ativa === item.id}
          aria-controls={`painel-${item.id}`}
          onClick={() => aoTrocar(item.id)}
          className={cn(
            'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
            'duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ativa === item.id
              ? 'border-accent-strong text-text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary',
          )}
        >
          {item.rotulo}
        </button>
      ))}
    </div>
  );
}
