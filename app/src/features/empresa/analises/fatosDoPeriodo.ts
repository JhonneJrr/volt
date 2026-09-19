import { agruparPorFaixa } from '../../../lib/aging';
import {
  agregarOrcadoPorCentro,
  projecaoFimDoMes,
  resultado,
  resultadoPorSetor,
  variacao,
  type PontoMensal,
} from '../../../lib/agregacao';
import { formatBRL, formatPercent } from '../../../lib/format';
import type { TituloEmAberto, Transacao, UUID } from '../../../types';

/**
 * O RETRATO DO PERÍODO — a única fonte de número da aba Análises
 * (microprocesso `1.5`, análise de resultado mensal).
 *
 * ── Por que este objeto existe ────────────────────────────────────────────
 * A regra dura do spec (D2/D5): **o app calcula, a IA narra**. Ela nunca soma
 * nada. Para isso valer de verdade, o painel de fatos e o prompt precisam ler
 * a MESMA estrutura — se fossem dois caminhos, um dia divergiriam e a IA
 * citaria um número que ninguém vê na tela. `montarFatosDoPeriodo` é esse
 * caminho único; `numerosVisiveis` é a lista do que a tela pinta, e o teste de
 * `promptDaLeitura` prova que o prompt não carrega nada fora dela.
 *
 * Função pura: sem React, sem `supabase`, sem relógio próprio (o `hojeISO`
 * chega por parâmetro). O RLS já recortou quais transações chegaram aqui.
 *
 * ⚠️ NÃO É a antiga `lib/analisesEmpresa.ts`. Aquele módulo tinha a SEGUNDA
 * `serieMensal` do produto, ancorada em `hoje` em vez do mês ativo, e uma
 * conta de orçado × realizado que divergia da aba Orçamento. Os dois defeitos
 * (spec D1.1, D1.2 e D1.3) morrem aqui: o mês vem do chamador, a série vem de
 * `lib/agregacao.serieMensal` e o orçado vem de `agregarOrcadoPorCentro`.
 */

/** Tudo que `montarFatosDoPeriodo` precisa para montar o retrato — nenhuma busca própria. */
export interface EntradaDosFatos {
  /** Ex.: "Agosto de 2026" — o mês ativo, já formatado por quem chama. */
  rotuloPeriodo: string;
  /** Ex.: "julho" — o mês anterior, para a frase de variação. */
  rotuloAnterior: string;
  /** Transações do mês ativo. */
  itens: Transacao[];
  /** Transações do mês anterior, para a variação do saldo. */
  itensAnteriores: Transacao[];
  /** Títulos ainda pendentes, para aging e projeção de fim de mês.
   *  🔴 `TituloEmAberto`, não `Transacao` (T16, 0067): o aging e a projeção
   *  somam o SALDO (o que ainda se deve), nunca o valor de face. */
  pendentes: TituloEmAberto[];
  orcamentos: ReadonlyArray<{ setor_id: UUID | null; categoria_id: string | null; limite: number }>;
  /** Série mensal já pronta (`lib/agregacao.serieMensal`) — este módulo não recalcula. */
  serie: PontoMensal[];
  /** Nome de exibição de um setor — `null` vira "Sem setor" no chamador. */
  nomeDoSetor: (setorId: UUID | null) => string;
  /** `YYYY-MM-DD` do primeiro dia do mês ativo. */
  dataInicio: string;
  /** `YYYY-MM-DD` do último dia do mês ativo. */
  dataFim: string;
  /** `YYYY-MM-DD` de hoje — chega por parâmetro, este módulo não tem relógio próprio. */
  hojeISO: string;
}

/** Uma linha "por setor" do retrato — nome já resolvido, nunca UUID cru. */
export interface SetorDoRetrato {
  setorId: UUID | null;
  nome: string;
  receita: number;
  despesa: number;
  saldo: number;
}

/** Uma linha "orçado × realizado por centro" do retrato — em REAIS, não centavos. */
export interface CentroDoRetrato {
  setorId: UUID | null;
  nome: string;
  orcado: number;
  realizado: number;
  /** `null` quando não há orçado (divisão por zero não existe aqui). */
  pctUsado: number | null;
}

/** Uma faixa de aging reduzida ao que o retrato precisa — sem a lista de itens. */
export interface FaixaDoRetrato {
  rotulo: string;
  total: number;
  quantidade: number;
}

/** Um ponto de memória (histórico curto) — resultado mensal, sem entradas/saídas separadas. */
export interface PontoDeMemoria {
  rotulo: string;
  resultado: number;
}

/** O retrato do período — única fonte de número do painel de fatos e do prompt. */
export interface FatosDoPeriodo {
  rotuloPeriodo: string;
  rotuloAnterior: string;
  receita: number;
  despesa: number;
  saldo: number;
  /** `null` quando a receita é zero — nunca `Infinity` nem `NaN`. */
  margem: number | null;
  /** `null` quando o saldo anterior é zero — ver `lib/agregacao.variacao`. */
  variacaoDoSaldo: number | null;
  /** Por setor, ordenado por saldo ASCENDENTE — o que mais pesa primeiro. */
  porSetor: SetorDoRetrato[];
  porCentro: CentroDoRetrato[];
  faixas: FaixaDoRetrato[];
  saldoProjetado: number;
  aReceber: number;
  aPagar: number;
  memoria: PontoDeMemoria[];
}

/**
 * Monta o retrato do período a partir dos dados já buscados — nenhuma busca
 * própria, nenhum relógio próprio. Único caminho de número da aba Análises.
 */
export function montarFatosDoPeriodo(e: EntradaDosFatos): FatosDoPeriodo {
  const atual = resultado(e.itens);
  const anterior = resultado(e.itensAnteriores);
  const margem = atual.receita > 0 ? atual.saldo / atual.receita : null;
  const variacaoDoSaldo = variacao(atual.saldo, anterior.saldo);

  const porSetor = resultadoPorSetor(e.itens)
    .map((s) => ({ setorId: s.setorId, nome: e.nomeDoSetor(s.setorId), receita: s.receita, despesa: s.despesa, saldo: s.saldo }))
    .sort((a, b) => a.saldo - b.saldo);

  const porCentro = agregarOrcadoPorCentro(e.orcamentos, e.itens).map((c) => {
    const orcado = c.orcadoCent / 100;
    const realizado = c.realizadoCent / 100;
    return {
      setorId: c.setorId,
      nome: e.nomeDoSetor(c.setorId),
      orcado,
      realizado,
      pctUsado: c.orcadoCent > 0 ? c.realizadoCent / c.orcadoCent : null,
    };
  });

  //  SALDO, não face (T16): um título de R$ 1.000 com R$ 300 já recebidos
  // entra na faixa por R$ 700.
  const faixas = agruparPorFaixa(e.pendentes, e.hojeISO, (t) => t.saldo).map((f) => ({
    rotulo: f.rotulo,
    total: f.total,
    quantidade: f.itens.length,
  }));

  const projecao = projecaoFimDoMes(e.pendentes, atual.saldo, e.dataInicio, e.dataFim);

  const memoria = e.serie.map((p) => ({ rotulo: p.rotulo, resultado: p.entradas - p.saidas }));

  return {
    rotuloPeriodo: e.rotuloPeriodo,
    rotuloAnterior: e.rotuloAnterior,
    receita: atual.receita,
    despesa: atual.despesa,
    saldo: atual.saldo,
    margem,
    variacaoDoSaldo,
    porSetor,
    porCentro,
    faixas,
    saldoProjetado: projecao.saldoProjetado,
    aReceber: projecao.aReceber,
    aPagar: projecao.aPagar,
    memoria,
  };
}

/**
 * Toda string de número que o painel de fatos PINTA — a lista contra a qual o
 * prompt é conferido. Se um número entra no prompt e não está aqui, a regra
 * dura do spec D5 foi violada e o teste de `promptDaLeitura` fica vermelho.
 */
export function numerosVisiveis(f: FatosDoPeriodo): string[] {
  const saida = [
    formatBRL(f.receita), formatBRL(f.despesa), formatBRL(f.saldo),
    formatBRL(f.aReceber), formatBRL(f.aPagar), formatBRL(f.saldoProjetado),
  ];
  if (f.margem !== null) saida.push(formatPercent(f.margem));
  if (f.variacaoDoSaldo !== null) saida.push(formatPercent(f.variacaoDoSaldo));
  for (const s of f.porSetor) saida.push(formatBRL(s.receita), formatBRL(s.despesa), formatBRL(s.saldo));
  for (const c of f.porCentro) {
    saida.push(formatBRL(c.orcado), formatBRL(c.realizado));
    if (c.pctUsado !== null) saida.push(formatPercent(c.pctUsado));
  }
  for (const x of f.faixas) saida.push(formatBRL(x.total), String(x.quantidade));
  for (const m of f.memoria) saida.push(formatBRL(m.resultado));
  return saida;
}

/**
 * Assinatura do retrato — muda se, e só se, algum NÚMERO mudou.
 *
 * É o que faz a leitura virar "desatualizada" quando entram lançamentos novos
 * (spec D3), sem relógio e sem contar linhas: se nenhum número mudou, a
 * leitura continua verdadeira e seria desperdício pedir para gastar de novo.
 *
 * `JSON.stringify` de objeto de forma FIXA é determinístico (a ordem de
 * chaves é a de inserção, e `montarFatosDoPeriodo` sempre insere na mesma
 * ordem) — por isso serve de assinatura sem precisar de hash.
 */
export function assinaturaDosFatos(f: FatosDoPeriodo): string {
  return JSON.stringify([
    f.receita, f.despesa, f.saldo, f.margem, f.variacaoDoSaldo,
    f.porSetor, f.porCentro, f.aReceber, f.aPagar, f.saldoProjetado,
    f.faixas.map((x) => [x.rotulo, x.total, x.quantidade]),
    f.memoria,
  ]);
}
