import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { AppShell } from './AppShell';
import { ProtectedRoute } from './ProtectedRoute';
import { paths } from './paths';
import { GastosPage } from '../features/gastos';
import { CarteiraPage } from '../features/carteira';
import { MetasPage } from '../features/metas';
import { AnalisesPage } from '../features/analises';
import { ConsultorPage } from '../features/consultor';
import { AjustesPage } from '../features/ajustes';
import { CompartilharPage } from '../features/compartilhar';
import { LoginPage } from '../features/auth';
import App from '../App';

/**
 * Árvore de rotas do app.
 *
 * - `/login` é pública.
 * - As 5 abas ficam sob `ProtectedRoute` (exige sessão) + `AppLayout` (sync realtime).
 * - `/` redireciona para a aba Gastos; rotas desconhecidas idem.
 * - `/__showcase` expõe o showcase do design-system durante o desenvolvimento
 *   paralelo; é uma ponte temporária a ser removida na integração final.
 * - `/__preview/gastos` renderiza a aba Gastos (dados mock) dentro da casca
 *   visual `AppShell`, FORA do `ProtectedRoute` e sem realtime — atalho de dev
 *   para ver a tela sem Supabase configurado. Também temporária.
 */
export const router = createBrowserRouter([
  { path: paths.login, element: <LoginPage /> },
  { path: paths.showcase, element: <App /> },
  // Preview de DEV: aba Gastos com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewGastos,
    element: (
      <AppShell>
        <GastosPage />
      </AppShell>
    ),
  },
  // Preview de DEV: aba Carteira com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewCarteira,
    element: (
      <AppShell>
        <CarteiraPage />
      </AppShell>
    ),
  },
  // Preview de DEV: aba Metas com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewMetas,
    element: (
      <AppShell>
        <MetasPage />
      </AppShell>
    ),
  },
  // Preview de DEV: aba Análises com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewAnalises,
    element: (
      <AppShell>
        <AnalisesPage />
      </AppShell>
    ),
  },
  {
    element: <ProtectedRoute />,
    children: [
      // Web Share Target: tela focada, fora da casca de navegação.
      { path: paths.compartilhar, element: <CompartilharPage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to={paths.gastos} replace /> },
          { path: paths.gastos, element: <GastosPage /> },
          { path: paths.carteira, element: <CarteiraPage /> },
          { path: paths.metas, element: <MetasPage /> },
          { path: paths.analises, element: <AnalisesPage /> },
          { path: paths.consultor, element: <ConsultorPage /> },
          { path: paths.ajustes, element: <AjustesPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to={paths.gastos} replace /> },
]);
