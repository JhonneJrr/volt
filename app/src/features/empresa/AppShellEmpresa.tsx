import { Suspense, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, BarChart3,
  MessageSquare, PieChart, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';
import { RouteFallback } from '../../routes/RouteFallback';
import { useEspacoAtivo, useEspacos } from '../../lib/espacoAtivoContexto';

/**
 * Casca do Volt Empresa — desktop primeiro (spec D10).
 *
 * Por que não reaproveita o `AppShell` do app pessoal: aquele é a MARÉ, com
 * barra INFERIOR de 5 abas e metáfora de reservatório, desenhada no celular.
 * Aqui é trabalho de mesa — navegação LATERAL (sem o teto de 6 abas que a barra
 * inferior impõe), tabela em vez de cartão, densidade em vez de gesto.
 *
 * Abaixo do breakpoint `lg:` do Tailwind (1024px — não há override de `screens`
 * neste projeto) a lateral vira faixa horizontal rolável: o celular continua
 * servindo para lançar, que é onde o Volt ganha dos concorrentes.
 */
const ITENS = [
  { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart },
  { para: paths.empresaPagar,       rotulo: 'A pagar',     Icone: ArrowDownCircle },
  { para: paths.empresaReceber,     rotulo: 'A receber',   Icone: ArrowUpCircle },
  { para: paths.empresaConciliacao, rotulo: 'Conciliação', Icone: ArrowLeftRight },
  { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3 },
  { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare },
  { para: paths.empresaPessoas,     rotulo: 'Hierarquia',  Icone: Users },
] as const;

/**
 * Estado de erro próprio (Task 9a, item 2) para quem chega em `/empresa/*` sem
 * ser membro de espaço nenhum não-pessoal — em vez de deixar `PessoasPage`
 * mandar o espaço PESSOAL para a Edge Function e voltar um 403 que acusa o
 * admin de "não ser dono daquele espaço" (achado da auditoria 2026-08-19,
 * Grupo 4). Estado real hoje: um admin recém-removido do próprio espaço pela
 * função "remover funcionário" (0029, "HONESTIDADE SOBRE O ALCANCE") fica com
 * zero vínculos e cai aqui.
 */
function EstadoSemEmpresa() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <p role="alert" className="max-w-sm text-center text-sm text-text-secondary">
        Sua conta não está vinculada a nenhuma empresa no momento. Fale com quem administra o
        espaço para receber acesso de novo.
      </p>
    </div>
  );
}

export function AppShellEmpresa() {
  const { espacoId, setEspacoId } = useEspacoAtivo();
  const { data: espacos } = useEspacos();

  // O espaço ativo desta casca é SEMPRE o de EMPRESA — nunca o default pessoal
  // do provider (`espacoAtivo.tsx`, `espacoId = valido ? escolhido : usuarioId`).
  // Achado da auditoria (Grupo 4): sem isto, `PessoasPage` herdava o espaço
  // PESSOAL e a Edge Function `criar-funcionario` respondia 403 dizendo que o
  // chamador não era dono — verdade, mas mentira de contexto para quem É o
  // admin da empresa.
  //
  // `espacos === undefined` cobre DOIS casos ao mesmo tempo, de propósito: a
  // lista ainda está carregando (sessão real) OU não há sessão nenhuma — que é
  // exatamente o caso das rotas `/__preview/empresa*` (sem auth, `useEspacos`
  // fica `enabled: false` para sempre). Nesse segundo caso o valor de
  // `espacoId` já veio do `ContextoEspacoAtivo.Provider` que a PRÓPRIA rota de
  // preview monta (ver `routes/router.tsx`) — esta casca não deve pisar nele.
  const empresaDoUsuario = espacos?.find((e) => !e.pessoal) ?? null;
  const espacoResolvido =
    espacos === undefined || (empresaDoUsuario !== null && espacoId === empresaDoUsuario.id);

  useEffect(() => {
    if (espacos === undefined || empresaDoUsuario === null) return;
    if (espacoId !== empresaDoUsuario.id) setEspacoId(empresaDoUsuario.id);
  }, [espacos, empresaDoUsuario, espacoId, setEspacoId]);

  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <nav
        data-nav-empresa
        aria-label="Navegação principal"
        className="flex shrink-0 gap-1 overflow-x-auto bg-[#151230] p-2 text-[#cfd2e6] lg:w-[196px] lg:flex-col lg:overflow-visible lg:p-4"
      >
        <div className="hidden px-2 pb-4 text-[15px] font-extrabold tracking-[0.13em] text-white lg:block">
          VOLT
        </div>
        {ITENS.map(({ para, rotulo, Icone }) => (
          <NavLink
            key={para}
            to={para}
            // Só o Painel precisa de `end`: `/empresa` é PREFIXO de toda outra
            // rota da seção (`/empresa/pagar`, `/empresa/dre`...), então sem
            // isto o NavLink do Painel ficaria "ativo" em qualquer aba —
            // dois itens com `aria-current` ao mesmo tempo. As demais rotas
            // são folhas que não prefixam nenhuma irmã, então não precisam.
            end={para === paths.empresaPainel}
            className={({ isActive }) =>
              [
                'flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a79cff]',
                // A régua vertical roxa do mockup (`.hq-nav.on` em aba-hierarquia.html):
                // `box-shadow: inset 3px 0 0 #a79cff`. É o único lugar onde o
                // violeta do Volt aparece nesta casca — não é decoração opcional.
                isActive
                  ? 'bg-[#a79cff]/16 font-semibold text-white shadow-[inset_3px_0_0_#a79cff]'
                  : 'hover:bg-white/5',
              ].join(' ')
            }
          >
            <Icone size={16} aria-hidden />
            {rotulo}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1 bg-canvas">
        {/* Suspense próprio — mesmo padrão de `AppLayout` (app pessoal): as
            telas desta seção passaram a ter página `lazy()` de verdade
            (`PessoasPage`, achado da revisão da T7 — Importante 3, o pacote
            principal não pode carregar a tela de empresa para quem nunca
            visita `/empresa/*`), então o `<Outlet />` precisa de um limite de
            Suspense acima dele. Cobre as duas rotas que renderizam esta
            casca (a protegida e a `__preview`), num lugar só. */}
        <Suspense fallback={<RouteFallback />}>
          {espacos !== undefined && empresaDoUsuario === null ? (
            <EstadoSemEmpresa />
          ) : espacoResolvido ? (
            <Outlet />
          ) : null}
        </Suspense>
      </main>
    </div>
  );
}
