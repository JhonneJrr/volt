import { formatBRL, formatPercent } from '../../../lib/format';
import type { FatosDoPeriodo } from './fatosDoPeriodo';

/**
 * A mensagem única enviada à Edge Function `consultor-ia` — Fase C, Task 2.
 *
 * **Uma chamada, uma resposta.** Sem tool, sem laço agêntico, sem
 * `conversa_id`: a leitura não é conversa, é um parecer sobre um retrato
 * fechado. O contrato de resposta é o mesmo `{reply, acoes?, erro?}` que o
 * chat já usa; `acoes` é IGNORADO aqui (a Análises não aplica proposta).
 *
 * ⚠️ **Todo número desta string sai de `FatosDoPeriodo` já formatado.** É o
 * que faz a regra dura do spec D5 ser verificável: `prompt-da-leitura.spec.ts`
 * extrai os tokens de dinheiro/porcentagem do texto e exige que cada um
 * esteja em `numerosVisiveis(fatos)` — ou seja, visível na tela ao lado. Se
 * você acrescentar um número aqui, ele precisa estar no painel primeiro.
 *
 * ⚠️ **Blocos vazios não entram.** Um cabeçalho seguido de nada convida o
 * modelo a preencher — e preencher é exatamente o que ele não pode fazer.
 */
export function mensagemDaLeitura(f: FatosDoPeriodo): string {
  const linhas: string[] = [];
  linhas.push(
    `Você é o controller desta empresa. Interprete o fechamento de ${f.rotuloPeriodo} para o dono.`,
    '',
    'REGRAS:',
    '- Não calcule, não some, não estime e não invente número nenhum. Todos os números já vêm apurados abaixo.',
    '- Use somente os números desta mensagem, escritos exatamente como estão.',
    '- Escreva em português do Brasil, em no máximo 6 frases curtas, sem tabela e sem markdown.',
    '- Diga o que aconteceu, por que importa e o que observar no mês que vem.',
    '',
    `RESULTADO DE ${f.rotuloPeriodo.toUpperCase()}`,
    `- Receita: ${formatBRL(f.receita)}`,
    `- Despesa: ${formatBRL(f.despesa)}`,
    `- Resultado: ${formatBRL(f.saldo)}`,
  );
  if (f.margem !== null) linhas.push(`- Margem: ${formatPercent(f.margem)}`);
  if (f.variacaoDoSaldo !== null) {
    linhas.push(`- Variação do resultado contra ${f.rotuloAnterior}: ${formatPercent(f.variacaoDoSaldo)}`);
  }

  if (f.porSetor.length) {
    linhas.push('', 'POR SETOR');
    for (const s of f.porSetor) {
      linhas.push(`- ${s.nome}: receita ${formatBRL(s.receita)}, despesa ${formatBRL(s.despesa)}, resultado ${formatBRL(s.saldo)}`);
    }
  }

  if (f.porCentro.length) {
    linhas.push('', 'ORÇADO × REALIZADO');
    for (const c of f.porCentro) {
      const pct = c.pctUsado !== null ? ` (${formatPercent(c.pctUsado)} usado)` : '';
      linhas.push(`- ${c.nome}: orçado ${formatBRL(c.orcado)}, realizado ${formatBRL(c.realizado)}${pct}`);
    }
  }

  linhas.push(
    '',
    'SINAIS DE CAIXA',
    `- A receber: ${formatBRL(f.aReceber)}`,
    `- A pagar: ${formatBRL(f.aPagar)}`,
    `- Saldo projetado até o fim do mês: ${formatBRL(f.saldoProjetado)}`,
  );

  if (f.faixas.length) {
    linhas.push('', 'PENDÊNCIAS POR FAIXA DE VENCIMENTO');
    for (const x of f.faixas) {
      linhas.push(`- ${x.rotulo}: ${formatBRL(x.total)} (${x.quantidade} título${x.quantidade === 1 ? '' : 's'})`);
    }
  }

  if (f.memoria.length) {
    linhas.push('', 'MEMÓRIA (resultado dos últimos meses)');
    for (const m of f.memoria) {
      linhas.push(`- ${m.rotulo}: ${formatBRL(m.resultado)}`);
    }
  }

  return linhas.join('\n');
}
