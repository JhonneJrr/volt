/**
 * "Novo grau" — o gatilho que cria um cargo num grau que AINDA NÃO EXISTE.
 *
 * ── Por que ele nasceu ─────────────────────────────────────────────────────
 * Todos os outros gatilhos de cargo derivam o nível da POSIÇÃO (a faixa da
 * grade, a linha do painel "Cargos por grau"), e as faixas vêm de
 * `montarMatriz`, que as deriva dos cargos existentes. Consequência: não havia
 * como criar cargo num grau 4 numa empresa que só tem 1, 3 e 5 — o dono
 * apontou isso literalmente ("só tem 2 graus, não tem onde criar mais"). O
 * canvas aprovado fecha a grade com uma faixa tracejada "+ Novo grau" e a
 * Lista com "Cargo num grau novo"; os dois são ESTE componente, com moldura
 * diferente (`renderGatilho`).
 *
 * ── O que ele É, desde o redesign B ────────────────────────────────────────
 * Um GATILHO, e só. Ele abre o MESMO `DialogoCriarCargo` que a faixa da grade
 * e a linha da lista abrem — a diferença é o grau que vai pré-preenchido: em
 * vez do grau de uma faixa que existe, o primeiro grau LIVRE ao alcance.
 *
 * Antes ele hospedava um par nome+grau num popover próprio (`CriacaoInline` +
 * `camposExtras`). Isso deixou de fazer sentido quando o grau virou editável
 * dentro do diálogo: seriam dois formulários de criar cargo na mesma tela, com
 * duas escritas da mesma trava. O que sobrou aqui é a SUGESTÃO — que continua
 * sendo conhecimento desta tela, não do diálogo.
 *
 * ── A trava é a MESMA, nunca uma cópia ─────────────────────────────────────
 * O eixo do grau de `cargos_insert` (0045, `nivel > meu_nivel`) chega pronto
 * em `criacao.podeCriarCargoNoGrau` — o MESMO objeto que a Grade e a Lista
 * recebem. Este arquivo não reimplementa o predicado; ele o CONSULTA:
 *   1. `menorGrauAoAlcance` — para saber se o gatilho deve existir (sem nenhum
 *      grau ao alcance, ele não é renderizado — nem `disabled`, nem escondido);
 *   2. `primeiroGrauLivre` — para sugerir um grau que ainda não é faixa.
 * O gate final (o campo é digitável) mora no diálogo, que pergunta ao MESMO
 * predicado contra o valor ESCOLHIDO. Ver o docblock de `DialogoCriarCargo`.
 */
import type { ReactNode } from 'react';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import type { MatrizDaHierarquia } from './montarMatriz';

/**
 * Até onde vale procurar um grau. `cargos.nivel` é um inteiro sem teto no
 * banco, então a varredura precisa de um limite arbitrário — 99 é fundo de
 * gaveta para uma empresa (a escada sugerida no primeiro uso vai até 9) e a
 * busca custa nada.
 */
const TETO_DA_BUSCA = 99;

/**
 * O grau mais FORTE que quem olha alcança, perguntando ao próprio predicado.
 *
 * Exportada porque quem DESENHA a moldura do gatilho (a faixa que fecha a
 * grade, o rodapé do painel "Cargos por grau") precisa saber ANTES de montar a
 * linha se vai haver gatilho — senão sobra uma faixa tracejada com a
 * explicação de uma ação que ninguém ali pode tomar. É a MESMA pergunta ao
 * MESMO predicado, nunca uma régua paralela.
 */
// oxlint-disable-next-line react/only-export-components -- predicado puro exportado de propósito (mesmo padrão de `hierarquiaSemGraus` em EstadosDaHierarquia.tsx): a moldura decide se existe antes de montar, sem passar pelo React.
export function menorGrauAoAlcance(criacao: CriacaoNaHierarquia): number | null {
  for (let n = 1; n <= TETO_DA_BUSCA; n += 1) {
    if (criacao.podeCriarCargoNoGrau(n)) return n;
  }
  return null;
}

/** O primeiro grau ao alcance que ainda NÃO é uma faixa da matriz. */
function primeiroGrauLivre(matriz: MatrizDaHierarquia, criacao: CriacaoNaHierarquia): number | null {
  const usados = new Set(matriz.faixas.flatMap((faixa) => (faixa.nivel === null ? [] : [faixa.nivel])));
  for (let n = 1; n <= TETO_DA_BUSCA; n += 1) {
    if (!usados.has(n) && criacao.podeCriarCargoNoGrau(n)) return n;
  }
  return null;
}

export function GatilhoDeGrauNovo({
  matriz,
  criacao,
  renderGatilho,
}: {
  matriz: MatrizDaHierarquia;
  /** As travas já resolvidas — o MESMO objeto da Grade e da Lista. */
  criacao: CriacaoNaHierarquia;
  renderGatilho: (abrir: () => void) => ReactNode;
}) {
  const minimo = menorGrauAoAlcance(criacao);
  // Sugestão: um grau livre, se houver; senão o menor ao alcance (uma empresa
  // pode legitimamente ter TODOS os graus de 1 a 99 ocupados — aí o diálogo
  // abre no menor e a pessoa troca, sem que o gatilho suma).
  const sugestao = primeiroGrauLivre(matriz, criacao) ?? minimo;

  // Sem NENHUM grau ao alcance, quem olha não pode criar cargo nenhum: o
  // gatilho não é renderizado (nem `disabled`, nem escondido por CSS) — a
  // mesma regra dos outros três pontos de criação.
  if (minimo === null || sugestao === null) return null;

  return <>{renderGatilho(() => criacao.aoCriarCargo({ nivel: sugestao, de: 'de um grau novo' }))}</>;
}
