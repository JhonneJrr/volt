/**
 * O estado dos blocos recolhíveis — sem React, sem DOM além do `localStorage`,
 * para ser provável em Node puro. Molde literal: `navEmpresaEstado.ts`.
 *
 * ── Por que try/catch em TUDO (e duas vezes) ────────────────────────────────
 * Em Safari com navegação privada o próprio ACESSOR `localStorage` lança
 * (`SecurityError`), antes mesmo de chamar `getItem`. Por isso o try/catch é
 * DUPLO: um em volta do acessor (`armazenamento()`) e outro em volta de cada
 * leitura e escrita — proteger só o `getItem` não basta, o throw acontece um
 * passo antes. Um throw aqui subiria durante o render da `ContasPage` e
 * derrubaria a tela inteira por causa de uma preferência cosmética. Falhar em
 * silêncio para "aberto" é a degradação certa (spec 2026-09-21, R12).
 *
 * ── Por que `'1'` / `'0'` e não JSON ────────────────────────────────────────
 * É o formato de `lerNavRecolhida`. E valor ilegível cair em "aberto" é a
 * regra do dono ("na primeira visita tudo abre") aplicada também ao lixo.
 *
 * ── Por que uma chave por bloco e não uma lista por tela ────────────────────
 * O dono escreveu "chave por tela e bloco". Uma chave por bloco também faz um
 * bloco que deixou de existir sumir da memória sem migração de formato.
 */

/** O prefixo do padrão da casa: `volt.espacoAtivo`, `volt.onboarding`,
 *  `volt.nav.empresa.recolhida`. */
export const PREFIXO_BLOCO_RECOLHIDO = 'volt.blocos';

/** O resumo de uma linha do bloco recolhido, nos três estados que ele pode ter.
 *
 *  🔴 É uma união e não `string` de propósito: enquanto a consulta carrega,
 *  `efetivadoCent` vale `0` e `totalAPagar` vale `null`. Um resumo montado por
 *  concatenação diria "R$ 0,00" para uma empresa com dinheiro em caixa — e
 *  diria justamente com o bloco recolhido, quando a pessoa não tem como
 *  conferir. Em `carregando` e `erro` NÃO existe campo `texto` para preencher. */
export type ResumoDeBloco =
  | { estado: 'carregando' }
  | { estado: 'erro' }
  | { estado: 'pronto'; texto: string };

/** `volt.blocos.<tela>.<bloco>` — a chave POR TELA E POR BLOCO. */
export function chaveDeBloco(tela: string, bloco: string): string {
  return `${PREFIXO_BLOCO_RECOLHIDO}.${tela}.${bloco}`;
}

function armazenamento(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Sem valor guardado — ou com valor ilegível — o bloco nasce **aberto**. */
export function lerBlocoRecolhido(tela: string, bloco: string): boolean {
  try {
    return armazenamento()?.getItem(chaveDeBloco(tela, bloco)) === '1';
  } catch {
    return false;
  }
}

export function gravarBlocoRecolhido(tela: string, bloco: string, recolhido: boolean): void {
  try {
    armazenamento()?.setItem(chaveDeBloco(tela, bloco), recolhido ? '1' : '0');
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

/**
 * O MODO CONTROLADO (Painel novo, spec 2026-09-26-painel-novo §5.6): com a
 * prop, o armazenamento NEM é lido; sem ela, o de sempre — é assim que a tela
 * de Contas continua idêntica (R6).
 */
export function recolhidoEfetivo(controlado: boolean | undefined, lerArmazenado: () => boolean): boolean {
  return controlado ?? lerArmazenado();
}

/**
 * As fases da variante ANIMADA. O corpo esmaece (`opacity`) e SÓ DEPOIS vai
 * para `display: none` — continua montado, com as consultas vivas.
 */
export type FaseDoRecolher = 'aberto' | 'fechando' | 'fechado' | 'abrindo';

export function faseDoRecolher(fase: FaseDoRecolher, evento: 'recolher' | 'expandir' | 'terminou'): FaseDoRecolher {
  if (evento === 'recolher') return fase === 'fechado' ? 'fechado' : 'fechando';
  if (evento === 'expandir') return fase === 'aberto' ? 'aberto' : 'abrindo';
  if (fase === 'fechando') return 'fechado';
  if (fase === 'abrindo') return 'aberto';
  return fase;
}

export function painelEscondido(fase: FaseDoRecolher): boolean {
  return fase === 'fechado';
}

/**
 * A chave DENTRO do resumo (§5.6, §9.6): o resumo pronto começa por um prefixo
 * e contém a MESMA string do número-líder; é ela que viaja. Sem a chave no
 * texto (ou sem chave — o Consultor), `null`: o resumo é texto corrido.
 */
export function partesDoResumo(texto: string, chave: string | null): { antes: string; chave: string; depois: string } | null {
  if (chave === null) return null;
  const i = texto.indexOf(chave);
  if (i < 0) return null;
  return { antes: texto.slice(0, i), chave, depois: texto.slice(i + chave.length) };
}
