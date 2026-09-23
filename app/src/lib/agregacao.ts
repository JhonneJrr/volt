import type { Categoria, Transacao, UUID } from '../types';
import type { Setor } from './services/hierarquia';

/**
 * Uma linha da DRE gerencial (microprocesso `2.3`, apuração da DRE gerencial —
 * ver `docs/MAPA-DE-PROCESSOS.md`): receita, despesa e saldo de UMA categoria
 * (ou da linha "sem categoria", quando `categoriaId` é `null`).
 */
export interface LinhaDre {
  categoriaId: string | null;
  receita: number;
  despesa: number;
  saldo: number;
}

/** Centavos inteiros durante a soma; divide só na saída. Float diverge do numeric do Postgres. */
function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

/**
 * Agrega transações por `categoria_id`, separando receita (`entrada`) de
 * despesa (`saida`) — nunca misturando os dois num único total. Categoria
 * nula (transação ainda não categorizada) ganha a própria linha, com
 * `categoriaId: null`, em vez de ser descartada ou somada em outra.
 *
 * Função pura, sem `supabase` e sem React: a tela (`DrePage`) só desenha o
 * que ela devolve.
 */
export function agregarPorCategoria(itens: Transacao[]): LinhaDre[] {
  const mapa = new Map<string | null, { receita: number; despesa: number }>();
  for (const t of itens) {
    const atual = mapa.get(t.categoria_id) ?? { receita: 0, despesa: 0 };
    if (t.tipo === 'entrada') atual.receita += emCentavos(t.valor);
    else atual.despesa += emCentavos(t.valor);
    mapa.set(t.categoria_id, atual);
  }
  return [...mapa.entries()].map(([categoriaId, v]) => ({
    categoriaId,
    receita: v.receita / 100,
    despesa: v.despesa / 100,
    saldo: (v.receita - v.despesa) / 100,
  }));
}

/**
 * Nome de exibição de uma categoria — `null` vira "Sem categoria". Usada tanto
 * pela DRE quanto pelo comparativo Orçado × Realizado (`OrcadoXRealizado`,
 * Task 9), por isso vive aqui em vez de dentro de uma página só.
 *
 * `categoriasPending` é o `isPending` de uma query SEPARADA (`useCategorias`,
 * não a das transações/orçamentos): sem checá-lo, o `??` do fallback dispara
 * enquanto a lista ainda está em voo e escreve "Categoria removida" sobre uma
 * categoria que existe perfeitamente — só ainda não chegou.
 */
export function nomeDaCategoria(
  categoriaId: string | null,
  categorias: Categoria[] | undefined,
  categoriasPending: boolean,
): string {
  if (categoriaId === null) return 'Sem categoria';
  if (categoriasPending) return 'Carregando…';
  return categorias?.find((c) => c.id === categoriaId)?.nome ?? 'Categoria removida';
}

/**
 * Nome de exibição de um CENTRO DE CUSTO (migration 0037, microprocesso 2.6)
 * — mesmo raciocínio de `nomeDaCategoria`, logo acima: `null` é a escolha
 * DELIBERADA "Sem centro definido", diferente de um setor que sumiu do
 * cadastro ("Centro removido"). Usada pelo comparativo `OrcadoXRealizado` (a
 * lista vem de uma query, com `setoresPending`) e pelo `AddOrcamentoDialog`
 * em edição (a lista já chegou pronta via prop, então `setoresPending` é
 * sempre `false` ali) — fonte única para não divergir a mesma string literal
 * ("Centro removido") em dois arquivos.
 *
 * ⚠️ Dívida 18 / Task 19: o rótulo NÃO é "Empresa inteira" — quem chama esta
 * função (`OrcadoXRealizado`) só soma as transações do MESMO `setor_id`
 * (nulo incluso), nunca o total da empresa. "Empresa inteira" prometia uma
 * cobertura que a soma não entrega; "Sem centro definido" descreve o que a
 * coluna realmente é: nenhum centro foi atribuído a esta linha. Mesmo termo
 * que `AddMetaDialog.tsx` já usava desde a Task 11 — as duas telas falam a
 * mesma língua agora.
 */
export function nomeDoCentro(
  setorId: UUID | null,
  setores: Setor[] | undefined,
  setoresPending: boolean,
): string {
  if (setorId === null) return 'Sem centro definido';
  if (setoresPending) return 'Carregando…';
  return setores?.find((s) => s.id === setorId)?.nome ?? 'Centro removido';
}

/**
 * Uma linha ORÇADO × REALIZADO por CENTRO DE CUSTO, já em CENTAVOS
 * INTEIROS — ver o `⚠️` grande em `OrcadoXRealizado.tsx` (Task 19, dívida
 * 18): soma só as transações do MESMO `setor_id` do orçamento (nulo
 * incluso), nunca o total da empresa.
 */
export interface CentroOrcado {
  setorId: UUID | null;
  /** Teto de gasto: soma dos orçamentos de categorias de DESPESA do centro. */
  orcadoCent: number;
  /** Gasto realizado contra esse teto. */
  realizadoCent: number;
  /**
   * Meta de receita (fase Metas de receita, 02/09, `1.2`): soma dos
   * orçamentos de categorias de RECEITA do centro. Zero quando não há meta.
   */
  metaCent: number;
  /** Receita alcançada contra essa meta. */
  alcancadoCent: number;
}

/**
 * Agrega ORÇAMENTOS (categoria + centro de custo + mês) contra as transações
 * do mesmo período, por CENTRO DE CUSTO — a soma que alimenta os blocos
 * "orçado × realizado" do comparativo (`OrcadoXRealizado`, Task 9/19,
 * decisão do dono: "a soma não pode mudar", não tocar) e o resumo compacto
 * do Painel-hub (`OrcadoCompacto`, Task 5).
 *
 * Função pura extraída de DENTRO de `OrcadoXRealizado` (Task 5, Onda B) —
 * MOVE puro: mesmo cálculo linha a linha (`agregarPorCategoria` filtrado
 * pelo `setor_id` do orçamento, somado em centavos inteiros), só mudou de
 * endereço. O CRUD/mutação (criar orçamento) continua inteiro dentro do
 * componente — esta função não sabe nada sobre diálogos nem `mutate`.
 *
 * Fase Metas de receita (02/09, `1.2`): o terceiro parâmetro, `categorias`,
 * separa cada orçamento pelo TIPO da categoria — despesa vira teto de gasto
 * (`orcadoCent`/`realizadoCent`, a conta de sempre, intocada), receita vira
 * meta (`metaCent`/`alcancadoCent`, lendo o lado de receita da agregação).
 * Sem a lista (chamadores antigos) ou categoria desconhecida (lista ainda
 * em voo), tudo conta como teto de gasto — exatamente como antes.
 */
export function agregarOrcadoPorCentro(
  orcamentos: ReadonlyArray<{ setor_id: UUID | null; categoria_id: string | null; limite: number }>,
  itens: Transacao[],
  categorias?: ReadonlyArray<{ id: string; tipo: 'despesa' | 'receita' }>,
): CentroOrcado[] {
  const tipoPorCategoria = new Map((categorias ?? []).map((c) => [c.id, c.tipo]));
  const mapa = new Map<UUID | null, { orcadoCent: number; realizadoCent: number; metaCent: number; alcancadoCent: number }>();
  for (const orc of orcamentos) {
    // Só as transações do MESMO centro de custo do orçamento — sem isto, o
    // gasto de um setor vazaria para o comparativo de outro.
    const doCentro = itens.filter((t) => t.setor_id === orc.setor_id);
    const agregado = agregarPorCategoria(doCentro).find((l) => l.categoriaId === orc.categoria_id);
    const atual = mapa.get(orc.setor_id) ?? { orcadoCent: 0, realizadoCent: 0, metaCent: 0, alcancadoCent: 0 };
    const ehMeta = orc.categoria_id !== null && tipoPorCategoria.get(orc.categoria_id) === 'receita';
    if (ehMeta) {
      atual.metaCent += emCentavos(orc.limite);
      atual.alcancadoCent += emCentavos(agregado?.receita ?? 0);
    } else {
      atual.orcadoCent += emCentavos(orc.limite);
      atual.realizadoCent += emCentavos(agregado?.despesa ?? 0);
    }
    mapa.set(orc.setor_id, atual);
  }
  return [...mapa.entries()].map(([setorId, v]) => ({ setorId, ...v }));
}

/** Um ponto do fluxo de caixa mensal — a matéria-prima do `RioFluxo` (Task 6). */
export interface PontoMensal {
  /** `YYYY-MM`, chave estável do mês (ordenável como string). */
  mesRef: string;
  /** Rótulo curto pt-BR do mês, ex.: "ago" (sem o ponto do `Intl`). */
  rotulo: string;
  entradas: number;
  saidas: number;
}

/**
 * Agrega transações num a série de `meses` (padrão 6) pontos MENSAIS,
 * terminando em `fim` (inclusive), em ordem cronológica — o "rio" de
 * entradas/saídas do painel da empresa (`RioFluxo`, Task 6).
 *
 * Agrupa por `t.data.slice(0, 7)` (o `YYYY-MM` da data, string só-data em fuso
 * local — nunca `new Date(t.data)`, que "volta" um dia perto da meia-noite).
 * Um mês sem nenhuma transação continua no array, zerado — nunca ausente, pois
 * o gráfico depende de 6 pontos fixos para desenhar a grade. Soma em centavos
 * inteiros, como o resto deste arquivo.
 */
export function serieMensal(
  transacoes: ReadonlyArray<{ data: string; valor: number; tipo: 'entrada' | 'saida' }>,
  fim: { ano: number; mes: number },
  meses = 6,
): PontoMensal[] {
  const chaves: string[] = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(fim.ano, fim.mes - 1 - i, 1);
    chaves.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const mapa = new Map<string, { entradas: number; saidas: number }>();
  for (const chave of chaves) mapa.set(chave, { entradas: 0, saidas: 0 });

  for (const t of transacoes) {
    const atual = mapa.get(t.data.slice(0, 7));
    if (!atual) continue; // fora da janela dos `meses` -- ignorada, não é erro
    if (t.tipo === 'entrada') atual.entradas += emCentavos(t.valor);
    else atual.saidas += emCentavos(t.valor);
  }

  return chaves.map((chave) => {
    const v = mapa.get(chave) as { entradas: number; saidas: number };
    const [ano, mes] = chave.split('-').map(Number) as [number, number];
    const rotulo = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
      .format(new Date(ano, mes - 1, 1))
      .replace('.', '');
    return { mesRef: chave, rotulo, entradas: v.entradas / 100, saidas: v.saidas / 100 };
  });
}

/**
 * Uma linha de GASTO POR SETOR — o balde `null` é "Sem setor", nunca
 * descartado (mesma disciplina de `agregarPorCategoria`/`agregarOrcadoPorCentro`
 * com categoria/centro nulos).
 */
/**
 * A serie que o rio DESENHA: os pontos reais, mais o 7o ponto PROJETADO quando
 * ha projecao. Pura de proposito -- e o unico lugar onde os dois estados do rio
 * se decidem, e por isso ele e afirmavel sem browser.
 *
 * `projecao` nula (ou serie vazia) devolve o MESMO array que entrou, sem copia:
 * e o que garante que o SVG de quem nao tem `ver_contas` seja identico ao de
 * antes desta fase.
 *
 * O ponto projetado herda `rotulo` do ultimo ponto real e leva o sufixo
 * `-projecao` no `mesRef` -- e por ele que `RioFluxo` sabe qual tracejar.
 */
export function montarSerieDoRio(
  pontos: PontoMensal[],
  projecao: { entradas: number; saidas: number } | null,
): PontoMensal[] {
  const ultimoReal = pontos.at(-1);
  if (projecao === null || ultimoReal === undefined) return pontos;
  return [
    ...pontos,
    {
      mesRef: `${ultimoReal.mesRef}-projecao`,
      rotulo: ultimoReal.rotulo,
      entradas: projecao.entradas,
      saidas: projecao.saidas,
    },
  ];
}

export interface GastoSetor {
  setorId: UUID | null;
  /** Em reais — soma feita em centavos por dentro, dividida só na saída. */
  total: number;
}

/**
 * Gasto (só SAÍDAS — receita não entra nesta visão) por setor, ordenado do
 * maior para o menor — a matéria-prima do bloco "por setor" do Painel-hub
 * (`GastoPorSetor`, microprocesso `1.2`, Onda B Task 6). Função pura, sem
 * `supabase` e sem React: o RLS já recorta QUAIS transações chegam aqui (o
 * usuário só vê as do próprio setor, se o cargo dele tiver esse escopo) —
 * esta função só soma o que recebeu, nunca decide visibilidade.
 */
export function gastoPorSetor(
  itens: ReadonlyArray<Pick<Transacao, 'valor' | 'tipo' | 'setor_id'>>,
): GastoSetor[] {
  const mapa = new Map<UUID | null, number>();
  for (const t of itens) {
    if (t.tipo !== 'saida') continue;
    mapa.set(t.setor_id, (mapa.get(t.setor_id) ?? 0) + emCentavos(t.valor));
  }
  return [...mapa.entries()]
    .map(([setorId, totalCent]) => ({ setorId, total: totalCent / 100 }))
    .sort((a, b) => b.total - a.total);
}

/** Fim do mês, saldo projetado a partir dos títulos ainda pendentes (Task 7). */
export interface ProjecaoMes {
  /** Em reais: `saldoAtual + aReceber − aPagar`, com os dois últimos em SALDO, não em face. */
  saldoProjetado: number;
  /** Em reais: soma do SALDO dos pendentes `entrada` que contam nesta projeção -- nunca o valor de face (0067). */
  aReceber: number;
  /** Em reais: soma do SALDO dos pendentes `saida` que contam nesta projeção -- nunca o valor de face (0067). */
  aPagar: number;
}

/**
 * Projeta o saldo até `fimDoMes` somando ao `saldoAtual` (o número do hero de
 * hoje) os títulos ainda pendentes de meses ANTERIORES ao ativo — Painel-hub,
 * Task 7, decisão do spec §11.4.
 *
 * Regras: ignora `efetivada: true` (já está dentro do `saldoAtual`, contar de
 * novo duplicaria); ignora pendente com `data > fimDoMes` (fora do mês, não é
 * caixa deste período); ignora pendente com `data >= dataInicio` (dentro do
 * mês ativo) — **fix desta rodada**: `saldoAtual` já vem de
 * `transacoesDoMes`, que busca por `dataInicio..dataFim` SEM filtrar
 * `efetivada`, então qualquer pendência datada dentro do mês ativo já está
 * somada no `saldoAtual`; somá-la de novo aqui duplicaria. Só entra pendente
 * com `data < dataInicio` — dívida/crédito carregado de meses anteriores,
 * ainda não refletido em `saldoAtual` (mesma noção de "venceu há Xd" que
 * `AgendaVencimentos` já usa). Soma em centavos inteiros, como o resto deste
 * arquivo.
 */
export function projecaoFimDoMes(
  //  🔴 `saldo`, NUNCA `valor` (0067). `valor` é o valor de FACE e não carrega
  // a baixa: um título de R$ 1.000 com R$ 300 já recebidos aparecia como
  // R$ 1.000 a receber, e nenhum dos quatro campos de antes sabia disso. Quem
  // resolve o saldo é `services/titulos.listarTitulosEmAberto`.
  pendentes: ReadonlyArray<Pick<Transacao, 'tipo' | 'data' | 'efetivada'> & { saldo: number }>,
  saldoAtual: number,
  dataInicio: string,
  fimDoMes: string,
): ProjecaoMes {
  let aReceberCent = 0;
  let aPagarCent = 0;
  for (const p of pendentes) {
    if (p.efetivada) continue;
    if (p.data > fimDoMes) continue;
    if (p.data >= dataInicio) continue;
    if (p.tipo === 'entrada') aReceberCent += emCentavos(p.saldo);
    else aPagarCent += emCentavos(p.saldo);
  }
  const saldoProjetadoCent = emCentavos(saldoAtual) + aReceberCent - aPagarCent;
  return {
    saldoProjetado: saldoProjetadoCent / 100,
    aReceber: aReceberCent / 100,
    aPagar: aPagarCent / 100,
  };
}

/** Uma coluna da Matriz por setor — o balde `null` é "Sem setor". */
export interface ResultadoDeSetor {
  setorId: UUID | null;
  receita: number;
  despesa: number;
  saldo: number;
}

/**
 * Receita, despesa e saldo de CADA setor — a matéria-prima da Matriz por setor
 * e do anel de receita da DRE (Fase B, microprocesso `2.3`).
 *
 * Irmã de {@link gastoPorSetor}, que soma só saídas: esta guarda receita e
 * despesa separadas, porque a Matriz mostra as três linhas. O balde `null` é
 * "Sem setor" — uma escolha real do usuário, nunca descartada.
 *
 * Função pura: o RLS já recortou quais transações chegaram aqui.
 */
export function resultadoPorSetor(itens: ReadonlyArray<Pick<Transacao, 'valor' | 'tipo' | 'setor_id'>>): ResultadoDeSetor[] {
  const mapa = new Map<UUID | null, { receita: number; despesa: number }>();
  for (const t of itens) {
    const atual = mapa.get(t.setor_id) ?? { receita: 0, despesa: 0 };
    if (t.tipo === 'entrada') atual.receita += emCentavos(t.valor);
    else atual.despesa += emCentavos(t.valor);
    mapa.set(t.setor_id, atual);
  }
  return [...mapa.entries()].map(([setorId, v]) => ({
    setorId,
    receita: v.receita / 100,
    despesa: v.despesa / 100,
    saldo: (v.receita - v.despesa) / 100,
  }));
}

/**
 * Variação de `atual` contra `anterior`, como fração (0,184 = +18,4%).
 *
 * Duas decisões que a tela depende:
 * 1. **Anterior zero devolve `null`**, não `Infinity` — não existe "cresceu
 *    infinito por cento"; a UI pinta "—".
 * 2. **Divide pelo MÓDULO do anterior.** Sem isso, um prejuízo que piora de
 *    −2.252 para −3.340 apareceria como +48,3% (melhora), porque dois
 *    negativos se cancelam. Com o módulo, dá −48,3%: piorou.
 */
export function variacao(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return (emCentavos(atual) - emCentavos(anterior)) / Math.abs(emCentavos(anterior));
}

/**
 * A comparação do RESULTADO entre dois períodos, para o selo (ajustes
 * pós-teste, 02/09). `variacao()` continua servindo receita/despesa/csv/matriz
 * — esta só existe porque o resultado é a única linha que troca de sinal, e
 * "+28.195%" (prejuízo de -1.150 → lucro de 324.202, caso real da base) não
 * é uma informação, é um susto. Terceira via do `/conselho` de 02/09: "—" já
 * significa "anterior era zero" E "consulta falhou" na mesma tela — não
 * empilhar um terceiro sentido; inversão vira TEXTO ("saiu/entrou no
 * vermelho"), que é o que o dono quer saber. Limiares (10×, ±100%) ficaram
 * de fora: zero ocorrências reais.
 *
 * Zero não tem sinal: `0 → 500` e `500 → 0` NÃO são inversão (o primeiro é
 * `sem-base`, o segundo é -100%).
 */
export type Comparacao =
  | { tipo: 'sem-base' }
  | { tipo: 'inversao'; de: number; para: number }
  | { tipo: 'percentual'; fracao: number };

export function compararPeriodos(atual: number, anterior: number): Comparacao {
  const fracao = variacao(atual, anterior);
  if (fracao === null) return { tipo: 'sem-base' };
  const inverteu = (anterior < 0 && atual > 0) || (anterior > 0 && atual < 0);
  if (inverteu) return { tipo: 'inversao', de: anterior, para: atual };
  return { tipo: 'percentual', fracao };
}

/** Receita, despesa e saldo totais do conjunto de transações — o cabeçalho da DRE. */
export function resultado(itens: Transacao[]): { receita: number; despesa: number; saldo: number } {
  let receita = 0;
  let despesa = 0;
  for (const t of itens) {
    if (t.tipo === 'entrada') receita += emCentavos(t.valor);
    else despesa += emCentavos(t.valor);
  }
  return { receita: receita / 100, despesa: despesa / 100, saldo: (receita - despesa) / 100 };
}
