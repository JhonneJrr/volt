import { Link, Outlet } from 'react-router-dom';
import { useRealtimeSync } from '../lib/hooks';
import { paths } from './paths';

/**
 * Casca estrutural do app autenticado: registra o sync em tempo real UMA vez e
 * renderiza a rota ativa via `<Outlet />`. A navegação visual (tab bar glass)
 * virá do `frontend`/`design-system`; aqui fica só o esqueleto navegável, sem estilo.
 */
export function AppLayout() {
  useRealtimeSync();

  return (
    <div>
      <nav>
        <Link to={paths.gastos}>Gastos</Link>
        <Link to={paths.carteira}>Carteira</Link>
        <Link to={paths.metas}>Metas</Link>
        <Link to={paths.analises}>Análises</Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
