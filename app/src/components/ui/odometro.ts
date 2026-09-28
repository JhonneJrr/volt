/**
 * As células do odômetro (spec §8.3): cada dígito é uma fita que rola; o resto
 * (R$, espaço, ponto de milhar, vírgula, o sinal de menos U+2212) fica FIXO.
 *
 * "Contagem honesta" (crítica da passada 2 da B2, `proposta-B2-notas.md:53-58`):
 * cada dígito sobe do 0 ao seu valor, sem volta extra — em dinheiro, SÓ os
 * centavos (os dígitos depois da última vírgula) dão uma volta.
 */
export type CelulaDoOdometro =
  | { tipo: 'digito'; digito: number; comVolta: boolean }
  | { tipo: 'fixo'; texto: string };

export function celulasDoOdometro(texto: string, opcoes: { centavosComVolta?: boolean } = {}): CelulaDoOdometro[] {
  const virgula = opcoes.centavosComVolta ? texto.lastIndexOf(',') : -1;
  return [...texto].map((caractere, i) => {
    if (caractere >= '0' && caractere <= '9') {
      return { tipo: 'digito', digito: Number(caractere), comVolta: virgula >= 0 && i > virgula };
    }
    return { tipo: 'fixo', texto: caractere };
  });
}

/**
 * A máquina de estado de UMA fita do odômetro (`NumeroVivo`, spec §8.3) --
 * pura, sem `useEffect`. Modela a sequência "sobe do 0 com uma volta extra →
 * ancora no dígito final sem rebobinar → a PRÓXIMA mudança de valor volta a
 * rolar com transição".
 *
 * ONDA FINAL (achado do Codex, citação conferida): a versão anterior guardava
 * `semTransicao` num `useState` solto, limpo por um `useEffect([alvo])`. O
 * efeito chega TARDE — depois que o render já aplicou o `alvo` novo com
 * `transition: none` (porque `semTransicao` ainda estava `true` do
 * ancoramento anterior) e o navegador já pintou o salto seco. Resultado: a
 * primeira mudança de valor depois da 1ª volta troca os dígitos sem animar.
 *
 * Aqui a checagem "o alvo mudou" acontece DENTRO do reducer, no mesmo
 * despacho que o componente faz durante a renderização (o padrão do próprio
 * React para "ajustar estado quando uma prop muda") -- nunca depois, num
 * efeito à parte.
 */
export interface EstadoDaFita {
  /** `true` depois que a fita completou a volta extra e ancorou no dígito. */
  assentada: boolean;
  /** `true` só no exato commit do ancoramento (o salto que NÃO pode animar). */
  semTransicao: boolean;
  /** O último `alvo` que este estado já viu -- detecta troca de valor. */
  ultimoAlvo: number;
}

export type EventoDaFita = { tipo: 'alvo_mudou'; alvo: number } | { tipo: 'transicao_terminou' };

export function estadoInicialDaFita(alvo: number): EstadoDaFita {
  return { assentada: false, semTransicao: false, ultimoAlvo: alvo };
}

export function reduzirFita(estado: EstadoDaFita, evento: EventoDaFita, comVolta: boolean): EstadoDaFita {
  if (evento.tipo === 'alvo_mudou') {
    if (evento.alvo === estado.ultimoAlvo) return estado;
    // ANCORA da onda final: um alvo novo de verdade SEMPRE reabilita a
    // transição -- a suspensão do ancoramento anterior valia só para o
    // próprio salto de ancoragem, nunca para a mudança de valor seguinte.
    return { ...estado, ultimoAlvo: evento.alvo, semTransicao: false };
  }
  // 'transicao_terminou': só assenta (e suspende a transição UMA vez) na
  // primeira volta de uma fita com volta extra; depois disso é NO-OP.
  if (comVolta && !estado.assentada) {
    return { ...estado, assentada: true, semTransicao: true };
  }
  return estado;
}

export function indiceDaFita(estado: EstadoDaFita, alvo: number, comVolta: boolean, animar: boolean, pronto: boolean): number {
  if (!pronto) return 0;
  if (!animar) return alvo;
  return comVolta && !estado.assentada ? 10 + alvo : alvo;
}
