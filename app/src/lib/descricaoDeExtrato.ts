/**
 * NORMALIZAÇÃO DE DESCRIÇÃO COMPARTILHADA (`12.4`, ruling 2 da Task 19) — a
 * IDENTIDADE SINTÉTICA do CSV (`lib/extratoCsv.ts`, T18) e o DESEMPATE da
 * conciliação (`lib/conciliar.ts`, T19, regra 3b) usam a MESMA normalização
 * de texto: NFD, minúsculas, colapso de qualquer sequência de caracteres que
 * não seja letra/dígito num único espaço.
 *
 * Extraída da função `normalizar` que antes vivia PRIVADA em
 * `extratoCsv.ts` (usada ali para casar cabeçalho E para montar a fatia de
 * descrição da identidade `csv:...`) — duas cópias divergiriam no dia em que
 * alguém ajustasse uma (acento novo, pontuação nova) sem lembrar da outra, e
 * o desempate da conciliação pararia de bater com a identidade do CSV sem
 * nenhum teste avisar. Esta função é o ÚNICO lugar que decide o que "a mesma
 * descrição, escrita diferente" quer dizer neste projeto.
 *
 * 🔴 Só NORMALIZA para COMPARAÇÃO — nunca decide sozinha se duas linhas são
 * "a mesma coisa": quem usa o resultado (`normalizarParaIdentidade` em
 * `extratoCsv.ts`, que ainda faz o colapso em HÍFEN e o corte de tamanho por
 * cima disto; ou o desempate 3b de `conciliar.ts`, que só faz `.includes`)
 * é quem dá o significado.
 */
export function normalizarDescricao(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
