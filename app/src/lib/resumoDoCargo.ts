/**
 * O RESUMO DO CARGO em linguagem de gente -- a frase que responde ao pedido do
 * dono de "nao precisar reler a grade" (spec 2026-09-24-tela-de-cargo-folha,
 * §5.2). Funcao PURA: nenhum rotulo escrito a mao -- tudo sai de `MODULOS`,
 * `ROTULO_PERMISSAO` e `ROTULO_ESCOPO`.
 *
 * A regra de "ve" x "pode" e mecanica, sem excecao escrita aqui:
 *  - "ve" = Lancamentos (sempre) + todo modulo cujo verbo de entrada e de
 *    leitura pura (`ehVerboDeLeitura`) e esta marcado;
 *  - "pode" = toda acao marcada + todo verbo de entrada que ja e acao, na
 *    ordem de `MODULOS`, com a inicial em minuscula.
 */
import { MODULOS, ROTULO_ESCOPO, ROTULO_PERMISSAO, ehVerboDeLeitura } from './permissoes';
import type { Escopo, Permissao } from './permissoes';

export type ResumoDoCargo = {
  /** Rotulos de modulo que o cargo VE, na ordem de `MODULOS`; sempre comeca com "Lançamentos". */
  ve: string[];
  /** Rotulos de verbo que o cargo PODE, com a inicial em minuscula, na ordem de `MODULOS`. */
  pode: string[];
  /** `ROTULO_ESCOPO[escopo]`, literal. */
  escopo: string;
  /** Lancamentos + modulos com o verbo de entrada marcado (de 1 a 12). */
  modulosComAcesso: number;
  /**
   * O numero de itens de `pode` -- toda acao que a frase lista, inclusive o
   * verbo de entrada que ja e acao (`gerir_pessoas`, `parametrizar_fiscal`,
   * `usar_consultor`). Achado da revisao final (A1): o contador antigo so
   * somava `modulo.acoes` e por isso contradizia a propria frase -- com so
   * `gerir_pessoas` marcado, a tela dizia "Pode gerir pessoas e cargos." ao
   * lado de "0 ações".
   */
  acoes: number;
};

function minusculaInicial(texto: string): string {
  return texto.charAt(0).toLocaleLowerCase('pt-BR') + texto.slice(1);
}

/** "a", "a e b", "a, b e c" -- a enumeracao do portugues. */
export function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

export function resumoDoCargo(escopo: Escopo, permissoes: Iterable<Permissao>): ResumoDoCargo {
  const marcadas = new Set(permissoes);
  const ve: string[] = [];
  const pode: string[] = [];
  let modulosComAcesso = 0;
  for (const modulo of MODULOS) {
    if (modulo.ver === null) {
      ve.push(modulo.rotulo);
      modulosComAcesso += 1;
    } else if (marcadas.has(modulo.ver)) {
      modulosComAcesso += 1;
      if (ehVerboDeLeitura(modulo.ver)) ve.push(modulo.rotulo);
      else pode.push(minusculaInicial(ROTULO_PERMISSAO[modulo.ver]));
    }
    for (const acao of modulo.acoes) {
      if (!marcadas.has(acao)) continue;
      pode.push(minusculaInicial(ROTULO_PERMISSAO[acao]));
    }
  }
  return { ve, pode, escopo: ROTULO_ESCOPO[escopo], modulosComAcesso, acoes: pode.length };
}

/** A frase inteira, como a tela a desenha (a `FaixaDeResumo` reproduz este texto letra a letra). */
export function fraseDoResumo(r: ResumoDoCargo): string {
  const pode = r.pode.length > 0 ? `Pode ${juntarComE(r.pode)}.` : 'Não tem nenhuma ação marcada.';
  return `Este cargo vê ${juntarComE(r.ve)}. ${pode} ${r.escopo}.`;
}

/**
 * A frase de "Copiar permissões de outro cargo" quando o alcance de quem
 * copia corta verbos da origem (`ResultadoDaCopia.deFora`, `permissoes.ts`).
 * Achado B7 da onda final: a versão anterior tinha "fora" repetido e o
 * plural errado ("Ficaram de fora 1 item fora do seu alcance").
 *
 * Pura, para o teste não depender de abrir a tela -- D-P3 (`cargosVisiveis`
 * usa a MESMA `cargoNaoMaiorQue` do alcance) faz `deFora` inalcançável pela
 * UI com os dados de hoje; esta função é a defesa em profundidade, testada
 * diretamente.
 */
export function fraseDeForaDoAlcance(deFora: readonly Permissao[]): string {
  const rotulos = juntarComE(deFora.map((p) => ROTULO_PERMISSAO[p]));
  return deFora.length === 1
    ? `Ficou de fora 1 item que não está no seu alcance: ${rotulos}.`
    : `Ficaram de fora ${deFora.length} itens que não estão no seu alcance: ${rotulos}.`;
}
