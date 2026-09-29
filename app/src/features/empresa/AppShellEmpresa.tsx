import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Building2, CloudOff, Menu } from 'lucide-react';
import { paths } from '../../routes/paths';
import { RouteFallback } from '../../routes/RouteFallback';
import { useEspacoAtivo, useEspacos } from '../../lib/espacoAtivoContexto';
import { useCadastroPendente, useEspacosOndeGerencio, useMeuVinculo, usePerfilAcesso, useSessao } from '../../lib/hooks';
import {
  decidirPrimeiraPessoa,
  lerMarcaPrimeiraPessoa,
  limparPrimeiraPessoa,
} from '../../lib/primeiraPessoa';
import { Avisos, Button, cn } from '../../components/ui';
import { PrimeiraPessoa } from './components/PrimeiraPessoa';
import { ProvedorMesAtivo } from './MesAtivoEmpresa';
import { ehRotaDoPainelPath } from './slotDaTopbar';
import { ProvedorSlotDaTopbar } from './SlotDaTopbarEmpresa';
import { TopbarEmpresa } from './components/TopbarEmpresa';
import { PaletaComandos } from './components/PaletaComandos';
import { ID_NAV_EMPRESA, NavEmpresa, useAbaixoDoBreakpointLg } from './components/NavEmpresa';
import {
  ehAtalhoDeRecolher,
  gravarNavRecolhida,
  gravarNavRecolhidaDoPainel,
  lerNavRecolhida,
  lerNavRecolhidaDoPainel,
  navRecolhidaEfetiva,
} from './navEmpresaEstado';
import { VINCULO_QUE_VE_TUDO } from './itensDeNavegacao';
import type { ButtonSize, ButtonVariant } from '../../components/ui';

// ── Foco da Gaveta (Fix round 1, Critical 2 da revisão) ──────────────────────
// `:not([disabled])` sozinho casa com nós OCULTOS por `display: none` — o
// primeiro `<button>` do `<nav>` é o de recolher, que abaixo de `lg:` carrega
// `hidden` (só reaparece em `lg:flex`). Sem filtrar por visibilidade real, o
// trap tentava focar um elemento invisível: o wrap-around nunca acontecia de
// verdade, e o foco escapava para o `<body>`. `offsetParent !== null` é o
// jeito padrão (sem medir layout) de excluir `display: none` — não pega
// `visibility: hidden`, mas nada nesta barra usa essa propriedade para
// esconder.
const SELETOR_FOCAVEL_GAVETA = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focaveisVisiveisDaGaveta(barra: HTMLElement): HTMLElement[] {
  return Array.from(barra.querySelectorAll<HTMLElement>(SELETOR_FOCAVEL_GAVETA)).filter(
    (el) => el.offsetParent !== null,
  );
}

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
  //  Na rota do Painel a topbar é a barra de status técnica do B2 (ver `TopbarEmpresa`).
  const { pathname } = useLocation();
  const ehRotaDoPainel = ehRotaDoPainelPath(pathname);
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

  // ── Fase Hierarquia (22/09): a barra passa a depender do CARGO ────────────
  // `useMeuVinculo()` é o MESMO hook que o Painel e a guarda de rota
  // `RotaPorModulo` consultam — nunca uma segunda consulta que pudesse
  // divergir sobre a mesma pessoa. Ele é espelho de EXIBIÇÃO: a autoridade é o
  // RLS da 0071.
  //
  // `semSessao` (rotas `/__preview/empresa*`) usa `VINCULO_QUE_VE_TUDO` pelo
  // mesmo motivo que já usa `podeGerirPessoas = true`: a RPC nunca sai sem
  // sessão, e recortar a nav de uma tela de DEV não protege ninguém.
  const { vinculo, isPending: vinculoPendente } = useMeuVinculo();
  const vinculoParaNav = semSessao ? VINCULO_QUE_VE_TUDO : vinculo;

  // A RPC acima só importa quando HÁ uma empresa resolvida para perguntar
  // "posso gerir pessoas AQUI" — em qualquer outro ramo (sem sessão, erro,
  // sem empresa) a nav já está suprimida ou é a de preview, por outro motivo.
  //
  // Fix round 1 (achado da revisão): faltava esperar o VÍNCULO também, não só
  // `carregandoGerencio`. `setEspacoId` (efeito abaixo) só grava DEPOIS de
  // `empresaDoUsuario` resolver, e é isso que habilita as três queries de
  // `useMeuVinculo` — na prática `carregandoGerencio` quase sempre termina
  // primeiro. Sem `vinculoPendente` aqui, a barra nascia com só
  // Painel/Lançamentos (`itensParaNav(_, null)`, fail-closed) e saltava para a
  // lista cheia um frame depois — o MESMO flicker que o comentário de
  // M3/Task 10 logo abaixo já evita para "Hierarquia", agora vazando para os
  // dez itens de módulo. Specs mockados resolvem tudo no mesmo tick e nunca
  // pegavam isto.
  //
  // `isError` de `useMeuVinculo` fica de FORA de propósito: se o vínculo
  // FALHAR (rede, RLS), a barra não pode travar em "resolvendo" para sempre —
  // o próprio hook já devolve `isPending: false` no ramo de erro (checado
  // ANTES do `isPending`, `useMeuVinculo.ts:67-71`), então esta condição já
  // libera a nav sozinha, e `vinculoParaNav` continua `null` (fail-closed: só
  // o chão do produto aparece) até a próxima tentativa.
  //
  // Fix round 2 (causa raiz do TypeError em `nav-retratil.spec.ts:77`,
  // depuração de 24/09): faltava esperar `espacoId` CONVERGIR para
  // `empresaDoUsuario.id`, não só `carregandoGerencio`/`vinculoPendente`.
  // `espacoId` nasce como o espaço PESSOAL (`espacoAtivo.tsx:81`,
  // `escolhido ? escolhido : usuarioId`) e só vira o da empresa quando o
  // efeito abaixo chama `setEspacoId` — e `useMeuVinculo()` já consulta com o
  // `espacoId` de CADA render, sem esperar essa correção. Medido com log de
  // render: às vezes a query sob o `espacoId` PESSOAL (ainda errado) resolve
  // (`vinculoPendente: false`) ANTES do efeito corrigir `espacoId` — a barra
  // MONTA um render cedo demais; no render seguinte `espacoId` corrige, a
  // MESMA query reinicia sob a chave nova (`espacoId` faz parte da queryKey de
  // `useVinculos`/`useSetores`/`useCargos`), `vinculoPendente` volta a `true`,
  // e a barra DESMONTA antes de montar de vez quando a consulta certa resolve
  // — um ciclo real de montar→desmontar→remontar, não flake de CPU. Um
  // `nav.boundingBox()` que caia bem na janela desmontada lê `null` (o mesmo
  // sintoma de "elemento não existe", não de "invisível"). `espacoId !==
  // empresaDoUsuario.id` fecha a janela: enquanto o espaço ainda é o errado
  // (pessoal), a barra fica suprimida INDEPENDENTE do que
  // `carregandoGerencio`/`vinculoPendente` digam sobre uma consulta que nem é
  // a certa.
  const aindaResolvendoNav =
    empresaDoUsuario !== null &&
    (espacoId !== empresaDoUsuario.id || carregandoGerencio || vinculoPendente);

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

  // ── A barra retrátil (spec §4) ────────────────────────────────────────────
  // Lida do `localStorage` UMA vez, no inicializador — não num `useEffect`,
  // que faria a barra nascer Aberta e "pular" para a Trilha depois do primeiro
  // paint. `lerNavRecolhida` já é à prova de acessor que lança.
  const [navRecolhida, setNavRecolhida] = useState(lerNavRecolhida);
  // Só a rota do Painel abre em Trilha (ver `navEmpresaEstado`): a escolha
  // manual dela vive à parte (`null` = sem escolha = padrão recolhido) e, como
  // esta casca não desmonta entre rotas, prevalece na sessão inteira.
  const [navDoPainel, setNavDoPainel] = useState(lerNavRecolhidaDoPainel);
  const [gavetaAberta, setGavetaAberta] = useState(false); // nunca persiste (spec §4.6)
  const abaixoDoBreakpointLg = useAbaixoDoBreakpointLg();
  const noPainelDesktop = ehRotaDoPainel && !abaixoDoBreakpointLg;
  const navRecolhidaAgora = navRecolhidaEfetiva({
    noPainelDesktop,
    geral: navRecolhida,
    doPainel: navDoPainel,
  });
  // O listener de teclado (Ctrl+B) é registrado uma vez e enxerga a rota de
  // então: a decisão de "qual preferência alterna" lê esta ref, sempre atual.
  const noPainelDesktopRef = useRef(noPainelDesktop);
  noPainelDesktopRef.current = noPainelDesktop;

  // ── Foco preso da Gaveta, `Esc` e devolução do foco (Tarefa 6) ────────────
  // O mecanismo É o de `PaletaComandos.tsx:73-114`: captura quem tinha o foco
  // ANTES de abrir durante o RENDER (não num `useEffect` — o efeito de
  // montagem de um item poderia mover o foco antes deste código rodar), e a
  // função de limpeza do efeito abaixo devolve o foco quando a Gaveta fecha
  // por QUALQUER caminho (Esc, véu, navegação por um item) — não só pelo Esc.
  const focoAntesDaGavetaRef = useRef<HTMLElement | null>(null);
  const gavetaEstavaAbertaRef = useRef(false);
  if (gavetaAberta && !gavetaEstavaAbertaRef.current) {
    focoAntesDaGavetaRef.current = document.activeElement as HTMLElement | null;
  }
  gavetaEstavaAbertaRef.current = gavetaAberta;

  useEffect(() => {
    if (!gavetaAberta) return;

    // Fix round 1 (Critical 2.1 da revisão): abrir a Gaveta NÃO movia o foco
    // para dentro dela — ele continuava no botão "Menu" (na topbar, depois do
    // `<nav>` no DOM), e Tab caminhava pela topbar/conteúdo atrás do véu, não
    // pela barra. O padrão certo já existia no projeto:
    // `DrawerDetalhes.tsx:88-89` foca o primeiro focável do painel assim que
    // ele monta/abre. Aqui o primeiro focável VISÍVEL é o botão "Fechar
    // navegação" do cabeçalho (o botão de recolher, antes dele no DOM, está
    // `hidden` abaixo de `lg:` e por isso já sai do filtro).
    const barraInicial = document.getElementById(ID_NAV_EMPRESA);
    const primeiroFocavel = barraInicial ? focaveisVisiveisDaGaveta(barraInicial)[0] : undefined;
    primeiroFocavel?.focus();

    function aoTeclarNaGaveta(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        setGavetaAberta(false);
        return;
      }
      if (evento.key !== 'Tab') return;
      const barra = document.getElementById(ID_NAV_EMPRESA);
      if (!barra) return;
      // Fix round 1 (Critical 2.2 da revisão): filtrado por visibilidade real
      // (ver `focaveisVisiveisDaGaveta` acima) — antes, `focaveis[0]` era o
      // botão de recolher (`display: none` abaixo de `lg:`), que nunca pode
      // ser o `activeElement`; o wrap para o primeiro nunca disparava, e o
      // teste que "provava" a contenção passava só pelo wrap-around do
      // DOCUMENTO inteiro (12 Tabs dando a volta e reentrando no `<nav>`, o
      // primeiro elemento da casca) — não pela armadilha em si.
      const focaveis = focaveisVisiveisDaGaveta(barra);
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      if (evento.shiftKey && document.activeElement === primeiro) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    }

    document.addEventListener('keydown', aoTeclarNaGaveta);
    return () => {
      document.removeEventListener('keydown', aoTeclarNaGaveta);
      focoAntesDaGavetaRef.current?.focus?.();
    };
  }, [gavetaAberta]);

  // Fix round 1 (Important 5 da revisão): redimensionar de <1024px para
  // ≥1024px com a Gaveta aberta deixava, no desktop, um trap de Tab ativo
  // dentro do `<nav>` e um `Esc` capturado globalmente, sem véu (`lg:hidden`)
  // e sem nada visível que explicasse o estado — a Gaveta é um conceito que
  // só existe abaixo do breakpoint (spec §4.3), então cruzar para ≥1024px
  // fecha ela sozinha.
  useEffect(() => {
    if (!abaixoDoBreakpointLg) setGavetaAberta(false);
  }, [abaixoDoBreakpointLg]);

  function alternarNavRecolhida() {
    if (noPainelDesktopRef.current) {
      setNavDoPainel((atual) => {
        const proxima = !(atual ?? true);
        gravarNavRecolhidaDoPainel(proxima);
        return proxima;
      });
      return;
    }
    setNavRecolhida((atual) => {
      const proxima = !atual;
      gravarNavRecolhida(proxima);
      return proxima;
    });
  }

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

      // Ctrl+B / ⌘B — recolher a barra. Vizinho do Ctrl+K de propósito
      // (spec §4.4). A guarda de campo de texto vive em `ehAtalhoDeRecolher`,
      // que também cobre `contenteditable` — o que a guarda do Ctrl+K acima
      // não faz.
      if (ehAtalhoDeRecolher(evento)) {
        evento.preventDefault();
        alternarNavRecolhida();
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
    // `alternarNavRecolhida` não entra aqui: ela só usa a forma funcional de
    // `setNavRecolhida`, então a identidade dela não importa entre renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appFuncionando]);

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
  //
  // Fix round 1 (movida para ANTES de `conteudo`, revisão da Tarefa 6): esta
  // constante passou a ser lida DENTRO do JSX de `conteudo`
  // (`aoAbrirNavegacao` da `TopbarEmpresa`, Important 4) — declará-la depois
  // do `const conteudo = ...` que a referencia estourava a TDZ do `const`
  // (`ReferenceError: Cannot access 'semNavegacao' before initialization`).
  const semNavegacao =
    !semSessao && !carregandoEspacos && (erroSemDadoBom || empresaDoUsuario === null || aindaResolvendoNav);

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
      <div className={ehRotaDoPainel ? undefined : 'px-6 pt-6 lg:px-8 lg:pt-8'}>
        <TopbarEmpresa
          nomeEmpresa={empresaDoUsuario.nome}
          podeGerirPessoas={podeGerirPessoas}
          vinculo={vinculoParaNav}
          gavetaAberta={gavetaAberta}
          aoBuscar={() => setPaletaAberta(true)}
          // Fix round 1 (Important 4 da revisão): a topbar monta neste ramo
          // ("app funcionando", `espacoId === empresaDoUsuario.id`) mesmo
          // quando `aindaResolvendoNav` está `true` — janela em que
          // `semNavegacao` já suprimiu `<NavEmpresa>` e o véu. Sem esta
          // guarda, o botão "Menu" da topbar ficava morto ali: clique sem
          // efeito nenhum, o próprio defeito que o docblock de
          // `TopbarEmpresaProps` diz evitar.
          aoAbrirNavegacao={semNavegacao ? undefined : () => setGavetaAberta(true)}
        />
      </div>
      <PaletaComandos
        aberta={paletaAberta}
        aoFechar={() => setPaletaAberta(false)}
        podeGerirPessoas={podeGerirPessoas}
        vinculo={vinculoParaNav}
      />
      <Outlet />
    </>
  ) : null; // efeito acima ainda vai corrigir `espacoId` — mais um render chega no ramo de cima.

  // ── A bifurcação do botão "Abrir navegação" (Tarefa 6) ────────────────────
  // `TopbarEmpresa` só monta no ramo "app funcionando" (`appFuncionando`) —
  // ela mesma ganha o botão lá (`aoAbrirNavegacao`, acima). Nos outros ramos
  // em que a nav aparece (`/__preview/empresa`, `semSessao`; e o instante de
  // `carregandoEspacos`) a topbar não existe, então a CASCA renderiza o botão
  // aqui — nunca os dois ao mesmo tempo, então "Abrir navegação" continua
  // único no DOM em qualquer ramo (ver o docblock de
  // `tests/visual/empresa-shell.spec.ts` para o raciocínio completo).
  const mostrarBotaoMenuNaCasca = !semNavegacao && !appFuncionando;

  return (
    // `ProvedorMesAtivo` (Task 2) envolve a casca inteira — é o `TopbarEmpresa`
    // dentro do `<main>`, mais abaixo, quem lê `useMesAtivo()`.
    <ProvedorMesAtivo>
    <ProvedorSlotDaTopbar comMarca={navRecolhidaAgora || abaixoDoBreakpointLg}>
    {/* `tema-empresa`: identidade visual nova em teste (24/08), escopada aqui
        de propósito — ver `index.css` — para não mudar 1px do app Pessoal. */}
    <div className="tema-empresa flex min-h-svh flex-row">
      {!semNavegacao && (
        <NavEmpresa
          podeGerirPessoas={podeGerirPessoas}
          vinculo={vinculoParaNav}
          recolhida={navRecolhidaAgora}
          aoAlternarRecolhida={alternarNavRecolhida}
          gavetaAberta={gavetaAberta}
          aoFecharGaveta={() => setGavetaAberta(false)}
        />
      )}
      {/* O véu da Gaveta — irmão do `<nav>`, só quando ela está aberta
          (documento da Tarefa 3, §3.3/§3.8). Um `<button>` de verdade, para
          ser clicável e focável de forma honesta — mesmo padrão de
          `DrawerDetalhes.tsx`, cuja família de gesto o documento escolheu
          para a Gaveta (translateX + véu, não a paleta Ctrl+K).

          SEM `z-index` próprio, de propósito: o documento (§3.3) diz que o
          `<nav>` "não carrega z-index próprio: o invólucro já o coloca acima
          de tudo" — mas aqui não há invólucro comum (a Tarefa 6 manteve a
          estrutura mais simples que a Tarefa 5 já entregou, sem reabri-la).
          O que garante o `<nav>` VISUALMENTE acima do véu é o `z-50` que ele
          mesmo carrega abaixo de `lg:` (`NavEmpresa.tsx`) contra o `z-index:
          auto` deste véu — um valor explícito sempre vence um `auto` na
          mesma pilha (CSS 2.1 Apêndice E), então o véu nunca cobre nem
          escurece o painel. Confirmado batendo cabeça com o teste real: com
          o véu em `z-40` explícito ele passava a vencer o `<nav>` e a
          interceptar cliques SOBRE o próprio painel — o oposto do que uma
          cortina deveria fazer. */}
      {!semNavegacao && gavetaAberta && (
        <button
          type="button"
          // Nome distinto do botão "Fechar navegação" do cabeçalho da Gaveta
          // (achado dívida 29 do ROADMAP): "Fechar navegação (véu)" era
          // literalmente um prefixo do outro nome, o que confundia leitor de
          // tela por colisão de nome acessível.
          aria-label="Fechar menu ao tocar fora"
          tabIndex={-1}
          onClick={() => setGavetaAberta(false)}
          className="fixed inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm transition-opacity duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none lg:hidden"
        />
      )}
      {/* O botão "Abrir navegação" que a topbar não cobre — ver
          `mostrarBotaoMenuNaCasca` acima. */}
      {mostrarBotaoMenuNaCasca && (
        <button
          type="button"
          onClick={() => setGavetaAberta(true)}
          aria-expanded={gavetaAberta}
          aria-controls={ID_NAV_EMPRESA}
          className={cn(
            'fixed top-6 left-6 z-30 flex size-11 items-center justify-center rounded-glass-sm text-text-secondary lg:hidden',
            'bg-surface-strong shadow-glass-sm hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <Menu size={20} aria-hidden />
          <span className="sr-only">Abrir navegação</span>
        </button>
      )}
      {/* ── `flex flex-col`: a topbar deixa de contar na altura da PÁGINA ─────
          Achado medido em 29/08 (1280×800): a `TopbarEmpresa` é renderizada
          DENTRO deste `<main>`, acima do `<Outlet />` — o conteúdo da rota
          começa a 117px do topo da janela. Enquanto o `<main>` era um bloco,
          uma tela que quisesse dizer "ocupo exatamente o que sobra" só tinha
          `h-svh` ou `calc(100svh - 117px)`: o primeiro fazia o DOCUMENTO medir
          917px numa janela de 800 (barra de rolagem vestigial ao lado das
          rolagens internas), e o segundo é número mágico — 117 é
          `pt-8` (32) + a topbar (~61, dirigida por CONTEÚDO) + `mb-6` (24), e
          o termo do meio muda se o nome da empresa quebrar linha.

          Com o `<main>` virando coluna flex, os filhos dele (a faixa da topbar
          e a página) viram itens: a página pede `lg:flex-1 lg:min-h-0` e recebe
          EXATAMENTE o que sobra, sem número nenhum. Hoje só a Hierarquia pede
          (`HierarquiaPage`, visão Lista).

          ⚠️ **Por que isto NÃO muda as outras telas.** Item flex com
          `flex-basis: auto` e `min-height: auto` (o padrão) tem a mesma altura
          que teria em fluxo de bloco, e o `align-items: stretch` do eixo
          cruzado dá a mesma largura que `display: block` já dava. A única
          diferença real de caixa é o COLAPSO DE MARGEM: o `mb-6` da
          `TopbarEmpresa` escapava do wrapper como margem dele, e agora fica
          contido dentro (item flex estabelece contexto de formatação próprio).
          A distância entre a topbar e o conteúdo continua 24px nos dois casos
          — medido: o topo do `[data-hierarquia]` segue em 117px. */}
      <main className="flex min-w-0 flex-1 flex-col bg-canvas">
        {/* Suspense próprio — mesmo padrão de `AppLayout` (app pessoal): as
            telas desta seção passaram a ter página `lazy()` de verdade
            (`PessoasPage`, achado da revisão da T7 — Importante 3, o pacote
            principal não pode carregar a tela de empresa para quem nunca
            visita `/empresa/*`), então o `<Outlet />` precisa de um limite de
            Suspense acima dele. Cobre as duas rotas que renderizam esta
            casca (a protegida e a `__preview`), num lugar só. */}
        <Suspense fallback={<RouteFallback />}>{conteudo}</Suspense>
      </main>
      {/* Avisos flutuantes (spec 2026-09-01-avisos): montado AQUI, dentro do
          `.tema-empresa`, e em lugar nenhum do app pessoal — é a ausência lá
          que mantém o escopo (D-1). Fora do `<main>` para não entrar no fluxo
          nem no Suspense do conteúdo. */}
      <Avisos />
    </div>
    </ProvedorSlotDaTopbar>
    </ProvedorMesAtivo>
  );
}
