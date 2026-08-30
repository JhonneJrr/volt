import { variacao } from '../../../lib/agregacao';
import type { LinhaDoDemonstrativo } from './Demonstrativo';

/**
 * A parte PURA da exportação CSV do Demonstrativo (microprocesso `2.3`, Fase
 * B Task 7) — texto, sem `Blob`/`URL`/DOM, então testável em `unit` (Node,
 * sem navegador). A parte suja (o download de verdade) fica em
 * `ControlesDaDre.tsx`, que reaproveita `baixarArquivo` de
 * `features/consultor/exportar.ts` — o MESMO helper genérico que já baixa o
 * Markdown da conversa do Consultor, só com outro `tipo` MIME.
 *
 * Regras do formato, todas por causa do Excel pt-BR (não é capricho):
 * - `;` como separador — é o que o Excel pt-BR espera; `,` colidiria com o
 *   decimal.
 * - decimal com VÍRGULA, sem separador de milhar — `178020,00`, nunca
 *   `178.020,00` (o ponto de milhar quebraria a leitura numérica da célula).
 * - BOM (`﻿`) no primeiro byte — sem ele o Excel abre em Latin-1 por
 *   padrão e "Alimentação" vira lixo, mesma família de armadilha da migration
 *   0018 (ver `CLAUDE.md`), só do lado do CONSUMIDOR do arquivo, não de quem
 *   grava.
 * - todo campo de TEXTO entre aspas, com aspas internas duplicadas
 *   (`"Vendas ""diretas"""`) — sem isso uma categoria com aspas no nome
 *   quebraria a contagem de colunas da linha inteira.
 */

const SEPARADOR = ';';

/** Sem ele o Excel abre com os acentos trocados — ver o docblock acima. */
const BOM = '﻿';

function campoTexto(valor: string): string {
  return `"${valor.replace(/"/g, '""')}"`;
}

/** Decimal com vírgula, sem separador de milhar — a célula do Excel pt-BR
 * espera exatamente isso para reconhecer o valor como número. */
function campoNumero(valor: number): string {
  return valor.toFixed(2).replace('.', ',');
}

/** `null` (sem receita no recorte, `variacao()` com anterior zero) vira
 * célula vazia — nunca "0,00", que afirmaria um percentual que não existe. */
function campoPercentual(fracao: number | null): string {
  return fracao === null ? '' : campoNumero(fracao * 100);
}

function linhaCsv(campos: string[]): string {
  return campos.join(SEPARADOR);
}

const CABECALHO = ['Linha', 'Valor (R$)', '% da receita', `Período anterior (R$)`, 'Variação (%)'];

function linhaDoDemonstrativo(item: {
  rotulo: string;
  valor: number;
  pctReceita: number | null;
  valorAnterior: number;
}): string {
  return linhaCsv([
    campoTexto(item.rotulo),
    campoNumero(item.valor),
    campoPercentual(item.pctReceita),
    campoNumero(item.valorAnterior),
    campoPercentual(variacao(item.valor, item.valorAnterior)),
  ]);
}

/**
 * O Demonstrativo inteiro (linhas contábeis + categorias filhas, recuadas em
 * duas colunas para diferenciar o degrau) em texto CSV — "o que está na
 * tela", já que `linhas` chega recortada pelo setor/período ativos de quem
 * chama (`DrePage`), exatamente como o Demonstrativo renderizado.
 */
export function csvDoDemonstrativo(linhas: LinhaDoDemonstrativo[], rotuloPeriodo: string): string {
  const corpo: string[] = [`Demonstrativo — ${rotuloPeriodo}`, linhaCsv(CABECALHO)];

  for (const linha of linhas) {
    corpo.push(linhaDoDemonstrativo(linha));
    for (const filho of linha.filhos) {
      corpo.push(
        linhaDoDemonstrativo({
          rotulo: `  ${filho.rotulo}`,
          valor: filho.valor,
          pctReceita: filho.pctReceita,
          valorAnterior: filho.valorAnterior,
        }),
      );
    }
  }

  return BOM + corpo.join('\n');
}
