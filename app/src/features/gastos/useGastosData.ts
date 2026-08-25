/**
 * Seam de dados da aba Gastos.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useTransacoes`, `useCategorias`, `useContas`, `useOrcamentos` e
 * `useCriarTransacao`). A assinatura pública (`GastosData`) só cresce de forma
 * ADITIVA (ver `erro`, abaixo) — a `GastosPage` e seus componentes continuam
 * iguais. Toda a lógica derivada
 * (agrupar por dia, totais, comparativo com o mês anterior, donut, barras de
 * orçamento) vive na página; aqui só entregamos as fontes de dados reais.
 *
 * `erro` (achado da revisão da Task 7 do Volt Empresa): sinaliza se
 * QUALQUER uma das quatro consultas de leitura falhou. Aditivo — não muda
 * `loading` nem nenhum campo existente, e a `GastosPage` (que não lê
 * `erro`) continua exatamente igual. Existe porque `data ?? []` some com a
 * distinção entre "carreguei e está vazio" e "a rede caiu": sem o flag, uma
 * tela que reaproveita este hook mostraria "nenhum lançamento" durante uma
 * falha real, e quem vê isso numa tela de CRIAÇÃO pode relançar um registro
 * que já existe.
 */
import { useCallback, useMemo } from 'react';
import type { Categoria, Conta, Orcamento, TipoTransacao, Transacao } from '../../types';
import {
  useAtualizarOrcamento,
  useAtualizarTransacao,
  useCategorias,
  useContas,
  useCriarOrcamento,
  useCriarTransacao,
  useOrcamentos,
  useRemoverOrcamento,
  useRemoverTransacao,
  useTransacoes,
} from '../../lib/hooks';

/** Campos que o formulário "Adicionar gasto" fornece. */
export type NovoGastoInput = {
  valor: number;
  descricao: string;
  /**
   * `null` é "sem categoria" (achado #2 da revisão final) -- NUNCA `''`.
   * `Transacao.categoria_id` (`types/transacao.ts`) é `UUID | null`; uma
   * string vazia aqui vira `categoria_id: ''` no PATCH/INSERT, e o Postgres
   * rejeita `''` para uma coluna `uuid` (22P02).
   */
  categoria_id: string | null;
  conta_id: string;
  data: string;
  /** Payload de auditoria da origem automática (ex.: `{ fonte: 'nota' }`). */
  origem_metadata?: Record<string, unknown>;
  /**
   * Dívida 19 (Task 15): marca a transação como pendente em vez de liquidada.
   * Campo de FORMULÁRIO, não coluna — `adicionarGasto` o consome para
   * calcular `efetivada` e nunca o repassa adiante. Só `AddGastoDialog` com
   * `permitirPendente` (a `LancamentosPage`) chega a preencher isto; a
   * `GastosPage`/`CompartilharPage` (app pessoal) nunca mandam o campo, então
   * `undefined` aqui continua significando "liquidada" — o comportamento de
   * sempre.
   */
  pendente?: boolean;
  /**
   * Task 17 (o eixo saída × entrada): o tipo da transação. Campo de
   * FORMULÁRIO, mesmo idioma de `pendente` acima — `adicionarGasto` o lê e
   * nunca o repassa adiante. Só `AddGastoDialog` com `permitirEscolherTipo`
   * (a `LancamentosPage`) chega a preencher isto; a `GastosPage`/
   * `CompartilharPage` (app pessoal) nunca mandam o campo, então `undefined`
   * aqui continua significando "saída" — o comportamento de sempre.
   */
  tipo?: TipoTransacao;
};

/** Campos que o formulário "Definir orçamento" fornece na criação. */
export type NovoOrcamentoInput = {
  categoria_id: string;
  limite: number;
  mes_referencia: string;
};

/**
 * Task 17: só a `LancamentosPage` (Volt Empresa) passa `todosOsTipos: true`.
 * Ausente (o padrão) preserva a leitura de sempre — `tipo: 'saida'` — que é
 * o que `GastosPage`/`CompartilharPage` (app pessoal) continuam recebendo
 * sem mudar a chamada. Mesmo padrão de `permitirPendente` em
 * `AddGastoDialog` (Task 15): prop opcional, ausente quando não se aplica,
 * nunca "presente e desabilitada".
 */
export type OpcoesGastosData = {
  /**
   * Quando `true`, a leitura (linha ~90) NÃO filtra por `tipo` — traz saídas
   * E entradas, para a aba Lançamentos listar o que ela mesma cria dos dois
   * tipos. Quando `true`, `categorias` (abaixo) também para de filtrar só
   * despesa — sem isso, o formulário não teria categoria de RECEITA para
   * oferecer ao escolher "Entrada".
   */
  todosOsTipos?: boolean;
};

export type GastosData = {
  loading: boolean;
  /** Verdadeiro se QUALQUER consulta de leitura (transações, categorias, contas, orçamentos) falhou. */
  erro: boolean;
  categorias: Categoria[];
  contas: Conta[];
  orcamentos: Orcamento[];
  transacoes: Transacao[];
  /**
   * Cria uma transação no Supabase (otimista via React Query). Sem
   * `input.tipo` (nenhum caminho do app pessoal manda), grava saída — o
   * comportamento de sempre. Task 17: com `input.tipo`, grava o tipo
   * escolhido (só a `LancamentosPage` chega a mandar).
   */
  adicionarGasto: (input: NovoGastoInput) => void;
  /**
   * Atualiza uma transação existente (otimista via React Query). Reverte a
   * decisão das Tasks 15/17 por ordem do dono (24/08) — spec Empresa 3
   * §6.3: com `input.tipo`/`input.pendente` presentes (só quando
   * `AddGastoDialog` habilita os controles), o PATCH também carrega `tipo`/
   * `efetivada`. Sem eles (o app pessoal), a edição continua tocando só
   * conta/categoria/valor/descrição/data — o comportamento de sempre.
   */
  editarGasto: (id: string, input: NovoGastoInput) => void;
  /** Remove uma transação (otimista via React Query). */
  removerGasto: (id: string) => void;
  /** Cria um orçamento por categoria/mês (otimista via React Query). */
  criarOrcamento: (input: NovoOrcamentoInput) => void;
  /** Atualiza o limite de um orçamento existente (otimista via React Query). */
  editarOrcamento: (id: string, limite: number) => void;
  /** Remove um orçamento (otimista via React Query). */
  removerOrcamento: (id: string) => void;
};

export function useGastosData(opcoes: OpcoesGastosData = {}): GastosData {
  const { todosOsTipos = false } = opcoes;

  // Task 17: leitura condicional. Sem `todosOsTipos`, o filtro continua
  // `tipo: 'saida'`, idêntico a antes desta task — é o que `GastosPage`/
  // `CompartilharPage` (que nunca passam a opção) continuam recebendo. Com
  // `todosOsTipos`, `tipo` vai `undefined` no filtro, e
  // `aplicarFiltroTransacoes` (lib/filtroTransacoes.ts) não filtra a coluna
  // — devolve saídas E entradas. Sem isto, a aba Lançamentos não listaria as
  // entradas que ela mesma acabou de criar (a armadilha que o brief mediu).
  const transacoesQuery = useTransacoes({ tipo: todosOsTipos ? undefined : 'saida' });
  const categoriasQuery = useCategorias();
  const contasQuery = useContas();
  const orcamentosQuery = useOrcamentos();

  const criar = useCriarTransacao();
  const atualizar = useAtualizarTransacao();
  const remover = useRemoverTransacao();

  const criarOrc = useCriarOrcamento();
  const atualizarOrc = useAtualizarOrcamento();
  const removerOrc = useRemoverOrcamento();

  const transacoes = transacoesQuery.data ?? [];
  const contas = contasQuery.data ?? [];
  const orcamentos = orcamentosQuery.data ?? [];

  // Gastos lida apenas com despesas; expõe só as categorias de despesa para o
  // seletor do formulário e para o donut. Task 17: com `todosOsTipos`
  // (só a `LancamentosPage`), expõe despesa E receita — sem isso, o
  // formulário não teria categoria para oferecer ao escolher "Entrada", e
  // `categoriaPorId` (quem lê o nome da categoria na lista) não acharia a
  // categoria de uma entrada recém-criada.
  const categorias = useMemo(
    () =>
      todosOsTipos
        ? (categoriasQuery.data ?? [])
        : (categoriasQuery.data ?? []).filter((c) => c.tipo === 'despesa'),
    [categoriasQuery.data, todosOsTipos],
  );

  const loading =
    transacoesQuery.isLoading ||
    categoriasQuery.isLoading ||
    contasQuery.isLoading ||
    orcamentosQuery.isLoading;

  const erro =
    transacoesQuery.isError ||
    categoriasQuery.isError ||
    contasQuery.isError ||
    orcamentosQuery.isError;

  const adicionarGasto = useCallback(
    (input: NovoGastoInput) => {
      criar.mutate({
        conta_id: input.conta_id,
        categoria_id: input.categoria_id,
        valor: input.valor,
        // Task 17: default é saída (comportamento de sempre). Só vira
        // entrada quando o formulário manda `tipo: 'entrada'` explicitamente
        // — `input.tipo` não existe hoje em nenhum caminho do app pessoal,
        // então `tipo` continua sempre `'saida'` lá.
        tipo: input.tipo ?? 'saida',
        descricao: input.descricao,
        data: input.data,
        origem: 'manual',
        origem_metadata: input.origem_metadata ?? null,
        boleto_url: null,
        // Dívida 19: default é liquidada (comportamento de sempre). Só vira
        // pendente quando o formulário manda `pendente: true` explicitamente
        // — `input.pendente` não existe hoje em nenhum caminho do app
        // pessoal, então `efetivada` continua sempre `true` lá.
        efetivada: input.pendente === true ? false : true,
      });
    },
    [criar],
  );

  const editarGasto = useCallback(
    (id: string, input: NovoGastoInput) => {
      atualizar.mutate({
        id,
        alteracoes: {
          conta_id: input.conta_id,
          categoria_id: input.categoria_id,
          valor: input.valor,
          descricao: input.descricao,
          data: input.data,
          // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) —
          // spec Empresa 3 §6.3: `tipo` e `efetivada` (derivada de
          // `input.pendente`) só entram no PATCH quando `AddGastoDialog` os
          // manda — `input.tipo`/`input.pendente` só existem quando
          // `permitirEscolherTipo`/`permitirPendente` habilitam os controles
          // (a `LancamentosPage`); a `GastosPage`/`CompartilharPage` (app
          // pessoal) nunca mandam esses campos, então o `alteracoes` daqui
          // continua sem `tipo` nem `efetivada` para elas — o comportamento
          // de sempre.
          ...(input.tipo !== undefined ? { tipo: input.tipo } : {}),
          ...(input.pendente !== undefined ? { efetivada: !input.pendente } : {}),
        },
      });
    },
    [atualizar],
  );

  const removerGasto = useCallback(
    (id: string) => {
      remover.mutate(id);
    },
    [remover],
  );

  const criarOrcamento = useCallback(
    (input: NovoOrcamentoInput) => {
      criarOrc.mutate({
        categoria_id: input.categoria_id,
        limite: input.limite,
        mes_referencia: input.mes_referencia,
      });
    },
    [criarOrc],
  );

  const editarOrcamento = useCallback(
    (id: string, limite: number) => {
      atualizarOrc.mutate({ id, alteracoes: { limite } });
    },
    [atualizarOrc],
  );

  const removerOrcamento = useCallback(
    (id: string) => {
      removerOrc.mutate(id);
    },
    [removerOrc],
  );

  return useMemo(
    () => ({
      loading,
      erro,
      categorias,
      contas,
      orcamentos,
      transacoes,
      adicionarGasto,
      editarGasto,
      removerGasto,
      criarOrcamento,
      editarOrcamento,
      removerOrcamento,
    }),
    [
      loading,
      erro,
      categorias,
      contas,
      orcamentos,
      transacoes,
      adicionarGasto,
      editarGasto,
      removerGasto,
      criarOrcamento,
      editarOrcamento,
      removerOrcamento,
    ],
  );
}
