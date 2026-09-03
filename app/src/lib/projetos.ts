import type { DataISO } from '../types';

/**
 * A conta da ficha de projeto (fase 1 de Projetos, 03/09/2026 -- microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato e o que
 * permite a linha VIVA do dialogo recalcular a cada tecla sem custo nenhum.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19`. Float diverge do
 * `numeric` exato do Postgres com dado comum (0.1 + 0.2).
 */

export type ResultadoDoProjeto = {
  investidoCent: number;
  previstoCent: number;
  /** previstoCent - investidoCent. */
  saldoCent: number;
  /**
   * saldoCent / previstoCent. `null` -- NUNCA 0 -- quando nao ha receita
   * prevista: margem zero e margem indefinida sao fatos diferentes, e escrever
   * "0%" seria afirmar algo falso. A UI escreve "--" nesse caso.
   */
  margem: number | null;
};

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

function montar(investidoCent: number, previstoCent: number): ResultadoDoProjeto {
  const saldoCent = previstoCent - investidoCent;
  return {
    investidoCent,
    previstoCent,
    saldoCent,
    margem: previstoCent === 0 ? null : saldoCent / previstoCent,
  };
}

/** A ficha de UM projeto: os dois numeros digitados viram saldo previsto e margem. */
export function resultadoDoProjeto(valorInvestido: number, receitaPrevista: number): ResultadoDoProjeto {
  return montar(cent(valorInvestido), cent(receitaPrevista));
}

/**
 * A carteira inteira. SOMA antes de dividir -- a margem da carteira e o saldo
 * total sobre o previsto total, nao a media das margens (que daria peso igual a
 * um projeto de R$ 100 e a um de R$ 100.000).
 */
export function resultadoDaCarteira(
  projetos: { valor_investido: number; receita_prevista: number }[],
): ResultadoDoProjeto {
  let investidoCent = 0;
  let previstoCent = 0;
  for (const p of projetos) {
    investidoCent += cent(p.valor_investido);
    previstoCent += cent(p.receita_prevista);
  }
  return montar(investidoCent, previstoCent);
}

/**
 * "Encerrado" e DERIVADO, nao armazenado (decisao da spec): nao existe
 * coluna de status em `projetos`, entao nada pode divergir do dado. Compare em
 * `YYYY-MM-DD` -- as duas datas ja estao nesse formato e a ordem lexicografica
 * coincide com a cronologica. Quem chama passa `hojeBrasilISO()`.
 */
export function projetoEncerrado(dataFim: DataISO | null, hojeISO: string): boolean {
  return dataFim !== null && dataFim <= hojeISO;
}

/**
 * O erro e "a tabela `projetos` ainda nao existe neste banco"?
 *
 * Enquanto a 0051 nao for aplicada em producao, o PostgREST responde `PGRST205`
 * ("Could not find the table ... in the schema cache") -- a mesma familia que
 * mordeu o `setor_id` antes da 0037. Isso NAO e a mesma coisa que "a rede
 * caiu", e o painel diz frases diferentes para os dois casos: uma manda falar
 * com quem cuida do sistema, a outra manda tentar de novo. Confundir os dois
 * seria mandar o dono esperar por algo que nunca vai chegar sozinho.
 *
 * `42P01` entra porque e o codigo do Postgres cru (o que o PGlite devolve e o
 * que uma RPC propagaria); `PGRST204` e o irmao de COLUNA ausente, que apareceria
 * se a 0051 fosse aplicada pela metade.
 */
export function ehTabelaAusente(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) return false;
  const codigo = (erro as { code?: unknown }).code;
  return codigo === 'PGRST205' || codigo === 'PGRST204' || codigo === '42P01';
}
