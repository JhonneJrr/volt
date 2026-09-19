import { normalizarDescricao } from './descricaoDeExtrato';
import type { LinhaDeExtrato } from './ofx';
import type { TituloEmAberto } from '../types/titulo';

/**
 * CONCILIAÇÃO (`12.4`) — casa linhas de extrato com títulos em aberto e
 * devolve **sugestões**. **Função pura.**
 *
 * 🔴 **Importar não dá baixa** (spec §7): esta função sugere, e quem registra é
 * `services/titulos.baixarTitulo` (T15), com `origem` e `fitid`.
 *
 * ── A REGRA, escrita para não admitir duas leituras ────────────────────────
 * **Candidato** = as três condições, todas obrigatórias:
 *   1. **sinal**: `valor > 0` só casa com `tipo === 'entrada'`; `valor < 0` só
 *      com `'saida'`; valor zero não casa com nada;
 *   2. **valor EXATO em centavos inteiros** — 🔴 **sem tolerância**. Pagamento
 *      parcial não é casado automaticamente: quem decide quanto foi pago é a
 *      pessoa, no diálogo de baixa. Casar "quase igual" seria baixa errada
 *      com cara de acerto (SONDA (a), revertida — ver relatório da T19);
 *   3. **janela**: `|dias(linha.data − titulo.data)| <= 30`, contando dias
 *      inteiros de CALENDÁRIO, com a data do título sendo o VENCIMENTO.
 *
 * **Confiança:**
 *   - `'exata'` — existe candidato com distância `<= 3` dias **e** só UM
 *     candidato empatado nessa menor distância;
 *   - `'provavel'` — há candidato, mas ou a menor distância é `> 3` dias, ou
 *     há empate nela (dois títulos plausíveis: a pessoa decide);
 *   - `'nenhuma'` — nenhum candidato. `transacaoId` é `null`.
 *
 * **Desempate** (regra 3), nesta ordem, até sobrar um: (a) menor distância em
 * dias; (b) a descrição normalizada do TÍTULO contida na descrição
 * normalizada da LINHA (booleano, não pontuação de similaridade); (c) o
 * menor `id` em ordem lexicográfica. 🔴 **Descrição NÃO é critério de
 * casamento, só de desempate** (SONDA (b), revertida — ver relatório): texto
 * de banco não tem relação estável com a descrição do título, e casar por
 * semelhança de texto produziria sugestão irreproduzível — o mesmo arquivo
 * daria pares diferentes conforme a redação.
 *
 * **Um título é sugerido no máximo uma vez** (regra 4, SONDA (c) revertida —
 * ver relatório): as linhas são processadas na ordem `(data, fitid)` —
 * ordenação PRÓPRIA da função, para que a saída não dependa da ordem em que
 * o arquivo chegou —, e o título escolhido sai do bolo assim que casa.
 *
 * 🔴 **A escolha é gulosa, PELO DESIGN — não é o casamento global ótimo.**
 * Como cada linha processada retira o título que escolheu, um título pode
 * ser levado pela linha A mesmo quando ele era a ÚNICA opção da linha B,
 * processada depois — nesse caso B sobra sem par, mesmo existindo um
 * casamento alternativo (A↔outro título, B↔este) que deixaria as DUAS
 * casadas. O brief escolhe assim DE PROPÓSITO: o resultado tem que ser
 * REPRODUZÍVEL (a mesma entrada sempre produz a mesma saída, sem depender de
 * um solver de emparelhamento ótimo cuja escolha entre soluções empatadas
 * não é óbvia) — ver `tests/conciliar.spec.ts`, teste "12.4: a escolha
 * gulosa pode deixar um casamento pior que o ótimo global -- é o design, não
 * bug", que prova e ancora este comportamento para que ninguém o "conserte"
 * sem querer.
 *
 * **A saída preserva a ordem de ENTRADA das linhas** (regra 5) — uma
 * `Sugestao` por linha, na mesma posição —, para a tela poder listar o
 * extrato como o usuário o vê, mesmo a ORDEM DE PROCESSAMENTO sendo outra.
 *
 * ── Dias de calendário, sem fuso ────────────────────────────────────────────
 * `distanciaEmDias` NUNCA usa `Date`/`Date.UTC`/`Date.parse` (SONDA (d),
 * revertida — ver relatório): a data ISO é convertida direto para um número
 * de dias desde uma época fixa por um algoritmo puramente inteiro (o
 * `days_from_civil` de Howard Hinnant, o mesmo núcleo do calendário
 * proléptico gregoriano usado por bibliotecas de data em C++/Rust). Não há
 * helper de dia pronto em `lib/dataDeExtrato.ts` (T18) além de
 * `validarCalendario` — este módulo não o duplica, e sim implementa a
 * aritmética de calendário puro que a T18 não precisou.
 */

/** Um título em aberto, reduzido ao que a conciliação precisa.
 *
 * 🔴 **RULING 3 (compatibilidade estrutural com `TituloEmAberto`):** os
 * quatro campos abaixo têm o MESMO nome e o MESMO tipo que os campos
 * correspondentes de `types/titulo.ts#TituloEmAberto` (a view
 * `titulos_em_aberto`) — `id: UUID` e `data: DataISO` são `string` puro,
 * `tipo` é o mesmo union `TipoTransacao`, `saldo` é `number`. A prova de que
 * isso realmente compila — não é só descrição em prosa — é
 * `_tituloEmAbertoEhTituloConciliavel` logo abaixo: `tsc -b` (`npm run
 * build`) quebra se um dos quatro campos divergir de nome ou tipo. É essa
 * compatibilidade estrutural que deixa a tela passar a lista de
 * `titulos_em_aberto` direto para `conciliar`, sem mapear campo nenhum.
 */
export interface TituloConciliavel {
  id: string;
  tipo: 'entrada' | 'saida';
  /** ISO `YYYY-MM-DD` — o VENCIMENTO. */
  data: string;
  /** Saldo em aberto, em reais (nunca o valor de face). */
  saldo: number;
  descricao: string;
}

//  PROVA DE TIPO (ruling 3) -- compilação, não teste de runtime. `tsc -b`
// confere que TODO `TituloEmAberto` (a view) serve como `TituloConciliavel`
// sem conversão nenhuma: os campos extras da view (espaco_id, conta_id, ...)
// não atrapalham -- TypeScript permite passar um tipo com MAIS campos onde
// um com MENOS é esperado (não é um literal de objeto, então a checagem de
// excesso de propriedade não entra em jogo). Se algum dia `id`, `tipo`,
// `data` ou `saldo` divergirem de nome/tipo entre os dois tipos, é aqui que
// o build quebra -- exportada para o `tsc -b` nunca a marcar como "não
// usada" (`noUnusedLocals`).
export function _tituloEmAbertoEhTituloConciliavel(titulo: TituloEmAberto): TituloConciliavel {
  return titulo;
}

export interface Sugestao {
  linha: LinhaDeExtrato;
  /** `null` = sem par encontrado. */
  transacaoId: string | null;
  confianca: 'exata' | 'provavel' | 'nenhuma';
}

/** Dias de janela para `'exata'` e para ser candidato. Constantes nomeadas, nunca número solto. */
const DIAS_PARA_EXATA = 3;
const DIAS_DE_JANELA = 30;

function centavos(valor: number): number {
  return Math.round(valor * 100);
}

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * `YYYY-MM-DD` → número de dias desde uma época fixa (1970-01-01 = 0, o
 * mesmo ponto zero do Unix, só que como CONTAGEM DE DIAS DE CALENDÁRIO, sem
 * hora nem fuso envolvidos em nenhum passo).
 *
 * Implementação: `days_from_civil` (Howard Hinnant,
 * <https://howardhinnant.github.io/date_algorithms.html>), o algoritmo
 * padrão de calendário proléptico gregoriano — aritmética inteira pura
 * (soma, `Math.floor`, resto), sem tocar em `Date`. Cobre o ano bissexto
 * (regra de 4/100/400) e a virada de mês/ano automaticamente, porque a
 * fórmula trabalha em cima do calendário inteiro, não de um "dias no mês"
 * calculado à parte.
 */
function diasDesdeEpoca(ano: number, mes: number, dia: number): number {
  const y = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor((y >= 0 ? y : y - 399) / 400);
  const yoe = y - era * 400; // ano dentro da era, [0, 399]
  const doy = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1; // dia dentro do ano, [0, 365]
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy; // dia dentro da era, [0, 146096]
  return era * 146097 + doe - 719468;
}

function paraAnoMesDia(iso: string): [number, number, number] {
  const m = DATA_ISO.exec(iso);
  if (m === null) {
    throw new Error(`Data fora do formato ISO YYYY-MM-DD: "${iso}".`);
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Distância em dias inteiros de CALENDÁRIO entre duas datas ISO, sempre >= 0. Nunca usa `Date`. */
function distanciaEmDias(a: string, b: string): number {
  const [anoA, mesA, diaA] = paraAnoMesDia(a);
  const [anoB, mesB, diaB] = paraAnoMesDia(b);
  return Math.abs(diasDesdeEpoca(anoA, mesA, diaA) - diasDesdeEpoca(anoB, mesB, diaB));
}

/**
 * Casa linhas de extrato com títulos em aberto e devolve UMA sugestão por
 * linha, na ORDEM DE ENTRADA de `linhas` — ver o docblock do arquivo para a
 * regra completa de candidato/confiança/desempate/unicidade.
 */
export function conciliar(
  linhas: ReadonlyArray<LinhaDeExtrato>,
  titulos: ReadonlyArray<TituloConciliavel>,
): Sugestao[] {
  //  ORDEM DE PROCESSAMENTO PRÓPRIA (regra 4): sem isto, duas importações do
  // MESMO conjunto de linhas em ordem diferente no arquivo dariam pares
  // diferentes -- a saída deixaria de ser reproduzível.
  const ordemDeProcessamento = [...linhas.keys()].sort((i, j) => {
    const a = linhas[i];
    const b = linhas[j];
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    return a.fitid < b.fitid ? -1 : a.fitid > b.fitid ? 1 : 0;
  });

  const disponiveis = new Map(titulos.map((t) => [t.id, t]));
  const sugestoes: Sugestao[] = linhas.map((linha) => ({
    linha,
    transacaoId: null,
    confianca: 'nenhuma',
  }));

  for (const indice of ordemDeProcessamento) {
    const linha = linhas[indice];
    if (linha.valor === 0) continue; // regra 1a: valor zero nao casa com nada
    const alvoEmCentavos = Math.abs(centavos(linha.valor));
    const tipoEsperado = linha.valor > 0 ? 'entrada' : 'saida';
    const descricaoDaLinha = normalizarDescricao(linha.descricao);

    const candidatos = [...disponiveis.values()]
      .filter(
        (t) =>
          t.tipo === tipoEsperado &&
          centavos(t.saldo) === alvoEmCentavos &&
          distanciaEmDias(linha.data, t.data) <= DIAS_DE_JANELA,
      )
      .map((t) => ({
        titulo: t,
        dias: distanciaEmDias(linha.data, t.data),
        //  Desempate (b): CONTIDA, booleano -- nunca pontuação de similaridade.
        contida: descricaoDaLinha.includes(normalizarDescricao(t.descricao)),
      }));

    if (candidatos.length === 0) continue;

    candidatos.sort((a, b) => {
      if (a.dias !== b.dias) return a.dias - b.dias; // (a) menor distancia
      if (a.contida !== b.contida) return a.contida ? -1 : 1; // (b) descricao contida
      return a.titulo.id < b.titulo.id ? -1 : a.titulo.id > b.titulo.id ? 1 : 0; // (c) menor id
    });

    const escolhido = candidatos[0];
    const empatados = candidatos.filter((c) => c.dias === escolhido.dias).length;
    sugestoes[indice] = {
      linha,
      transacaoId: escolhido.titulo.id,
      confianca: escolhido.dias <= DIAS_PARA_EXATA && empatados === 1 ? 'exata' : 'provavel',
    };
    //  UM TÍTULO, UMA SUGESTÃO (regra 4): sem isto duas linhas do extrato
    // sugeririam baixar o MESMO título, e a tela prometeria um par que o
    // segundo `baixarTitulo` não teria como cumprir sem estourar o saldo.
    disponiveis.delete(escolhido.titulo.id);
  }

  return sugestoes;
}
