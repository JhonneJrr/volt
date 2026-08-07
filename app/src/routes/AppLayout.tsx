import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { useRealtimeSync } from '../lib/hooks';
import { InstallPrompt } from '../components/ui';
import { AppShell } from './AppShell';
import { RouteFallback } from './RouteFallback';

/**
 * Casca do app autenticado: registra o sync em tempo real UMA vez e renderiza a
 * rota ativa via `<Outlet />` dentro da casca visual `AppShell` (bottom nav no
 * mobile, sidebar no desktop, ThemeToggle). A MESMA `AppShell` é reusada pela
 * rota de preview de desenvolvimento — lá sem realtime.
 *
 * O ESPAÇO ATIVO (migration 0024) NÃO é provido aqui: o `ProvedorEspacoAtivo`
 * mora no `ProtectedRoute`, um nível acima, porque `/compartilhar` (Web Share
 * Target) é protegida mas fica FORA deste layout — e ela cria transação.
 */
export function AppLayout() {
  useRealtimeSync();

  return (
    <AppShell>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
      <InstallPrompt />
    </AppShell>
  );
}
