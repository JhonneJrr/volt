import { Navigate, Outlet } from 'react-router-dom';
import { useSessao } from '../lib/hooks';
import { paths } from './paths';

/**
 * Guarda de rota: exige sessão autenticada. Sem sessão, redireciona para o Login.
 * A tela de carregamento/splash é território do agent `frontend`; aqui só o esqueleto.
 */
export function ProtectedRoute() {
  const { data: sessao, isLoading } = useSessao();

  if (isLoading) return null;
  if (!sessao) return <Navigate to={paths.login} replace />;

  return <Outlet />;
}
