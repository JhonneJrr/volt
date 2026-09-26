import type { ReactNode } from 'react';
import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { PreviewShell } from './PreviewShell';
import { PreviewPrimeiraPessoa } from './PreviewPrimeiraPessoa';
import { ProtectedRoute } from './ProtectedRoute';
import { RedirecionarPreservandoAba } from './RedirecionarPreservandoAba';
import { ANCORA_DOS_TITULOS } from '../features/empresa/destinoDeTitulo';
import { RouteErro } from './RouteErro';
import { SoNaPortaDeEmpresa } from './SoNaPortaDeEmpresa';
import { paths, raizDoModo } from './paths';
import { CompartilharPage } from '../features/compartilhar';
import { LoginPage, OnboardingPage, TrocarSenhaPage } from '../features/auth';
import { AppShellEmpresa, CadastroEmpresaPage, LoginEmpresaPage } from '../features/empresa';
import { ContextoEspacoAtivo, useEspacoAtivo } from '../lib/espacoAtivoContexto';
import { useEspacosOndeGerencio, useModo } from '../lib/hooks';
import { useMeuVinculo } from '../lib/hooks/useMeuVinculo';
import { decidirRotaPorModulo } from '../lib/decidirRotaPorModulo';
import type { ModuloId, Permissao } from '../lib/permissoes';
// Duas páginas lazy declaradas FORA daqui — a razão está escrita em cada
// arquivo: declarar mais uma `lazy()` diretamente neste módulo custaria um
// aviso novo de `react(only-export-components)` (baseline 34), e o barril
// estático de cada feature reexportaria o chunk inteiro por engano.
import { InvestirPage } from '../features/investir/lazy';
import {
  AnalisesEmpresaPage,
  ComercialPage,
  ContasPage,
  ContratosPage,
  DrePage,
  FaturamentoPage,
  FiscalPage,
  HierarquiaPage,
  LancamentosPage,
  OrcamentoPage,
  PainelPage,
  PerfilPage,
  SuporteConfigPage,
  SuportePage,
  VendasPage,
} from '../features/empresa/lazy';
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

/**
 * Rota-índice (`/`) e catch-all (`*`) — Task 9a, item 3. Antes mandavam sempre
 * para `paths.gastos`: uma conta de trabalho (sem espaço pessoal, 0026) que
 * entrasse pela porta de empresa e caísse aqui nunca voltava ao painel dela.
 * `useModo()` é seguro num componente de rota comum (não módulo) — o filtro do
 * `RequerModoEmpresa` abaixo é sobre QUAL casca renderiza `/empresa/*`, isto é
 * só sobre para onde a raiz aponta.
 */
function IndiceRaiz() {
  const modo = useModo();
  return <Navigate to={raizDoModo(modo)} replace />;
}

/**
 * Guarda de MODO para `/empresa/*` (Task 9a, item 4) — cumpre a promessa de
 * `paths.ts`: "só alcançáveis pela porta de empresa". A regra em si mora em
 * `SoNaPortaDeEmpresa` desde a revisão da T9b, porque `/cadastro-empresa`
 * passou a precisar da MESMA (achado B-I2a) e duas cópias da mesma decisão de
 * modo é exatamente como uma delas fica para trás.
 *
 * Mensagem/navegação, não segurança: quem barra de verdade é o RLS do banco
 * (mesma ressalva de `podeEntrar`, `lib/modo.ts`).
 *
 * Fica NA REGISTRAÇÃO desta rota, não dentro de `AppShellEmpresa` — esse
 * componente também é usado pelas rotas `/__preview/empresa*` (sem sessão,
 * fora deste guard de propósito, como toda rota `__preview`); embuti-lo lá
 * teria feito as rotas de preview redirecionarem também sempre que os testes
 * rodam sem `VITE_MODO=empresa` (o caso comum: projeto `visual`).
 */
function RequerModoEmpresa() {
  return (
    <SoNaPortaDeEmpresa>
      <AppShellEmpresa />
    </SoNaPortaDeEmpresa>
  );
}

/**
 * Escolhe qual login mostrar em `/login` (Task 9b) — a MESMA rota serve os
 * dois hostnames ("um deploy só, dois domínios", `lib/modo.ts`), então o
 * componente certo é decidido em runtime, não na árvore de rotas. Um
 * componente wrapper é necessário porque `useModo()` é um hook — não dá para
 * chamá-lo direto dentro do objeto de rotas.
 */
function LoginPorModo() {
  const modo = useModo();
  return modo === 'empresa' ? <LoginEmpresaPage /> : <LoginPage />;
}

/**
 * A guarda do deep link `/empresa/pessoas` (Task 10, achado A3) — a metade
 * "rota" da mesma decisão que `AppShellEmpresa.tsx` aplica na nav: a aba
 * Hierarquia só existe para quem é dono OU tem `gerir_pessoas`. Sem esta
 * guarda, tirar o link da nav não impedia NADA — quem soubesse a URL (ou
 * tivesse a aba salva) continuava chegando à tela por baixo.
 *
 * `useEspacosOndeGerencio()` é a MESMA chave de cache que `AppShellEmpresa`
 * consulta para decidir o item da nav — nunca uma segunda consulta que
 * pudesse divergir sobre a mesma pessoa/espaço.
 *
 * Enquanto a RPC está em voo, esta guarda não decide nada ainda (`null`): a
 * `HierarquiaPage` só monta DEPOIS que o veredito chegar — nem por um
 * instante ela dispara a própria rede (`useMembros` etc.) sem a permissão
 * confirmada. `AppShellEmpresa` seguindo o mesmo padrão para a nav (não
 * renderiza os 7/8 itens até resolver) é o que evita a aba piscar por cima
 * disso.
 */
function RotaHierarquia() {
  const { espacoId } = useEspacoAtivo();
  const { data: espacosGerencio, isLoading } = useEspacosOndeGerencio();

  if (isLoading) return null;

  const podeGerirPessoas = espacoId !== null && (espacosGerencio?.includes(espacoId) ?? false);
  if (!podeGerirPessoas) return <Navigate to={paths.empresaPainel} replace />;

  return <HierarquiaPage />;
}

/**
 * A guarda genérica de módulo (fase Hierarquia, 22/09) — a metade "rota" da
 * mesma decisão que `itensParaNav` aplica na barra: sem o verbo de leitura do
 * módulo, a rota não abre.
 *
 * ── Continua sendo navegação, não segurança ────────────────────────────────
 * Quem barra de verdade é o RLS da 0071 (mesma ressalva de `router.tsx:90-91`).
 * Esta guarda existe para a pessoa não chegar a uma tela vazia por URL salva ou
 * aba antiga — e para a tela não disparar a própria rede antes do veredito.
 *
 * `useMeuVinculo()` é o MESMO hook que `AppShellEmpresa` consulta para a nav —
 * nunca uma segunda consulta que pudesse divergir sobre a mesma pessoa.
 *
 * Enquanto o vínculo está em voo, esta guarda não decide nada: a página só monta
 * DEPOIS do veredito — nem por um instante ela dispara a própria rede sem a
 * permissão confirmada. Erro é fail-closed: manda para o Painel, que é visível
 * para todo membro (D2).
 *
 * 🔴 EM VOO ELA DESENHA UM ESQUELETO, NUNCA `null`. A spec §6.3 é explícita
 * ("enquanto o vínculo carrega, mostra o esqueleto"), e o motivo é de produto:
 * `null` é a tela EM BRANCO — a pessoa clica na aba, a casca fica, o miolo some,
 * e não há sinal nenhum de que algo está acontecendo. São doze rotas, todas com
 * a mesma latência de vínculo.
 *
 * ⚠️ MEDIDO em 22/09: `RotaHierarquia` (acima) faz `return null` em voo. O
 * molde dela vale para o resto (mesmo hook, mesmo fail-closed, mesmo destino de
 * erro), mas NÃO para este ponto — a spec pede esqueleto e ele nasce aqui.
 * `RotaHierarquia` **não é alterada nesta fase**: é uma rota só, fora do
 * escopo desta tarefa, e uniformizá-la é candidata a dívida, não a efeito
 * colateral. **Divergência registrada.**
 *
 * A decisão em si mora em `decidirRotaPorModulo` (`lib/decidirRotaPorModulo.ts`)
 * — função pura, sem React, provada em Node (projeto `unit`); este componente
 * só lê o hook e desenha o que a função decidiu. Um guard, um lugar que decide.
 *
 * `exigeTambem` é o verbo de AÇÃO extra — hoje só `/empresa/perfil/suporte`, que
 * é a tela de configuração do Suporte e pede `gerir_suporte` além de ver a aba.
 */
function EsqueletoDeRota() {
  return (
    <div className="flex flex-col gap-4 p-6 lg:p-8" data-esqueleto-de-rota aria-hidden>
      <div className="h-7 w-48 animate-pulse rounded-glass-sm bg-surface-hover" />
      <div className="h-4 w-72 animate-pulse rounded-glass-sm bg-surface-hover" />
      <div className="h-40 w-full animate-pulse rounded-glass bg-surface-hover" />
    </div>
  );
}

function RotaPorModulo({
  modulo,
  exigeTambem,
  children,
}: {
  modulo: ModuloId;
  exigeTambem?: Permissao;
  children: ReactNode;
}) {
  const { vinculo, isPending, isError } = useMeuVinculo();
  const decisao = decidirRotaPorModulo(vinculo, isPending, isError, modulo, exigeTambem);

  if (decisao === 'esqueleto') return <EsqueletoDeRota />;
  if (decisao === 'redireciona') return <Navigate to={paths.empresaPainel} replace />;
  return <>{children}</>;
}

export const router = createBrowserRouter([
  { path: paths.login, element: <LoginPorModo /> },
  // Cadastro público da empresa (Recepção, T9b) — irmã de `/login`, fora do
  // namespace protegido `/empresa/*` (ver o comentário em `paths.ts`). Cria
  // SEMPRE uma conta `tipo_conta: 'trabalho'`, então o destino pós-cadastro é
  // fixo em `/empresa` independente de qual hostname serviu a página — ver o
  // cabeçalho de `CadastroEmpresaPage`.
  //
  // FILTRO DE MODO (achado B-I2a da revisão da T9b): ao contrário de `/login`
  // — que existe nas duas portas e só TROCA de componente —, esta rota não tem
  // contrapartida pessoal nenhuma. Servida em `gastoss-pi.vercel.app` ela
  // criava conta `trabalho` a partir da porta PESSOAL, e a marca de handoff
  // (`volt.onboarding`) nascia presa à origem errada: o cadastro terminava,
  // a pessoa confirmava o e-mail, e a marca ficava num `localStorage` que a
  // porta de empresa nunca lê.
  {
    path: paths.cadastroEmpresa,
    element: (
      <SoNaPortaDeEmpresa>
        <CadastroEmpresaPage />
      </SoNaPortaDeEmpresa>
    ),
  },
  // Preview de DEV: a Recepção (login/cadastro da empresa), sem auth/realtime.
  // Igual às outras rotas `/__preview/*`: `useModo()` resolve 'pessoal' em
  // `localhost` salvo `VITE_MODO=empresa` (achado da T9a) — por isso estas
  // rotas renderizam os componentes de empresa DIRETO, sem depender do modo.
  {
    path: paths.previewEmpresaLogin,
    element: <LoginEmpresaPage />,
    errorElement: <RouteErro />,
  },
  {
    path: paths.previewEmpresaCadastro,
    element: <CadastroEmpresaPage />,
    errorElement: <RouteErro />,
  },
  // Preview de DEV: a camada de primeiro acesso ("A primeira pessoa"), sem
  // sessão. Mesma regra de modo das duas acima — o componente entra DIRETO.
  // O wrapper com estado mora em `PreviewPrimeiraPessoa.tsx`; o cabeçalho de lá
  // explica por que ele não pode ser um componente declarado neste arquivo.
  {
    path: paths.previewEmpresaPrimeiraPessoa,
    element: <PreviewPrimeiraPessoa />,
    errorElement: <RouteErro />,
  },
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
  // Preview de DEV: a MESMA aba Metas, mas como um membro de empresa vê depois
  // de trocar o espaço ativo (Task 11, microprocesso 1.2) — os campos de
  // centro de custo/responsável só aparecem aqui, não em `previewMetas`.
  {
    path: paths.previewMetasEmpresa,
    element: (
      <PreviewShell ehPessoal={false}>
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
  // Preview de DEV: a MESMA aba Análises, mas como um membro de empresa vê
  // depois de trocar o espaço ativo (Task 12, microprocesso 2.4) — mesmo
  // padrão de `previewMetasEmpresa` (Task 11).
  {
    path: paths.previewAnalisesEmpresa,
    element: (
      <PreviewShell ehPessoal={false}>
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
  // Preview de DEV: casca do Volt Empresa (navegação lateral), sem auth/realtime.
  // Diferente das outras rotas de preview, `AppShellEmpresa` é ela mesma uma rota
  // pai com `<Outlet />` (como o `AppLayout`), não um wrapper que recebe children —
  // por isso a página entra como rota filha `index`, e não como children prop.
  //
  // Task 6: era o placeholder `<div>Painel</div>` — a SÉTIMA `<div>` que o
  // plano original não nomeava em nenhuma das 13 tasks (achado do controlador,
  // adendo da T6). Pertence a esta task porque é o preview do Painel — o que
  // a T6 constrói. Mesmo raciocínio do `ContextoEspacoAtivo.Provider` das
  // rotas de preview abaixo: `PainelPage` chama `useTransacoes` de verdade
  // (três vezes — saldo do mês, a pagar, a receber), então sem um ESPAÇO ATIVO
  // aqui ela ficaria com `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresa,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <PainelPage /> }],
  },
  // Preview de DEV: tela de Pessoas (Volt Empresa) com dados mock, sem auth/
  // realtime. Mesmo raciocínio do `previewEmpresa` acima — `HierarquiaPage`
  // (com `PessoasPage` como primeira aba) chama `useMembros`/`useEspacoAtivo`
  // de verdade, então sem um ESPAÇO ATIVO aqui ela ficaria com `espacoId: null`
  // (o padrão inerte de `espacoAtivoContexto.ts`) e nunca chegaria a mostrar
  // o botão de criar conta. Mesmo raciocínio do `PreviewShell` (ver o
  // arquivo), só que envolvendo `AppShellEmpresa` em vez do `AppShell` da
  // Maré — por isso não reaproveita o `PreviewShell` pronto.
  //
  // Mantida com este NOME (`previewEmpresaPessoas`, não renomeada para
  // "hierarquia") de propósito: `criar-funcionario*.spec.ts` navegam para cá
  // por nome, escritos antes da Task 7 — a reforma da aba não deveria exigir
  // que eles mudem. `previewEmpresaHierarquia`, logo abaixo, é a rota NOVA da
  // Task 7 (o brief pede a rota registrada "no padrão das outras"); as duas
  // hoje renderizam a MESMA árvore.
  {
    path: paths.previewEmpresaPessoas,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          // Mesmo id mock que `PreviewShell` usa — nunca chega ao Supabase de
          // verdade (estas rotas não têm sessão; quem responde é a
          // interceptação de rede dos testes).
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <HierarquiaPage /> }],
  },
  // Preview de DEV: a aba Hierarquia (Task 7) — três abas (Pessoas | Cargos |
  // Setores), sem auth/realtime. Mesma casca/mock que `previewEmpresaPessoas`
  // acima; existe como rota própria porque o brief da Task 7 pede a rota
  // registrada "no padrão das outras" (ver `hierarquia.spec.ts`).
  {
    path: paths.previewEmpresaHierarquia,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <HierarquiaPage /> }],
  },
  // Preview de DEV: a aba Lançamentos (Task 7), sem auth/realtime. Mesmo
  // raciocínio das rotas de preview acima — `LancamentosPage` chama
  // `useGastosData` de verdade (via os hooks reais de `lib/hooks`), então sem
  // um ESPAÇO ATIVO aqui ela ficaria com `espacoId: null` e nunca consultaria
  // nada.
  {
    path: paths.previewEmpresaLancamentos,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <LancamentosPage /> }],
  },
  // Preview de DEV: as três rotas ANTIGAS de A pagar/A receber/Conferência
  // (Task 3/4), agora apenas REDIRECTS. `TitulosPage`/`ConferenciaPage` foram
  // apagadas na Task 4, e a absorção de 16/09 (T23 da fase Contas) apagou
  // a página de Pendências — quem serve estes deep links é `ContasPage`, na sub-aba
  // certa do bloco 2 via `?aba=`. Mesmo padrão da árvore protegida abaixo.
  { path: paths.previewEmpresaPagar, element: <Navigate to={`${paths.previewEmpresaContas}?aba=pagar#${ANCORA_DOS_TITULOS}`} replace /> },
  {
    path: paths.previewEmpresaReceber,
    element: <Navigate to={`${paths.previewEmpresaContas}?aba=receber#${ANCORA_DOS_TITULOS}`} replace />,
  },
  {
    path: paths.previewEmpresaConferencia,
    element: <Navigate to={`${paths.previewEmpresaContas}?aba=conferir#${ANCORA_DOS_TITULOS}`} replace />,
  },
  // O par de preview do QUARTO redirect (ver a árvore protegida): repassa
  // `?aba=` e `?baixa=` em vez de fixar a aba.
  {
    path: paths.previewEmpresaPendencias,
    element: <RedirecionarPreservandoAba para={paths.previewEmpresaContas} abaPadrao="pagar" />,
  },
  // Preview de DEV: a página de Perfil (fase Perfil, 02/09), sem auth/realtime.
  // Mesmo raciocínio das rotas de preview acima.
  {
    path: paths.previewEmpresaPerfil,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <PerfilPage /> }],
  },
  // Preview de DEV: a aba Contas (Task 8), sem auth/realtime. Mesmo raciocínio
  // das rotas de preview acima — `ContasPage` chama `useContas`/`useTransacoes`
  // de verdade, então sem um ESPAÇO ATIVO aqui ela ficaria com `espacoId: null`
  // e nunca consultaria nada.
  {
    path: paths.previewEmpresaContas,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <ContasPage /> }],
  },
  // Preview de DEV: a aba DRE (Task 5), sem auth/realtime. Mesmo raciocínio
  // das rotas de preview acima — `DrePage` chama `useTransacoes`/`useCategorias`
  // de verdade, então sem um ESPAÇO ATIVO aqui ela ficaria com `espacoId: null`
  // e nunca consultaria nada.
  {
    path: paths.previewEmpresaDre,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <DrePage /> }],
  },
  // Preview de DEV: a aba Orçamento (Task 14), sem auth/realtime. Mesmo
  // raciocínio das rotas de preview acima — `OrcamentoPage` chama
  // `useTransacoes`/`useCategorias` de verdade, então sem um ESPAÇO ATIVO
  // aqui ela ficaria com `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaOrcamento,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <OrcamentoPage /> }],
  },
  // Preview de DEV: a aba Análises (Fase C, Task 3), sem auth/realtime. Mesmo
  // raciocínio das rotas de preview acima — `AnalisesEmpresaPage` chama
  // `useTransacoes`/`useOrcamentos`/`useSetores` diretos (nenhum hook
  // composto), então sem um ESPAÇO ATIVO aqui ela ficaria com
  // `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaAnalises,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <AnalisesEmpresaPage /> }],
  },
  // Preview de DEV: a aba Comercial (fase 1 de Comercial), sem auth/realtime.
  // Mesmo raciocínio das rotas de preview acima — `ComercialPage` chama
  // `useClientes`/`useOportunidades`/`useMembros` de verdade, então sem um
  // ESPAÇO ATIVO aqui ela ficaria com `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaComercial,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <ComercialPage /> }],
  },
  // Preview de DEV: a aba Vendas (fase 1 de Vendas), sem auth/realtime. Mesmo
  // raciocínio das rotas de preview acima — `VendasPage` chama `usePedidos`
  // de verdade, então sem um ESPAÇO ATIVO aqui ela ficaria com
  // `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaVendas,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <VendasPage /> }],
  },
  // Preview de DEV: a aba Contratos (fase 1 de Contratos), sem auth/realtime.
  // Mesmo raciocínio das rotas de preview acima — `ContratosPage` chama os
  // hooks reais de contratos, então sem um ESPAÇO ATIVO aqui ela ficaria com
  // `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaContratos,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <ContratosPage /> }],
  },
  // Preview de DEV: a aba Faturamento (fase Faturamento), sem auth/realtime.
  // Mesmo raciocínio das rotas de preview acima -- `FaturamentoPage` chama os
  // hooks reais de faturamento, então sem um ESPAÇO ATIVO aqui ela ficaria
  // com `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaFaturamento,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <FaturamentoPage /> }],
  },
  // Preview de DEV: a aba Suporte (fase Suporte), sem auth/realtime. Mesmo
  // raciocínio das rotas de preview acima -- `SuportePage` chama os hooks
  // reais de suporte, então sem um ESPAÇO ATIVO aqui ela ficaria com
  // `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaSuporte,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <SuportePage /> }],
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
      // Gate da troca obrigatória de senha (Task 8): tela focada, fora da casca
      // de navegação, atrás dos gates de MFA, porta e senha provisória — é para
      // ONDE esse último gate redireciona, não algo que se navegue por escolha.
      { path: paths.trocarSenha, element: <TrocarSenhaPage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <IndiceRaiz /> },
          { path: paths.gastos, element: <GastosPage /> },
          { path: paths.carteira, element: <CarteiraPage /> },
          { path: paths.investir, element: <InvestirPage /> },
          { path: paths.metas, element: <MetasPage /> },
          { path: paths.analises, element: <AnalisesPage /> },
          { path: paths.consultor, element: <ConsultorPage /> },
          { path: paths.ajustes, element: <AjustesPage /> },
        ],
      },
      // Volt Empresa (spec 2026-08-15): mesma guarda de sessão/MFA acima, casca
      // de navegação diferente. `empresaPessoas` (item "Hierarquia" da nav,
      // `AppShellEmpresa.tsx`) aponta para `HierarquiaPage` desde a Task 7 —
      // o casco de três abas (Pessoas | Cargos | Setores), com `PessoasPage`
      // como a primeira. Nenhuma rota nova nasceu para isso (decisão de
      // estrutura do brief da T7, achado G1) — as demais continuam
      // placeholders até as fases seguintes escreverem as telas.
      {
        element: <RequerModoEmpresa />,
        children: [
          { path: paths.empresaPainel, element: <PainelPage /> },
          { path: paths.empresaLancamentos, element: <LancamentosPage /> },
          // As três rotas ANTIGAS (A pagar/A receber/Conferência) viraram
          // REDIRECTS na Task 4 — `ContasPage` (abaixo) é quem serve o deep
          // link antigo, na sub-aba certa do bloco 2 via `?aba=`.
          // `TitulosPage`/`ConferenciaPage` foram apagadas na Task 4.
          { path: paths.empresaPagar, element: <Navigate to={`${paths.empresaContas}?aba=pagar#${ANCORA_DOS_TITULOS}`} replace /> },
          {
            path: paths.empresaReceber,
            element: <Navigate to={`${paths.empresaContas}?aba=receber#${ANCORA_DOS_TITULOS}`} replace />,
          },
          {
            path: paths.empresaConciliacao,
            element: <Navigate to={`${paths.empresaContas}?aba=conferir#${ANCORA_DOS_TITULOS}`} replace />,
          },
          // 🔴 O QUARTO destino. Os três de cima vieram da absorção de
          // `f0bfbec` (que apagou `ConferenciaPage`/`TitulosPage`); este vem
          // da absorção de 16/09, em que `ContasPage` virou a tela única do
          // Financeiro e a página de Pendências foi apagada. Ao contrário dos três,
          // `/empresa/pendencias` já carregava `?aba=` e `?baixa=`: um
          // `<Navigate>` de aba fixa mandaria o favorito de "Receber" para
          // "Pagar". `RedirecionarPreservandoAba` repassa a busca inteira.
          // Quem muda o destino de novo edita `DESTINO_DOS_DEEP_LINKS` em
          // `rede-da-absorcao.spec.ts` e vê, em 2 segundos, se esqueceu algum.
          {
            path: paths.empresaPendencias,
            element: <RedirecionarPreservandoAba para={paths.empresaContas} abaPadrao="pagar" />,
          },
          // Contas — a tela ÚNICA do Financeiro (fase Contas, 12.1–12.5).
          // Fase Hierarquia (22/09): as doze rotas abaixo, marcadas com
          // `RotaPorModulo`, passam a exigir o verbo `ver_<modulo>` do
          // vínculo — a metade "rota" da mesma régua que `itensParaNav` já
          // aplica na barra (Task 8). Os quatro redirects de deep link antigo
          // acima, o Painel, Lançamentos, Perfil e a Hierarquia FICAM SEM
          // guarda de propósito (ver o docblock de `RotaPorModulo`).
          { path: paths.empresaContas, element: <RotaPorModulo modulo="contas"><ContasPage /></RotaPorModulo> },
          // Comercial (fase 1 de Comercial, 03/09) — a 10ª aba: carteira de
          // clientes e funil de oportunidades, o setor 4 do mapa.
          {
            path: paths.empresaComercial,
            element: <RotaPorModulo modulo="comercial"><ComercialPage /></RotaPorModulo>,
          },
          // Vendas (fase 1 de Vendas, 04/09) — a 11ª aba: pedido de venda com
          // itens, desconto sob alçada e conta a receber por parcela, o setor
          // 5 do mapa.
          { path: paths.empresaVendas, element: <RotaPorModulo modulo="vendas"><VendasPage /></RotaPorModulo> },
          // Contratos (fase 1 de Contratos) — a 12ª aba: lista de contratos com
          // recorte em andamento/encerrados e selos derivados, o setor 6 do mapa.
          {
            path: paths.empresaContratos,
            element: <RotaPorModulo modulo="contratos"><ContratosPage /></RotaPorModulo>,
          },
          // Faturamento (fase Faturamento) -- a 13ª aba: apuração do período
          // por vencimento, agrupada por cliente, com o diálogo de emissão
          // que traz a prévia antes de confirmar, o setor 10 do mapa.
          {
            path: paths.empresaFaturamento,
            element: <RotaPorModulo modulo="faturamento"><FaturamentoPage /></RotaPorModulo>,
          },
          // Suporte (fase Suporte) — a 14ª aba: a fila de chamados, com os
          // dois relógios de SLA por linha, o setor 8 do mapa.
          { path: paths.empresaSuporte, element: <RotaPorModulo modulo="suporte"><SuportePage /></RotaPorModulo> },
          { path: paths.empresaDre, element: <RotaPorModulo modulo="dre_analises"><DrePage /></RotaPorModulo> },
          // Análises (Task 16) — janela de tendência (3/6/12 meses), entre
          // DRE e Orçamento (apurar → analisar → planejar na navegação).
          {
            path: paths.empresaAnalises,
            element: <RotaPorModulo modulo="dre_analises"><AnalisesEmpresaPage /></RotaPorModulo>,
          },
          {
            path: paths.empresaOrcamento,
            element: <RotaPorModulo modulo="orcamento"><OrcamentoPage /></RotaPorModulo>,
          },
          // Consultor (Task 18): a MESMA `ConsultorPage` do app pessoal — nenhuma
          // tela nova. Ela já é ciente de espaço (`useConsultor` chama
          // `useEspacoAtivo()` e manda `espaco_id` no corpo da chamada à Edge
          // Function `consultor-ia`, que exige o campo desde a 0024). Cobre os
          // microprocessos `1.5` (análise de resultado mensal) e `2.5` (forecast
          // e previsibilidade) do `docs/MAPA-DE-PROCESSOS.md` (Ruling 15) —
          // substitui o placeholder `EstadoEmConstrucao` que a Task 12 pôs aqui.
          {
            path: paths.empresaConsultor,
            element: (
              <RotaPorModulo modulo="consultor">
                <ConsultorPage naCascaDeEmpresa />
              </RotaPorModulo>
            ),
          },
          { path: paths.empresaPessoas, element: <RotaHierarquia /> },
          // Perfil (fase Perfil, 02/09) — a pessoa olhando para si; chega
          // pelo menu do avatar, não pela nav.
          { path: paths.empresaPerfil, element: <PerfilPage /> },
          // Fiscal (fase Fiscal, microprocesso 11.1, T10) — sub-rota de
          // Perfil, alcançada por um cartão em `/empresa/perfil`, NÃO pela
          // nav: parametrização fiscal é ato do contador, não rotina diária.
          { path: paths.empresaPerfilFiscal, element: <RotaPorModulo modulo="fiscal"><FiscalPage /></RotaPorModulo> },
          // Suporte (fase Suporte, microprocesso 8.2, T9) — sub-rota de Perfil, molde de Fiscal.
          {
            path: paths.empresaPerfilSuporte,
            element: (
              <RotaPorModulo modulo="suporte" exigeTambem="gerir_suporte">
                <SuporteConfigPage />
              </RotaPorModulo>
            ),
          },
        ],
      },
    ],
  },
  { path: '*', element: <IndiceRaiz /> },
]);
