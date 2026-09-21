import { useSyncExternalStore } from 'react';
import { gravarBlocoRecolhido, lerBlocoRecolhido } from './recolhivelEstado';

/**
 * O store dos blocos recolhíveis: FONTE ÚNICA do estado "recolhido".
 *
 * 🔴 Por que não `useState` por bloco: "Recolher tudo" e a rolagem por âncora
 * mudam o estado de FORA do componente que o desenha. Com `useState`, o botão
 * gravaria no `localStorage` e a seta continuaria apontando para o lado errado
 * até um reload (risco R11 da spec). Aqui há um conjunto de ouvintes no módulo
 * e `useSyncExternalStore` em cada ponta.
 *
 * 🔴 O `getSnapshot` de todos os hooks devolve BOOLEANO — primitivo. Se um dia
 * devolver objeto novo a cada chamada, o React entra em laço infinito.
 *
 * O valor vive no `localStorage` (via `recolhivelEstado`), e cada leitura vai
 * lá: não há cópia em memória que possa discordar dele. Sem `localStorage`
 * (Safari privado), a leitura devolve sempre "aberto" e a escrita é silenciosa
 * — o store degrada para "tudo aberto", nunca lança.
 */

const ouvintes = new Set<() => void>();

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function avisar(): void {
  for (const ouvinte of Array.from(ouvintes)) ouvinte();
}

/** Assina o estado de UM bloco. Re-renderiza quando ele muda — inclusive
 *  quando quem mudou foi o "Recolher tudo". */
export function useBlocoRecolhido(tela: string, bloco: string): { recolhido: boolean; alternar: () => void } {
  const recolhido = useSyncExternalStore(
    assinar,
    () => lerBlocoRecolhido(tela, bloco),
    () => false,
  );
  function alternar(): void {
    //  Lê na hora, do armazenamento: nunca de uma cópia em `state` que pode
    //  estar um render atrás.
    gravarBlocoRecolhido(tela, bloco, !lerBlocoRecolhido(tela, bloco));
    avisar();
  }
  return { recolhido, alternar };
}

/** Abre um bloco de fora do React (a rolagem por âncora). Idempotente: bloco
 *  já aberto não grava nada e não avisa ninguém — o efeito da âncora não
 *  dispara re-render à toa. */
export function expandirBloco(tela: string, bloco: string): void {
  if (!lerBlocoRecolhido(tela, bloco)) return;
  gravarBlocoRecolhido(tela, bloco, false);
  avisar();
}

/** Grava N blocos de uma vez e avisa os ouvintes UMA vez só. */
export function recolherTodos(tela: string, blocos: readonly string[], recolhido: boolean): void {
  for (const bloco of blocos) gravarBlocoRecolhido(tela, bloco, recolhido);
  avisar();
}

/** O controle "Recolher tudo / Expandir tudo". `todosRecolhidos` só é
 *  verdadeiro quando os N estão recolhidos; um aberto basta para ser falso. */
export function useControleDeBlocos(
  tela: string,
  blocos: readonly string[],
): { todosRecolhidos: boolean; alternarTudo: () => void } {
  const estanTodosRecolhidos = () => blocos.length > 0 && blocos.every((b) => lerBlocoRecolhido(tela, b));
  const todosRecolhidos = useSyncExternalStore(assinar, estanTodosRecolhidos, () => false);
  function alternarTudo(): void {
    //  Lê na hora, como `alternar`: o clique decide pelo que está guardado,
    //  não pelo que o último render viu.
    recolherTodos(tela, blocos, !estanTodosRecolhidos());
  }
  return { todosRecolhidos, alternarTudo };
}
