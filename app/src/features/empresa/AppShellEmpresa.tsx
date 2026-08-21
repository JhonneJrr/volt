import { Suspense, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, BarChart3,
  Building2, CloudOff, MessageSquare, PieChart, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';
import { RouteFallback } from '../../routes/RouteFallback';
import { useEspacoAtivo, useEspacos } from '../../lib/espacoAtivoContexto';
import { Button } from '../../components/ui';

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
 * A casca de "estado" desta seção — ícone num círculo suave, título curto,
 * uma frase de explicação. Mesmo vocabulário visual de `RouteErro.tsx`
 * (`routes/RouteErro.tsx`): as duas telas descrevem "algo não está como
 * deveria" na mesma família de produto, então usam a MESMA gramática —
 * círculo `bg-accent-soft`/`text-accent-strong`, não vermelho. Nenhuma das
 * duas é uma falha do usuário nem uma emergência; é sempre um estado que se
 * resolve (recarregando, ou falando com alguém), e o tom visual não deveria
 * soar mais alarmante do que isso.
 *
 * Passou pela revisão estética da T9b (pedida explicitamente no brief):
 * antes desta task, `EstadoSemEmpresa` era só um parágrafo cinza sem âncora
 * nenhuma — a tela mais "sem rosto" do app inteiro, justo numa seção cujo
 * elemento memorável (o painel índigo da Recepção) fica a um clique dali.
 * `EstadoErroEspaco` recebeu o MESMO tratamento por consistência: são
 * irmãs — deixar uma com ícone e a outra sem teria parecido acidente, não
 * decisão.
 */
function EstadoDaSecao({
  Icone,
  titulo,
  children,
  acao,
}: {
  Icone: typeof Building2;
  titulo: string;
  children: string;
  acao?: { rotulo: string; aoClicar: () => void };
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
        <span
          aria-hidden
          className="flex size-14 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
        >
          <Icone size={26} />
        </span>
        <div>
          <p className="text-base font-semibold text-text-primary">{titulo}</p>
          <p className="mt-1 text-sm text-text-secondary">{children}</p>
        </div>
        {acao && (
          <Button type="button" size="sm" variant="secondary" onClick={acao.aoClicar}>
            {acao.rotulo}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Estado próprio (Task 9a, item 2) para quem chega em `/empresa/*` sem ser
 * membro de espaço nenhum não-pessoal — em vez de deixar `PessoasPage` mandar
 * o espaço PESSOAL para a Edge Function e voltar um 403 que acusa o admin de
 * "não ser dono daquele espaço" (achado da auditoria 2026-08-19, Grupo 4).
 * Estado real hoje: um admin recém-removido do próprio espaço pela função
 * "remover funcionário" (0029, "HONESTIDADE SOBRE O ALCANCE") fica com zero
 * vínculos e cai aqui. Sem botão de ação: não há nada que ESTA pessoa possa
 * clicar para resolver — o mecanismo real é outra pessoa dar acesso a ela.
 */
function EstadoSemEmpresa() {
  return (
    <EstadoDaSecao Icone={Building2} titulo="Sem empresa vinculada">
      Sua conta não está vinculada a nenhuma empresa no momento. Fale com quem administra o
      espaço para receber acesso de novo.
    </EstadoDaSecao>
  );
}

/**
 * Achado I1 da revisão da T9a: a consulta de `espacos` pode FALHAR (rede,
 * timeout) — e isso não é a mesma coisa que "confirmei que não há empresa".
 * Tratar os dois igual (`EstadoSemEmpresa`) afirmaria algo que o app não sabe.
 * Também não pode cair no ramo antigo de "espacos === undefined" que
 * devolvia `espacoResolvido = true` por vacuidade e deixava `PessoasPage`
 * herdar o espaço PESSOAL do provider — exatamente o 403 que o item 2 existe
 * para matar.
 *
 * Ao contrário de `EstadoSemEmpresa`, ESTE tem um mecanismo real de
 * recuperação (a rede pode voltar a funcionar), então ganha um botão que
 * chama `refetch()` de verdade — não é promessa vazia, é o mesmo padrão que
 * `TrocarSenhaPage` já usa para o estado análogo ("Não foi possível
 * verificar sua conta" → "Tentar de novo").
 */
function EstadoErroEspaco({ aoTentarDeNovo }: { aoTentarDeNovo: () => void }) {
  return (
    <EstadoDaSecao
      Icone={CloudOff}
      titulo="Não foi possível confirmar sua empresa"
      acao={{ rotulo: 'Tentar de novo', aoClicar: aoTentarDeNovo }}
    >
      Isso costuma ser instabilidade momentânea de rede.
    </EstadoDaSecao>
  );
}

export function AppShellEmpresa() {
  const { espacoId, setEspacoId } = useEspacoAtivo();
  const { data: espacos, isLoading: carregandoEspacos, isError: erroEspacos, refetch: refazerEspacos } = useEspacos();

  // O espaço ativo desta casca é SEMPRE o de EMPRESA — nunca o default pessoal
  // do provider (`espacoAtivo.tsx`, `espacoId = valido ? escolhido : usuarioId`).
  // Achado da auditoria (Grupo 4): sem isto, `PessoasPage` herdava o espaço
  // PESSOAL e a Edge Function `criar-funcionario` respondia 403 dizendo que o
  // chamador não era dono — verdade, mas mentira de contexto para quem É o
  // admin da empresa.
  //
  // N1 (revisão): um REFETCH que falha não é a mesma coisa que "nunca teve
  // dado nenhum". O React Query mantém o último `data` bom quando um
  // refetch em segundo plano falha (`status: 'error'` COM `data` intacta) —
  // mesmo padrão que `ProtectedRoute.tsx:206-210` já documenta para
  // `perfilAcesso`, e o gatilho aqui não é hipotético:
  // `useOnboarding.ts:74` dispara `refetchQueries(['espacos','meus'])` logo
  // depois de criar uma empresa. Sem esta distinção, esse refetch falhando
  // apagava um app de EMPRESA que já estava funcionando (nav + Outlet)
  // trocando por "não foi possível confirmar" — pior que o defeito original
  // do item 2. `erroEspacos` sozinho por isso NUNCA decide nada aqui; só
  // `erroSemDadoBom` (erro E sem NENHUM dado para cair de volta) decide.
  const erroSemDadoBom = erroEspacos && espacos === undefined;

  // TRÊS estados que `espacos === undefined` sozinho confundia (achado I1 da
  // revisão): CARREGANDO (sessão real, consulta em voo — `isLoading`), SEM
  // SESSÃO (rotas `/__preview/empresa*`: `useEspacos` fica `enabled: false`
  // PARA SEMPRE, então nunca carrega e nunca erra) e FALHOU SEM DADO BOM
  // (sessão real, `erroSemDadoBom`). Confundir "falhou" com "sem sessão"
  // reabria o item 2 por vacuidade — ver `EstadoErroEspaco` acima. `semSessao`
  // é o único dos três em que o valor de `espacoId` já veio do
  // `ContextoEspacoAtivo.Provider` que a PRÓPRIA rota de preview monta (ver
  // `routes/router.tsx`) — esta casca não deve pisar nele.
  const semSessao = !carregandoEspacos && !erroSemDadoBom && espacos === undefined;
  const empresaDoUsuario = espacos?.find((e) => !e.pessoal) ?? null;

  useEffect(() => {
    if (semSessao || carregandoEspacos || erroSemDadoBom || empresaDoUsuario === null) return;
    if (espacoId !== empresaDoUsuario.id) setEspacoId(empresaDoUsuario.id);
  }, [semSessao, carregandoEspacos, erroSemDadoBom, empresaDoUsuario, espacoId, setEspacoId]);

  // Conteúdo do `<main>`: cadeia sequencial e mutuamente exclusiva — cada
  // ramo já elimina os anteriores, então a ordem AQUI é a prioridade real.
  // Repare que `erroSemDadoBom` (não `erroEspacos`) é quem decide o ramo de
  // erro — um refetch falho com dado bom em cache cai direto no ramo do
  // `Outlet`, como se o erro não tivesse acontecido (que é a verdade: a
  // TELA continua correta, só a atualização em segundo plano não chegou).
  const conteudo = semSessao ? (
    <Outlet />
  ) : carregandoEspacos ? null : erroSemDadoBom ? (
    <EstadoErroEspaco aoTentarDeNovo={() => void refazerEspacos()} />
  ) : empresaDoUsuario === null ? (
    <EstadoSemEmpresa />
  ) : espacoId === empresaDoUsuario.id ? (
    <Outlet />
  ) : null; // efeito acima ainda vai corrigir `espacoId` — mais um render chega no ramo de cima.

  // M3 (revisão da T9a): nos dois estados que não são "app funcionando", a
  // navegação lateral ficaria com 7 links levando TODOS à mesma mensagem —
  // lê como o app inteiro quebrado, não como problema de conta. Suprimida
  // só aí; durante o carregamento breve ela continua (evita flicker no
  // caminho feliz, que é o caso comum).
  const semNavegacao = !semSessao && !carregandoEspacos && (erroSemDadoBom || empresaDoUsuario === null);

  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      {!semNavegacao && (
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
      )}
      <main className="min-w-0 flex-1 bg-canvas">
        {/* Suspense próprio — mesmo padrão de `AppLayout` (app pessoal): as
            telas desta seção passaram a ter página `lazy()` de verdade
            (`PessoasPage`, achado da revisão da T7 — Importante 3, o pacote
            principal não pode carregar a tela de empresa para quem nunca
            visita `/empresa/*`), então o `<Outlet />` precisa de um limite de
            Suspense acima dele. Cobre as duas rotas que renderizam esta
            casca (a protegida e a `__preview`), num lugar só. */}
        <Suspense fallback={<RouteFallback />}>{conteudo}</Suspense>
      </main>
    </div>
  );
}
