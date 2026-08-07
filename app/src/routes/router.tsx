import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { PreviewShell } from './PreviewShell';
import { ProtectedRoute } from './ProtectedRoute';
import { RouteErro } from './RouteErro';
import { paths } from './paths';
import { CompartilharPage } from '../features/compartilhar';
import { LoginPage, OnboardingPage } from '../features/auth';
import { CapturaConvite, ConvitePage } from '../features/espacos';
// A única página lazy declarada FORA daqui — a razão está escrita no arquivo:
// declarar a 7ª neste módulo custaria um aviso novo de lint (baseline 34).
import { InvestirPage } from '../features/investir/lazy';
import App from '../App';

const GastosPage = lazy(() => import('../features/gastos').then((m) => ({ default: m.GastosPage })));
const CarteiraPage = lazy(() => import('../features/carteira').then((m) => ({ default: m.CarteiraPage })));
const MetasPage = lazy(() => import('../features/metas').then((m) => ({ default: m.MetasPage })));
const AnalisesPage = lazy(() => import('../features/analises').then((m) => ({ default: m.AnalisesPage })));
const ConsultorPage = lazy(() => import('../features/consultor').then((m) => ({ default: m.ConsultorPage })));
const AjustesPage = lazy(() => import('../features/ajustes').then((m) => ({ default: m.AjustesPage })));

/**
 * Árvore de rotas do app.
 *
 * - `/login` é pública.
 * - As 5 abas ficam sob `ProtectedRoute` (exige sessão) + `AppLayout` (sync realtime).
 *   `/investir` também mora aí, mas NÃO é aba: entrou pelo plano B da Fase 7b e é
 *   alcançada pelo card de investimentos da Carteira (ver `routes/AppShell.tsx`).
 * - `/` redireciona para a aba Gastos; rotas desconhecidas idem.
 * - `/__showcase` expõe o showcase do design-system durante o desenvolvimento
 *   paralelo; é uma ponte temporária a ser removida na integração final.
 * - `/__preview/gastos` renderiza a aba Gastos (dados mock) dentro da casca
 *   visual `AppShell`, FORA do `ProtectedRoute` e sem realtime — atalho de dev
 *   para ver a tela sem Supabase configurado. Também temporária.
 * - As 7 telas protegidas (+ as 6 de preview) são `lazy()` — cada uma vira seu
 *   próprio chunk JS, carregado só na primeira visita. Como as rotas de
 *   preview renderizam essas páginas fora do `AppLayout`, cada uma precisa do
 *   próprio `<Suspense>` — que, desde a migration 0024, vem junto com o espaço
 *   ativo de preview dentro de `<PreviewShell>` (o `AppLayout` cobre as
 *   protegidas com um único Suspense, e o espaço delas vem do
 *   `ProtectedRoute`).
 */
export const router = createBrowserRouter([
  { path: paths.login, element: <LoginPage /> },
  // O link do convite (WhatsApp). PÚBLICA e sem rede: guarda o token e sai —
  // dentro do guard, o desvio para o login levaria a URL, e o token, embora.
  // O consumo mora em `/convite`, protegido. Ver `paths.conviteToken`.
  { path: paths.conviteToken, element: <CapturaConvite /> },
  { path: paths.showcase, element: <App /> },
  // Preview de DEV: aba Gastos com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewGastos,
    element: (
      <PreviewShell>
        <GastosPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  // Preview de DEV: aba Carteira com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewCarteira,
    element: (
      <PreviewShell>
        <CarteiraPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  // Preview de DEV: aba Metas com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewMetas,
    element: (
      <PreviewShell>
        <MetasPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  // Preview de DEV: aba Investir com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewInvestir,
    element: (
      <PreviewShell>
        <InvestirPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  // Preview de DEV: aba Análises com dados mock, na casca visual, sem auth/realtime.
  {
    path: paths.previewAnalises,
    element: (
      <PreviewShell>
        <AnalisesPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  // Preview de DEV: aba Consultor na casca visual, sem auth/realtime. Sem sessão
  // as consultas caem em 401 e a tela fica no estado vazio — que já basta para o
  // Composer (e o ditado por voz) existirem na página.
  {
    path: paths.previewConsultor,
    element: (
      <PreviewShell>
        <ConsultorPage />
      </PreviewShell>
    ),
    errorElement: <RouteErro />,
  },
  {
    element: <ProtectedRoute />,
    // Chunk órfão pós-deploy: se um `import()` lazy (dentro do `AppLayout`
    // abaixo) falhar — hash antigo invalidado por um deploy novo —, o
    // `errorElement` aqui evita tela branca permanente e oferece um jeito de
    // recarregar. Fica neste nível (em vez do `AppLayout`) porque
    // `errorElement` sobe na árvore de rotas até achar um, então cobre todas
    // as abas de uma vez.
    errorElement: <RouteErro />,
    children: [
      // Web Share Target: tela focada, fora da casca de navegação.
      { path: paths.compartilhar, element: <CompartilharPage /> },
      // Onboarding pós-cadastro: tela focada, fora da casca de navegação, mas
      // DENTRO do `ProtectedRoute` — precisa de sessão (o documento nunca passa
      // pelo signUp) e fica atrás do gate de MFA.
      { path: paths.onboarding, element: <OnboardingPage /> },
      // Consumo do convite: precisa de sessão (a RPC exige `auth.uid()`) e fica
      // atrás do gate de MFA, como o onboarding.
      { path: paths.convite, element: <ConvitePage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to={paths.gastos} replace /> },
          { path: paths.gastos, element: <GastosPage /> },
          { path: paths.carteira, element: <CarteiraPage /> },
          { path: paths.investir, element: <InvestirPage /> },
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
