import { createContext, useContext } from 'react';
import { paths } from '../../routes/paths';

/** `/empresa` (com ou sem barra final): a rota do Painel, onde a topbar muda de forma. */
export function ehRotaDoPainelPath(pathname: string): boolean {
  return pathname === paths.empresaPainel || pathname === `${paths.empresaPainel}/`;
}

/**
 * O "vão" da topbar do Volt na rota do Painel (B2, barra de status técnica).
 * A topbar (dona do vão) registra o elemento; a página do Painel joga a barra de
 * status dentro dele por portal -- assim a rota tem UMA barra no topo (a topbar
 * melhorada), não a topbar do Volt somada a uma segunda barra dentro da página.
 * `null` fora da casca (ou antes da topbar montar): a página não desenha nada.
 */
export interface SlotDaTopbar {
  slot: HTMLElement | null;
  definir: (el: HTMLElement | null) => void;
  /**
   * `true` quando o menu lateral NÃO mostra o wordmark (Trilha ou Gaveta fechada):
   * aí a barra de status carrega o prefixo `VOLT EMPRESA // PAINEL`. Com o menu
   * aberto o wordmark já está na tela e o prefixo sai (`Cabecalho-A-Shell-aberto`).
   */
  comMarca: boolean;
}

export const ContextoSlotDaTopbar = createContext<SlotDaTopbar | null>(null);

export function useSlotDaTopbar(): SlotDaTopbar | null {
  return useContext(ContextoSlotDaTopbar);
}
