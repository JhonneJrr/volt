import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ProvedorDeMovimento } from '../../src/components/ui/movimento';

/**
 * Renderiza um componente APRESENTACIONAL em Node (sem browser), dentro do
 * roteador e do provedor de movimento (divergencia D-P6 do plano). Efeitos NAO
 * rodam no servidor: o que se afere e a primeira pintura. 🔴 Sem `test()`.
 * 🔴 So para vistas: um componente que importe `lib/hooks` ou `lib/services`
 * puxa `lib/supabase`, que nao carrega em Node.
 */
export function renderizar(elemento: ReactElement, opcoes: { menosMovimento?: boolean; rota?: string } = {}): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [opcoes.rota ?? '/empresa'] },
      createElement(ProvedorDeMovimento, { menosMovimento: opcoes.menosMovimento ?? false }, elemento),
    ),
  );
}
