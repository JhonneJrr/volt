import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2, CloudOff, Hourglass, Landmark, LineChart, MessageSquare, PieChart, Receipt, Scale, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';
import { RouteFallback } from '../../routes/RouteFallback';
import { useEspacoAtivo, useEspacos } from '../../lib/espacoAtivoContexto';
import { useCadastroPendente, useEspacosOndeGerencio, usePerfilAcesso, useSessao } from '../../lib/hooks';
import {
  decidirPrimeiraPessoa,
  lerMarcaPrimeiraPessoa,
  limparPrimeiraPessoa,
} from '../../lib/primeiraPessoa';
import { Button } from '../../components/ui';
import { PrimeiraPessoa } from './components/PrimeiraPessoa';
import { ProvedorMesAtivo } from './MesAtivoEmpresa';
import { TopbarEmpresa } from './components/TopbarEmpresa';
import { ToggleTemaEmpresa } from './components/ToggleTemaEmpresa';
import { PaletaComandos } from './components/PaletaComandos';
import type { ButtonSize, ButtonVariant } from '../../components/ui';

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
 *
 * 9 itens desde a Task 16 (Análises) — eram 8 desde a Task 8 (Contas), 7
 * desde a Task 4 (antes disso 9, Task 14 havia somado Orçamento).
 * "A pagar", "A receber" e "Conferência" eram o MESMO componente
 * (`TitulosPage`, parametrizado por `tipo`) mais uma quase-cópia
 * (`ConferenciaPage`): a Task 3 fundiu as três em `PendenciasPage`, com
 * sub-abas (Pagar | Receber | Conferir); esta task troca os três itens de
 * nav por um só, "Pendências", entre Lançamentos e DRE — a mesma posição das
 * três que ele substitui, a mais próxima de Lançamentos (quem alimenta as
 * pendências) e antes do resultado (DRE) que elas ainda não entraram.
 */
/**
 * ── "Hierarquia" é o 7º item SE ELA governar alguma coisa (Task 10) ─────────
 * Achado A3 da auditoria: um funcionário comum (sem `gerir_pessoas`) via o
 * link, chegava à tela e não tinha nada útil para fazer lá — a própria linha
 * dele na tabela de Pessoas, ponto. Decisão do dono (spec §3g): esconder a
 * aba inteira para quem não é dono nem tem o verbo, não só recortar o
 * conteúdo dela. Virou função — `podeGerirPessoas` é o veredito da RPC
 * `espacos_onde_posso` (migration 0032), lido por `useEspacosOndeGerencio()`
 * — NUNCA uma reimplementação da regra aqui; este arquivo só decide se o
 * ÍTEM aparece, não quem pode o quê.
 */
function itensParaNav(podeGerirPessoas: boolean) {
  const itens = [
    { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart },
    { para: paths.empresaLancamentos, rotulo: 'Lançamentos', Icone: Receipt },
    { para: paths.empresaPendencias,  rotulo: 'Pendências',  Icone: Hourglass },
    { para: paths.empresaContas,      rotulo: 'Contas',      Icone: Landmark },
    { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3 },
    { para: paths.empresaAnalises,    rotulo: 'Análises',    Icone: LineChart },
    { para: paths.empresaOrcamento,   rotulo: 'Orçamento',   Icone: Scale },
    { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare },
  ];
  return podeGerirPessoas
    ? [...itens, { para: paths.empresaPessoas, rotulo: 'Hierarquia', Icone: Users }]
    : itens;
}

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
  /**
   * `variante`/`tamanho` existem por causa de UMA distinção real, não por
   * configurabilidade: em `EstadoErroEspaco` o botão é uma SEGUNDA chance
   * ("Tentar de novo") e deve ser discreto; em `EstadoEmpresaPorCriar` ele é a
   * única porta do cômodo, e a tela inteira existe para ser clicada. O padrão
   * continua sendo o discreto — quem quiser o primário pede.
   */
  acao?: { rotulo: string; aoClicar: () => void; variante?: ButtonVariant; tamanho?: ButtonSize };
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
          <Button
            type="button"
            size={acao.tamanho ?? 'sm'}
            variant={acao.variante ?? 'secondary'}
            onClick={acao.aoClicar}
          >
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
 *
 * QUEM CAI AQUI, hoje, com espaço pessoal AINDA na lista: alguém que entrou
 * pela porta pessoal, abriu uma empresa (e foi promovido a 'trabalho' pela
 * 0033) e depois foi removido dela pela função "remover funcionário" (0029,
 * "HONESTIDADE SOBRE O ALCANCE"). Sem botão de ação, e isso é decisão: a
 * empresa dessa pessoa EXISTE, com o CNPJ já tomado no índice único — abrir
 * outra não devolveria o acesso a nada, só fragmentaria o caixa dela. O
 * mecanismo real é mesmo outra pessoa dar acesso de volta.
 *
 * Quem cai aqui com ZERO espaços é outra população, e ganha saída — ver
 * `EstadoEmpresaPorCriar` logo abaixo.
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
 * O BECO SEM SAÍDA DO ADMIN MASTER (achado B-I2b da revisão da T9b).
 *
 * ── O encadeamento que fecha a saída ────────────────────────────────────────
 * A Recepção (`CadastroEmpresaPage`) faz `signUp` com `tipo_conta: 'trabalho'`
 * e, quando a confirmação de e-mail está ativa (o caso de produção), não tem
 * `auth.uid()` para criar a empresa na hora: ela grava a marca
 * `volt.onboarding` e manda confirmar o e-mail. Só que a marca vale 24h e é
 * presa à ORIGEM que a gravou, e o link de confirmação do Supabase aterrissa
 * SEMPRE em `gastoss-pi.vercel.app` (`DEPLOY.md`: o Site URL é fixo, e
 * `useAuth.ts` não passa `emailRedirectTo`). Confirmar no celular, deixar
 * passar um dia, ou simplesmente clicar no link e voltar pela outra porta já
 * basta para a marca não ser lida. Conta 'trabalho' não tem espaço pessoal
 * (0026), então a porta pessoal a expulsa — e ela chega aqui.
 *
 * Antes da T9b isso não existia: quem perdia a marca continuava conta
 * 'pessoal', entrava normalmente e abria a empresa por Ajustes
 * (`CriarEmpresaDialog`) — que é casca PESSOAL, inalcançável para ela agora.
 *
 * ── Por que a saída é um LINK para o onboarding, e não um formulário novo ───
 * Já existem dois caminhos de criação de empresa nesta base
 * (`OnboardingPage` no ramo 'criar-empresa' e `CriarEmpresaDialog` em
 * Ajustes), e ambos terminam na MESMA RPC `criar_espaco_empresa` (0029). Um
 * terceiro formulário aqui seria uma terceira cópia das mesmas validações de
 * CNPJ para divergir depois. E entre os dois existentes, o onboarding é o
 * único correto para esta pessoa: além da empresa ela ainda não tem CPF nem
 * nome gravados (o passo 2 da Recepção coletou os dois, mas sem sessão nada
 * foi enviado — só o `signUp` saiu). `OnboardingPage?caminho=criar-empresa` é
 * literalmente a tela que o handoff perdido apontava; este botão só reabre a
 * porta dela à mão.
 *
 * ── Por que só para conta 'trabalho' com ZERO espaços ───────────────────────
 * É a assinatura de uma conta NASCIDA 'trabalho' (0026 não semeia espaço
 * pessoal para ela) que não é membro de empresa nenhuma. Quem tem o espaço
 * pessoal na lista chegou pela porta pessoal e cai no `EstadoSemEmpresa`
 * acima, sem botão, de propósito.
 *
 * ⚠️ O que esta condição AINDA pega junto: um funcionário criado por
 * `criar-funcionario` (também nasce 'trabalho', também sem espaço pessoal) e
 * depois removido da empresa. Para ele, "abrir sua empresa" não é a
 * recuperação certa — mas a RPC aceita, então o clique não mente nem quebra:
 * ele ganharia um espaço próprio em vez do acesso de volta. Distinguir os dois
 * exigiria um sinal que o cliente não tem hoje (a conta nunca guarda "por qual
 * porta nasci"); fica registrado aqui em vez de ser resolvido por chute.
 */
function EstadoEmpresaPorCriar({ aoContinuar, erro }: { aoContinuar: () => void; erro?: string | null }) {
  return (
    <EstadoDaSecao
      Icone={Building2}
      titulo={erro === null || erro === undefined ? 'Falta criar sua empresa' : 'Não deu para criar sua empresa'}
      // Primário e `lg` (48px, acima do piso de 44px desta fase): aqui o botão
      // não é uma segunda chance, é a única coisa a fazer na tela.
      //
      // O rótulo NÃO é "Criar empresa" de propósito: o clique abre o
      // formulário, quem cria é o botão de lá. Prometer no rótulo o que o
      // clique não faz é o defeito reincidente deste projeto (ver
      // `texto-que-promete-o-que-nao-existe`).
      acao={{ rotulo: 'Continuar o cadastro', aoClicar: aoContinuar, variante: 'primary', tamanho: 'lg' }}
    >
      {/* Quando a conclusão automática falha, a pessoa precisa saber O QUE
          falhou — "continue o cadastro" sozinho faria ela repetir o mesmo
          caminho e bater no mesmo muro (CNPJ já usado, teto de contas). */}
      {erro === null || erro === undefined
        ? 'Sua conta de administrador está pronta, mas a empresa ainda não foi criada. Continue o cadastro com o CNPJ e seus dados.'
        : `${erro} Você pode revisar os dados e tentar de novo.`}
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
  const navigate = useNavigate();
  const { data: espacos, isLoading: carregandoEspacos, isError: erroEspacos, refetch: refazerEspacos } = useEspacos();
  // Só serve para escolher ENTRE os dois estados de "sem empresa" (ver
  // `EstadoEmpresaPorCriar`). Não custa consulta nova: o `ProtectedRoute` já
  // leu `perfis` antes de esta casca montar, e o React Query compartilha o
  // cache pela `queryKey`. Nas rotas `/__preview/empresa*` (sem sessão) o hook
  // fica `enabled: false` e `tipoConta` nunca vira 'trabalho' — o ramo
  // `semSessao` abaixo já sai antes disso, de qualquer forma.
  const { data: perfilAcesso } = usePerfilAcesso();

  // O nome de quem acabou de virar administrador — só a INICIAL dele é usada,
  // no assento do painel índigo da cerimônia de primeiro acesso.
  //
  // Vem do `user_metadata` da sessão (o `options.data` do `signUp`, que a
  // Recepção passou a carregar — ver `lib/cadastroEmpresa.ts`), e NÃO de
  // `perfis`: `PerfilAcesso` carrega só as duas colunas do gate da porta, e
  // pedir uma terceira ali faria TODA rota protegida do app pagar uma coluna a
  // mais por um dado que só esta camada usa.
  //
  // Esse canal é escrito pelo CLIENTE, então ele decide DESENHO, nunca
  // permissão. Ausente (conta criada antes desta mudança), tipo errado ou só
  // espaço em branco vira `null` — e o componente mostra um ponto no lugar da
  // inicial, em vez de inventar uma letra.
  const { data: sessao } = useSessao();
  const nomeBruto: unknown = sessao?.user.user_metadata?.nome;
  const nomeDaSessao =
    typeof nomeBruto === 'string' && nomeBruto.trim() !== '' ? nomeBruto : null;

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

  // ── Task 10: "Hierarquia" só existe na nav para quem PODE gerir pessoas ────
  // `espacos_onde_posso('gerir_pessoas')` (migration 0032) — dono OU o verbo,
  // decidido pelo BANCO; este componente só lê o veredito, nunca reimplementa
  // a regra. `podeGerirPessoas` é TAMBÉM o que a guarda de rota
  // `RotaHierarquia` (`router.tsx`) consulta — mesmo hook, mesma chave de
  // cache, então os dois nunca podem discordar sobre a mesma pessoa/espaço.
  //
  // Rotas `/__preview/empresa*` (`semSessao`) continuam mostrando os 8 itens:
  // a RPC nunca sai sem sessão (`enabled: false` no hook), e recortar a nav
  // de uma tela de DEV sem permissão nenhuma para consultar quebraria toda a
  // suíte de preview que já existia antes desta task, sem nenhum ganho real
  // (não há usuário de verdade ali para proteger).
  const { data: espacosGerencio, isLoading: carregandoGerencio, refetch: refazerGerencio } = useEspacosOndeGerencio();
  const podeGerirPessoas =
    semSessao || (empresaDoUsuario !== null && (espacosGerencio?.includes(empresaDoUsuario.id) ?? false));

  // A RPC acima só importa quando HÁ uma empresa resolvida para perguntar
  // "posso gerir pessoas AQUI" — em qualquer outro ramo (sem sessão, erro,
  // sem empresa) a nav já está suprimida ou é a de preview, por outro motivo.
  const aindaResolvendoNav = empresaDoUsuario !== null && carregandoGerencio;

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
  //
  // O ramo "sem empresa" se parte em DOIS (achado B-I2b da revisão da T9b) —
  // ver o cabeçalho de `EstadoEmpresaPorCriar` para a diferença entre as duas
  // populações. `espacos?.length === 0` aqui é leitura CONFIRMADA: os ramos de
  // carregando / sem sessão / erro sem dado bom já saíram acima.
  const empresaPorCriar = perfilAcesso?.tipoConta === 'trabalho' && espacos?.length === 0;

  // O caminho AUTOMÁTICO (2026-08-21, a pedido do dono depois de testar): se a
  // Recepção carregou os dados no `user_metadata`, a empresa nasce aqui, sem
  // pedir nada de novo. `EstadoEmpresaPorCriar` deixa de ser o caminho normal e
  // vira a REDE — para quem se cadastrou antes desta mudança, para metadado
  // incompleto, e para RPC que recusou.
  // `refazerGerencio` junto (Task 10): a empresa que acaba de nascer aqui faz
  // do criador o DONO dela, e `espacos_onde_posso` só reflete isso na
  // PRÓXIMA chamada — sem refazer, a resposta velha (`[]`, de antes de haver
  // qualquer espaço) ficaria em cache e a nav nasceria sem "Hierarquia" para
  // quem acabou de criar a própria empresa.
  const { estado: estadoCadastro, erro: erroCadastro } = useCadastroPendente(empresaPorCriar === true, () => {
    void refazerEspacos();
    void refazerGerencio();
  });

  // ── A cerimônia de primeiro acesso ────────────────────────────────────────
  //
  // A marca é lida UMA vez por espaço, não a cada render: `decidirPrimeiraPessoa`
  // consulta o relógio, e reavaliar sempre faria a camada desaparecer sozinha
  // aos 10 minutos com a pessoa olhando para ela. Depois de aberta, quem fecha
  // é a pessoa.
  const [mostrarPrimeiraPessoa, setMostrarPrimeiraPessoa] = useState(false);
  const idDaEmpresa = empresaDoUsuario?.id ?? null;
  useEffect(() => {
    if (idDaEmpresa === null) return;
    if (decidirPrimeiraPessoa(lerMarcaPrimeiraPessoa(), idDaEmpresa, Date.now())) {
      setMostrarPrimeiraPessoa(true);
    }
  }, [idDaEmpresa]);

  function fecharPrimeiraPessoa() {
    // Limpa ANTES de esconder: se a pessoa recarregar no instante do clique, a
    // marca já não está lá, e a cerimônia não volta.
    limparPrimeiraPessoa();
    setMostrarPrimeiraPessoa(false);
  }

  // ── Paleta de comandos (Task 11) ──────────────────────────────────────────
  //
  // "App funcionando" é o MESMO booleano que decide se `TopbarEmpresa` entra
  // no ramo de baixo (`espacoId === empresaDoUsuario.id`, com os três outros
  // ramos de erro/carregando/sem-empresa já descartados) — a paleta só faz
  // sentido onde a busca ("aoBuscar" da topbar) e a navegação lateral também
  // existem. Sem este gate, `Ctrl+K` numa tela de "sem empresa" abriria uma
  // paleta que navega para abas que a pessoa nem enxerga na lateral.
  const appFuncionando =
    !semSessao && !carregandoEspacos && !erroSemDadoBom && empresaDoUsuario !== null && espacoId === empresaDoUsuario.id;
  const [paletaAberta, setPaletaAberta] = useState(false);

  useEffect(() => {
    if (!appFuncionando) return;

    function aoTeclar(evento: KeyboardEvent) {
      const noCampoDeTexto =
        evento.target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA'].includes(evento.target.tagName);
      const atalhoCtrlK = (evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k';
      const atalhoBarra = evento.key === '/' && !noCampoDeTexto;
      if (atalhoCtrlK || atalhoBarra) {
        evento.preventDefault();
        setPaletaAberta(true);
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [appFuncionando]);

  const conteudo = semSessao ? (
    <Outlet />
  ) : carregandoEspacos ? null : erroSemDadoBom ? (
    <EstadoErroEspaco aoTentarDeNovo={() => void refazerEspacos()} />
  ) : empresaDoUsuario === null ? (
    empresaPorCriar ? (
      estadoCadastro === 'concluindo' ? (
        <EstadoDaSecao Icone={Building2} titulo="Criando sua empresa…">
          Só um instante — estamos usando os dados que você já preencheu no cadastro.
        </EstadoDaSecao>
      ) : (
        <EstadoEmpresaPorCriar
          aoContinuar={() => navigate(`${paths.onboarding}?caminho=criar-empresa`)}
          erro={erroCadastro}
        />
      )
    ) : (
      <EstadoSemEmpresa />
    )
  ) : espacoId === empresaDoUsuario.id ? (
    // A cerimônia por cima do app, uma vez na vida da conta. Fica DENTRO deste
    // ramo de propósito: só aparece quando a casca já está funcionando e o
    // espaço ativo já é o da empresa — nunca sobre um estado de erro.
    <>
      <PrimeiraPessoa
        aberta={mostrarPrimeiraPessoa}
        nomeEmpresa={empresaDoUsuario.nome}
        // O nome vem do `user_metadata`, que a Recepção passou a gravar no
        // `signUp` — `PerfilAcesso` só carrega o que o gate da porta precisa.
        // Ausente (conta criada antes desta mudança), o assento mostra um
        // ponto: melhor um marcador neutro que uma inicial inventada.
        nomePessoa={nomeDaSessao}
        aoAbrirCadastro={() => {
          fecharPrimeiraPessoa();
          navigate(paths.empresaPessoas);
        }}
        aoFechar={fecharPrimeiraPessoa}
      />
      {/* A topbar (Task 2) só entra aqui — o único ramo em que o app está de
          fato "funcionando" (espaço de empresa já resolvido). Os outros ramos
          (carregando, erro, sem empresa) são estados que este projeto trata
          como tela própria, sem casca ao redor (ver `EstadoDaSecao` acima).
          Padding próprio (não da topbar): as páginas (`PainelPage` etc.) já
          têm `p-6 lg:p-8` no wrapper delas — aqui só o horizontal + topo. */}
      <div className="px-6 pt-6 lg:px-8 lg:pt-8">
        <TopbarEmpresa nomeEmpresa={empresaDoUsuario.nome} aoBuscar={() => setPaletaAberta(true)} />
      </div>
      <PaletaComandos aberta={paletaAberta} aoFechar={() => setPaletaAberta(false)} />
      <Outlet />
    </>
  ) : null; // efeito acima ainda vai corrigir `espacoId` — mais um render chega no ramo de cima.

  // M3 (revisão da T9a): nos dois estados que não são "app funcionando", a
  // navegação lateral ficaria com 7 links levando TODOS à mesma mensagem —
  // lê como o app inteiro quebrado, não como problema de conta. Suprimida
  // só aí; durante o carregamento breve ela continua (evita flicker no
  // caminho feliz, que é o caso comum).
  //
  // `aindaResolvendoNav` (Task 10) entra na MESMA decisão pelo motivo oposto
  // de M3: aqui o app ESTÁ funcionando, só falta saber se o item "Hierarquia"
  // entra. Mostrar a nav antes disso resolver criaria a pior versão do
  // flicker que M3 evita — os itens da nav MUDANDO DE QUANTIDADE debaixo do
  // cursor (6 → 7) — em vez de só o mount atrasar um instante. Por isso a nav
  // fica de fora até a RPC responder, e nasce no tamanho final de uma vez.
  const semNavegacao =
    !semSessao && !carregandoEspacos && (erroSemDadoBom || empresaDoUsuario === null || aindaResolvendoNav);

  return (
    // `ProvedorMesAtivo` (Task 2) envolve a casca inteira — é o `TopbarEmpresa`
    // dentro do `<main>`, mais abaixo, quem lê `useMesAtivo()`.
    <ProvedorMesAtivo>
    {/* `tema-empresa`: identidade visual nova em teste (24/08), escopada aqui
        de propósito — ver `index.css` — para não mudar 1px do app Pessoal. */}
    <div className="tema-empresa flex min-h-svh flex-col lg:flex-row">
      {!semNavegacao && (
        <nav
          data-nav-empresa
          aria-label="Navegação principal"
          className="flex shrink-0 items-center gap-1 overflow-x-auto bg-surface-strong p-2 text-text-secondary lg:w-[196px] lg:flex-col lg:items-stretch lg:overflow-visible lg:p-4"
        >
          <div className="hidden px-2 pb-4 text-[15px] font-extrabold tracking-[0.13em] text-text-primary lg:block">
            VOLT
          </div>
          {itensParaNav(podeGerirPessoas).map(({ para, rotulo, Icone }) => (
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
                  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  // A régua vertical de destaque: `box-shadow: inset 3px 0 0 var(--color-accent)`.
                  // Não é decoração opcional — é o único traço de cor de marca nesta casca.
                  isActive
                    ? 'bg-accent-soft font-semibold text-text-primary shadow-[inset_3px_0_0_var(--color-accent)]'
                    : 'hover:bg-surface-hover',
                ].join(' ')
              }
            >
              <Icone size={16} aria-hidden />
              {rotulo}
            </NavLink>
          ))}
          <div className="lg:mt-auto lg:pt-2">
            <ToggleTemaEmpresa className="ml-1 lg:ml-0" />
          </div>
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
    </ProvedorMesAtivo>
  );
}
