import type { IdDoBloco, RascunhoDeOrdem } from './registroDeBlocos';

/**
 * O rascunho do modo Personalizar (spec §5.5, §8.6). Puras. `ordem` guarda
 * TODOS os blocos ao alcance, escondidos inclusive (é assim que um bloco
 * trazido de volta reaparece onde estava); os movimentos contam os VISÍVEIS.
 */
export function visiveisDe(r: RascunhoDeOrdem): IdDoBloco[] {
  const escondidos = new Set(r.escondidos);
  return r.ordem.filter((id) => !escondidos.has(id));
}

/** Subir/descer (o teclado sem gesto): troca com o vizinho VISÍVEL, pulando os escondidos. */
export function moverVisivel(r: RascunhoDeOrdem, id: IdDoBloco, delta: -1 | 1): RascunhoDeOrdem {
  const escondidos = new Set(r.escondidos);
  const i = r.ordem.indexOf(id);
  if (i < 0) return r;
  let j = i + delta;
  while (j >= 0 && j < r.ordem.length && escondidos.has(r.ordem[j]!)) j += delta;
  if (j < 0 || j >= r.ordem.length) return r;
  const ordem = [...r.ordem];
  [ordem[i], ordem[j]] = [ordem[j]!, ordem[i]!];
  return { ...r, ordem };
}

/** O fim de um arrasto: o ativo vai para a posição do alvo (o `arrayMove` do dnd-kit, sobre a ordem inteira). */
export function arrastarPara(r: RascunhoDeOrdem, ativo: IdDoBloco, sobre: IdDoBloco): RascunhoDeOrdem {
  const de = r.ordem.indexOf(ativo);
  const para = r.ordem.indexOf(sobre);
  if (de < 0 || para < 0 || de === para) return r;
  const ordem = [...r.ordem];
  const [movido] = ordem.splice(de, 1);
  ordem.splice(para, 0, movido!);
  return { ...r, ordem };
}

export function esconder(r: RascunhoDeOrdem, id: IdDoBloco): RascunhoDeOrdem {
  if (r.escondidos.includes(id) || !r.ordem.includes(id)) return r;
  return { ...r, escondidos: [...r.escondidos, id] };
}

export function trazerDeVolta(r: RascunhoDeOrdem, id: IdDoBloco): RascunhoDeOrdem {
  return { ...r, escondidos: r.escondidos.filter((x) => x !== id) };
}

/** A posição entre os VISÍVEIS, 1-based — a dos anúncios. */
export function posicaoVisivel(r: RascunhoDeOrdem, id: IdDoBloco): { posicao: number; total: number } {
  const visiveis = visiveisDe(r);
  return { posicao: visiveis.indexOf(id) + 1, total: visiveis.length };
}

/** §8.6: esconder leva o foco à alça do próximo bloco; no último, ao anterior; sozinho, a ninguém (a gaveta). */
export function focoDepoisDeEsconder(visiveisAntes: readonly IdDoBloco[], id: IdDoBloco): IdDoBloco | null {
  const i = visiveisAntes.indexOf(id);
  if (i < 0) return null;
  return visiveisAntes[i + 1] ?? visiveisAntes[i - 1] ?? null;
}

export const INSTRUCOES_DO_ARRASTO =
  'Para pegar um bloco, aperte Espaço ou Enter na alça. Use as setas para cima e para baixo para mover, Espaço para soltar e Esc para cancelar.';

/** Os anúncios do arrasto por teclado (§8.6), em pt-BR. */
export function mensagemDoArrasto(
  evento: 'pegou' | 'moveu' | 'soltou' | 'cancelou',
  nome: string,
  posicao: number,
  total: number,
): string {
  switch (evento) {
    case 'pegou':
      return `Bloco ${nome} pego. Posição ${posicao} de ${total}.`;
    case 'moveu':
      return `Bloco ${nome} movido para a posição ${posicao} de ${total}.`;
    case 'soltou':
      return `Bloco ${nome} solto na posição ${posicao} de ${total}.`;
    case 'cancelou':
      return `Movimento cancelado. Bloco ${nome} voltou para a posição ${posicao} de ${total}.`;
  }
}
