/**
 * Orçamento e medição de contexto do Consultor IA.
 *
 * O banco guarda a conversa inteira, mas só uma JANELA recente é enviada ao
 * modelo a cada requisição — o tier grátis do GitHub Models tem teto de
 * contexto/saída, e conversa longa sem corte passaria a falhar. Cortamos por
 * um orçamento de TOKENS estimados (não por contagem fixa de mensagens): assim
 * uma mensagem longa "pesa" mais que uma curta, e o mesmo cálculo alimenta o
 * indicador visual de uso de contexto na tela.
 */

/** Orçamento de contexto (tokens estimados) enviado ao modelo por requisição. */
export const ORCAMENTO_CONTEXTO_TOKENS = 3000;

/** Overhead fixo por mensagem (papel/formatação) somado à estimativa do texto. */
const OVERHEAD_POR_MENSAGEM = 4;

/** Estimativa grosseira de tokens (~4 caracteres por token). Suficiente pra orçar. */
export function estimarTokens(texto: string): number {
  return Math.ceil(texto.length / 4);
}

function custoMensagem(conteudo: string): number {
  return estimarTokens(conteudo) + OVERHEAD_POR_MENSAGEM;
}

/**
 * Seleciona, do fim para o começo, as mensagens que cabem no orçamento — e
 * devolve a fatia FINAL do array (ordem cronológica preservada). A última
 * mensagem sempre entra, mesmo que sozinha estoure o orçamento.
 */
export function cortarPorOrcamento<T extends { content: string }>(
  mensagens: T[],
  orcamento = ORCAMENTO_CONTEXTO_TOKENS,
): T[] {
  let total = 0;
  let inicio = mensagens.length;
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const custo = custoMensagem(mensagens[i].content);
    if (total + custo > orcamento && inicio < mensagens.length) break;
    total += custo;
    inicio = i;
  }
  return mensagens.slice(inicio);
}

/**
 * Uso do contexto (0..1) do histórico dado, para o indicador visual. Chega a 1
 * quando a conversa passou do orçamento — sinal de que mensagens antigas já não
 * vão ao modelo (mas continuam salvas e consultáveis pela tool de histórico).
 */
export function usoContexto(
  mensagens: { content: string }[],
  orcamento = ORCAMENTO_CONTEXTO_TOKENS,
): number {
  const total = mensagens.reduce((s, m) => s + custoMensagem(m.content), 0);
  return Math.min(total / orcamento, 1);
}
