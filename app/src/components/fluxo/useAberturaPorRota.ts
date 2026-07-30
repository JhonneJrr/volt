import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { EstadoAbertura, IdCriacao } from './acoesCriacao';

/**
 * Consome o pedido `location.state.abrirCriacao` que outra aba deixou ao
 * navegar para cá, chama `aoAbrir` e LIMPA o estado.
 *
 * A limpeza acontece antes de abrir e com `replace`: assim um F5 na aba de
 * destino não reabre o diálogo, e o histórico não ganha uma entrada extra.
 */
export function useAberturaPorRota(aoAbrir: (id: IdCriacao) => void): void {
  const local = useLocation();
  const navegar = useNavigate();
  const ultimo = useRef(aoAbrir);
  ultimo.current = aoAbrir;

  useEffect(() => {
    const pedido = (local.state as EstadoAbertura | null)?.abrirCriacao;
    if (!pedido) return;
    navegar(local.pathname, { replace: true, state: null });
    ultimo.current(pedido);
  }, [local.state, local.pathname, navegar]);
}
