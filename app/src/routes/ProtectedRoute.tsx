import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useModo, useNivelMfa, usePerfilAcesso, useSair, useSessao } from '../lib/hooks';
import { ProvedorEspacoAtivo } from '../lib/espacoAtivo';
import { useEspacos } from '../lib/espacoAtivoContexto';
import { decidirOnboarding, lerMarcaOnboarding } from '../lib/onboarding';
import { mensagemPortaErrada, podeEntrarComEspaco } from '../lib/modo';
import { DesafioMfa } from '../features/auth';
import { paths } from './paths';

/**
 * Porta errada (Task 8): MENSAGEM, não segurança — ver o cabeçalho de
 * `podeEntrar` em `lib/modo.ts`. Navega para o login com a explicação e
 * dispara o `signOut` — o pai (`ProtectedRoute`) é quem garante que este
 * componente continua sendo o que renderiza até o `navigate` assentar de
 * verdade (ver o comentário sobre `mensagemExpulsao` lá).
 */
function PortaErrada({ mensagem }: { mensagem: string }) {
  const navigate = useNavigate();
  const sair = useSair();
  const disparado = useRef(false);

  useEffect(() => {
    if (disparado.current) return;
    disparado.current = true;
    navigate(paths.login, { replace: true, state: { mensagem } });
    // `.catch()`, não `void` puro: `useSair` lança em erro (sem `onError`), e
    // sem tratar isso vira rejeição não tratada no console a cada expulsão
    // que coincidir com uma falha de rede. Não precisa de FEEDBACK — a pessoa
    // já foi navegada para o login com a mensagem, e uma sessão que não
    // conseguiu se encerrar no servidor não é um vazamento (é mensagem, não
    // segurança); só não pode subir sem tratamento.
    sair.mutateAsync().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

/**
 * Achado N4 da revisão: os outros gates deste componente (`isLoading` da
 * sessão, `carregandoNivel`, `carregandoPerfilAcesso`) esperam consultas
 * CURTAS (sessão/AAL, já mornas em cache) — um `return null` ali raramente
 * chega a aparecer de verdade. A consulta de `espacos` (o gate de C1, ver
 * abaixo) é uma consulta de TABELA — mais lenta; medido: `document.body`
 * vazio por 3s+. Fallback mínimo, sem casca de app nenhuma (este ponto fica
 * ANTES de qualquer layout montar) — só evita a tela parecer travada.
 */
function AguardandoPorta() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas" role="status" aria-live="polite">
      <span className="sr-only">Verificando sua conta…</span>
      <div className="size-8 animate-pulse rounded-full bg-surface" aria-hidden />
    </div>
  );
}

/**
 * Guarda de rota: exige sessão autenticada E o 2º fator (MFA), quando o usuário o
 * tem ativado. Sem sessão → Login. Com sessão mas em AAL1 quando AAL2 é exigido
 * (tem fator verificado, ainda não passou o código nesta sessão) → tela de
 * desafio. Vale tanto no login novo quanto num reload com sessão AAL1 persistida.
 *
 * É TAMBÉM onde o ESPAÇO ATIVO passa a existir (migration 0024). Aqui, e não no
 * `AppLayout`, por dois motivos: (a) `/compartilhar` é protegida mas fica fora
 * daquele layout — e cria transação, então precisa do espaço; (b) o provider
 * consulta `espacos`, o que só faz sentido com sessão e depois do gate de MFA.
 * Fora do provider, `useEspacoAtivo()` devolve o padrão inerte — que é o que as
 * rotas de preview (`/__preview/*`, sem sessão) precisam para renderizar.
 *
 * É também o GATE DA PORTA E DA SENHA PROVISÓRIA (Task 8, spec D1/D5). Mora
 * aqui, DEPOIS do gate de MFA e ANTES do onboarding:
 *   1. porta errada (`!podeEntrar`) → `signOut` + volta para o login com a
 *      mensagem. MENSAGEM, não segurança: quem protege é o vazio do outro
 *      lado (conta de trabalho não tem espaço pessoal, 0026).
 *   2. senha provisória → `paths.trocarSenha`, sem deixar passar para NENHUMA
 *      outra rota (nem onboarding, nem as abas) enquanto a marca não cair.
 *
 * A checagem de porta vem PRIMEIRO no código, mas — achado da revisão
 * (Importante 1, rodada de correção 1) — NÃO é a ORDEM que garante que
 * `TrocarSenhaPage` nunca renderiza na porta errada. Quem garante isso é a
 * checagem de porta rodar em TODO render, SEM exceção de `pathname` (ao
 * contrário da de senha, que tem `pathname !== paths.trocarSenha`). Com os
 * dois blocos TROCADOS, o `<Navigate to={paths.trocarSenha}>` ainda dispararia
 * primeiro, mas na volta — como `/trocar-senha` é filho DESTE MESMO
 * `ProtectedRoute` (não desmonta, é o `<Outlet/>` que troca — ver
 * `router.tsx`), o componente re-renderiza com `pathname` já em
 * `/trocar-senha`; a checagem de senha se cala (a exceção bate), a de porta
 * (sem exceção) pega na hora, e `TrocarSenhaPage` nunca chega a montar. A
 * diferença real entre as duas ordens é outra: com a porta primeiro (como
 * está), o histórico do navegador NUNCA visita `/trocar-senha` — nem de
 * passagem. Invertido, ele visita (uma navegação real, capturável por
 * `framenavigated`) antes de ser corrigido no render seguinte. É essa
 * diferença de HISTÓRICO, não de tela, que `visual/troca-senha.spec.ts`
 * (teste "ORDEM") prova — e o motivo de manter a porta primeiro mesmo assim:
 * um histórico mais limpo, sem a navegação extra.
 *
 * UMA leitura de `perfis`, UM sinal de incerteza — `tipoConta === null`
 * (achado N2, rodada de correção 2). Antes a MESMA pergunta ("consegui
 * confirmar a marca?") tinha duas respostas opostas conforme o MODO de falhar:
 * `isError` fechava, mas um `200` com corpo inesperado ou sem linha abria tudo.
 * As duas colunas vêm da mesma linha; não dá para confiar em uma e não na
 * outra. Hoje o sinal é um só e rege os dois portões — de formas diferentes,
 * porque os portões TÊM naturezas diferentes:
 *   · PORTA → fail-OPEN. Sem saber o tipo, não expulsa em porta nenhuma. A
 *     porta é só MENSAGEM (quem protege é o banco: conta de trabalho não tem
 *     espaço pessoal, 0026 — EXCETO quem promoveu depois de já ter um, ver
 *     `podeEntrarComEspaco` em `lib/modo.ts`, T9a correção C1), e expulsar no
 *     escuro afirmaria algo FALSO sobre a conta da pessoa (achado I2).
 *   · SENHA → fail-CLOSED. Manda para `/trocar-senha` igual a
 *     `senhaProvisoria: true`. Aqui não há backstop nenhum: é o ÚNICO
 *     mecanismo que cumpre a promessa que `DialogoCriarFuncionario` faz ao
 *     admin ("no primeiro acesso, ela é obrigada a trocar"). Deixar passar no
 *     escuro transforma essa promessa em mentira silenciosa.
 * Quem chega a `/trocar-senha` SEM a marca confirmada não vê o formulário —
 * `TrocarSenhaPage` distingue os dois estados (ver o cabeçalho de lá): trocar
 * a senha não conserta uma leitura de `perfis` que falhou, e mandar a pessoa
 * trocá-la seria pedir um gesto inútil e prendê-la num laço (achado N1).
 *
 * `/compartilhar` fica de fora do gate de ONBOARDING (ver o comentário mais
 * abaixo). No gate de SENHA a isenção é ESTREITA — só o caso TRANSITÓRIO:
 *   · marca CONFIRMADA (`senhaProvisoria: true`) → redireciona `/compartilhar`
 *     como qualquer outra rota, e o payload que o service worker guardou se
 *     perde. Deliberado: a senha provisória é sempre de uma conta ACABADA de
 *     provisionar (`registrar_provisionamento_funcionario`, 0029) e o Share
 *     Target exige um PWA já instalado e registrado — coincidir os dois no
 *     mesmo instante é desprezível. Não vale a exceção extra que o onboarding
 *     precisou (ali o custo de perder o payload é diário, não raríssimo).
 *   · leitura FALHOU (`erroPerfilAcesso`) → NÃO redireciona. O custo de barrar
 *     é certo (um boleto real, já capturado, descartado para sempre) contra um
 *     palpite sobre uma conta que provavelmente nem tem senha provisória — e a
 *     próxima leitura pode dar certo, então a incerteza tende a passar sozinha.
 *   · linha AUSENTE sob RLS, ou enum de `tipo_conta` DESCONHECIDO → redireciona
 *     (achado 3, rodada 3). Também são "não confirmei", mas NÃO são
 *     transitórios: um enum novo no banco isentaria uma classe inteira de
 *     contas, permanentemente, até este cliente ser atualizado. Isentar isso
 *     seria deixar um caminho de escrita aberto de forma estável, repetível
 *     digitando a URL — coisa diferente de uma janela de instabilidade.
 *
 * ⚠️ O QUE ESSA EXCEÇÃO DEIXA PASSAR, mesmo estreita — dito com precisão,
 * porque "adiamento de uma navegação" subestima o caso: entre o adiamento cabe
 * uma ESCRITA. `CompartilharPage` não exige payload nenhum (sem `shared-text`
 * /`shared-file` no cache ela abre o `AddGastoDialog` completo assim mesmo), e
 * `salvar()` chama `criar.mutate(...)`, gravando transação com
 * `efetivada: true`. Ou seja, alguém com senha provisória cuja leitura de
 * `perfis` esteja falhando consegue lançar um gasto antes de trocar a senha. E
 * não há rede embaixo: **nenhuma policy usa `senha_provisoria`** — a 0026 só
 * cria a coluna e o gatilho que a limpa, e nada no banco consulta essa marca
 * para autorizar coisa alguma. Neste caminho o CLIENTE é a única barreira, e
 * aqui ela está deliberadamente aberta enquanto a falha durar. Fechar de vez é
 * uma linha (remover `isentaCompartilhar`); o que se paga é o boleto
 * descartado. Fixado por teste em `visual/troca-senha.spec.ts`
 * ("/compartilhar"), nos três ramos.
 *
 * É também o GATE DO ONBOARDING (T7). Ele mora aqui, DEPOIS do gate de MFA, e
 * a decisão vem de `decidirOnboarding` — uma marca deixada pelo cadastro, nunca
 * `perfis.cpf is null`. Usuário antigo não tem a marca e não vê nada novo (ver
 * o cabeçalho de `lib/onboarding.ts` para o porquê disso ser inegociável).
 */
export function ProtectedRoute() {
  const { data: sessao, isLoading } = useSessao();
  // N3 (revisão): o espaço PRÓPRIO da conta tem id = uid dela (0022) — é
  // contra ISSO, não contra "qualquer espaço pessoal na lista", que a
  // pergunta de `temEspacoPessoal` (abaixo) precisa comparar.
  const usuarioId = sessao?.user?.id ?? null;
  const { data: nivel, isLoading: carregandoNivel } = useNivelMfa();
  const modo = useModo();
  const {
    data: perfilAcesso,
    isLoading: carregandoPerfilAcesso,
    isError: erroPerfilAcesso,
  } = usePerfilAcesso();
  // Só entra na conta do gate de porta (T9a, correção C1 — ver o cabeçalho de
  // `podeEntrarComEspaco` em `lib/modo.ts`): sem ele, promover alguém para
  // 'trabalho' (migration 0033) expulsaria da porta PESSOAL quem já tinha
  // espaço lá. `useEspacos()` não depende do `ProvedorEspacoAtivo` — é o
  // mesmo hook que ele usa por baixo, chamado aqui ANTES de o provider
  // montar (React Query compartilha o cache pela `queryKey`, então não
  // duplica a consulta de rede quando o provider também chamar).
  const { data: espacosDoUsuario, isLoading: carregandoEspacos, isError: erroEspacos } = useEspacos();
  const { pathname } = useLocation();

  // Uma vez decidido "porta errada", este `ProtectedRoute` PRECISA continuar
  // devolvendo o MESMO `<PortaErrada>` em qualquer re-render seguinte — MESMO
  // que `sessao`/`perfilAcesso` mudem no meio do caminho. E mudam: o `signOut`
  // que a própria `PortaErrada` dispara faz `queryClient.clear()`, e este
  // componente (que continua montado até o `navigate` de `PortaErrada`
  // assentar de verdade) volta a renderizar vendo `sessao` null. SEM este
  // `ref`, o `if (!sessao)` logo abaixo dispararia um SEGUNDO
  // `<Navigate to={paths.login} replace />` — SEM `state` — atropelando a
  // mensagem que o primeiro já tinha ido entregar (medido: sem o `ref`, a
  // mensagem chegava a aparecer e sumia num piscar, sempre nos mesmos testes).
  const mensagemExpulsao = useRef<string | null>(null);
  if (mensagemExpulsao.current !== null) {
    return <PortaErrada mensagem={mensagemExpulsao.current} />;
  }

  if (isLoading) return null;
  if (!sessao) return <Navigate to={paths.login} replace />;

  // Sessão existe: só libera após resolver o nível de MFA (evita flash do app antes do desafio).
  if (carregandoNivel) return null;
  // FAIL-CLOSED: só libera quando o nível foi determinado E não há 2º fator pendente.
  // Se o AAL não pôde ser lido (erro → `nivel` undefined), NÃO libera — mostra o desafio.
  const liberado = nivel != null && !(nivel.currentLevel === 'aal1' && nivel.nextLevel === 'aal2');
  if (!liberado) return <DesafioMfa />;

  // Porta e senha provisória (Task 8) — ver o cabeçalho acima.
  //
  // A espera NÃO vale para `/trocar-senha`, e isso não é detalhe: aquela tela
  // TAMBÉM consulta `usePerfilAcesso` (precisa distinguir "marca confirmada"
  // de "não confirmei" — ver o cabeçalho de lá). Se o guard a desmontasse a
  // cada `isLoading`, o ciclo seria: a tela monta → o observador novo dispara
  // um refetch → `isLoading` volta a `true` → o guard devolve `null` e a
  // desmonta → o observador some → ... Medido: 8 chamadas a `perfis` e a tela
  // NUNCA renderizando (corpo vazio). Quem espera pela leitura aqui é a
  // própria `TrocarSenhaPage`, que tem estado de carregamento próprio.
  if (carregandoPerfilAcesso && pathname !== paths.trocarSenha) return null;

  // UM ÚNICO SINAL de "não consegui confirmar o perfil" (achado N2, rodada 2).
  // Antes havia dois caminhos para a MESMA pergunta, respondidos de formas
  // opostas: `isError` fechava o portão, mas um `200` com corpo inesperado ou
  // SEM LINHA (`maybeSingle` com RLS filtrando, perfil ausente, `[]`) devolvia
  // `senhaProvisoria: false` e ABRIA tudo. `tipoConta === null` já é, desde o
  // conserto do I2, o sinal de "a leitura não veio confiável" — e as duas
  // colunas vêm da MESMA linha, então não dá para confiar em uma e não na
  // outra. Agora ele rege os DOIS portões.
  // ⚠️ `erroPerfilAcesso` NÃO basta para ignorar `perfilAcesso`: o React Query
  // MANTÉM o último dado bom em `data` quando um refetch falha. Em erro, então,
  // `perfilAcesso` pode estar cheio — de dado VELHO, que não diz nada sobre
  // agora (achado 2, rodada 3). Tudo o que o gate usa sai DESTE ponto único, e
  // nada abaixo pode voltar a espiar `perfilAcesso` direto.
  const leituraConfiavel = !erroPerfilAcesso && (perfilAcesso?.tipoConta ?? null) !== null;
  const tipoConta = leituraConfiavel ? (perfilAcesso?.tipoConta ?? null) : null;
  // A marca só EXISTE quando a leitura é confiável. Lê-la do cache velho foi
  // exatamente o que derrubava a unificação: o guard tratava a pessoa como
  // "tem a marca" enquanto a tela a tratava como "não confirmei".
  const marcaProvisoria = leituraConfiavel && perfilAcesso?.senhaProvisoria === true;
  const perfilNaoConfirmado = !leituraConfiavel;

  // PORTA — fail-OPEN: sem saber o tipo da conta, não expulsa em porta nenhuma.
  // Correto porque a porta é só MENSAGEM (quem protege é o banco), e expulsar
  // no escuro afirmaria algo falso sobre a conta da pessoa (achado I2).
  //
  // ESPAÇO PESSOAL (T9a, correção C1) — só entra em jogo no caso estreito que
  // `podeEntrar` sozinho erraria: modo pessoal + `tipoConta === 'trabalho'`.
  // Fora desse caso, `precisaConferirEspacoPessoal` é falso e a consulta de
  // `espacos` não pesa em nada (nem é esperada) — a maioria das contas nunca
  // paga o custo desta seção.
  //
  // Achado N5 da revisão: quando pesa, esperamos a consulta SETTLAR (loading
  // OU erro) antes de decidir — SEM exceção de `pathname` para
  // `/trocar-senha`. Uma versão anterior desta linha isentava `/trocar-senha`
  // copiando a exceção de `carregandoPerfilAcesso` — mas a justificativa não
  // se aplica aqui: aquela exceção existe para evitar um LAÇO DE REFETCH
  // (`TrocarSenhaPage` TAMBÉM consome `usePerfilAcesso`, então desmontá-la a
  // cada `isLoading` reinicia o observador — ver o comentário ali).
  // `TrocarSenhaPage` NÃO consome `useEspacos()`, então não há laço nenhum
  // para essa exceção prevenir — só uma JANELA em que a checagem de porta é
  // pulada e `TrocarSenhaPage` chega a MONTAR (com o formulário de senha de
  // verdade) antes de a pessoa ser expulsa alguns segundos depois. Medido:
  // conta 'trabalho' sem espaço pessoal indo direto a `/trocar-senha`
  // mostrava "Crie sua senha" com o campo por ~2,5s. Sem a exceção, o
  // cabeçalho desta função ("a checagem de porta roda em TODO render, SEM
  // exceção de `pathname`… `TrocarSenhaPage` nunca chega a montar") volta a
  // ser verdade também para este gate.
  const precisaConferirEspacoPessoal = modo === 'pessoal' && tipoConta === 'trabalho';
  if (precisaConferirEspacoPessoal && carregandoEspacos) return <AguardandoPorta />;
  // `null` = incerto (a leitura falhou) — fail-open, ver o cabeçalho de
  // `podeEntrarComEspaco`. SÓ vira `true`/`false` quando a consulta de fato
  // settlou com sucesso.
  const temEspacoPessoal =
    precisaConferirEspacoPessoal && !erroEspacos
      ? // N3 da revisão: a pergunta da spec D2 é sobre o espaço PRÓPRIO da
        // conta, cujo id é o uid dela (`espacos.id = auth.uid()`, 0022) — não
        // "algum espaço pessoal na lista". Hoje as duas perguntas dão a MESMA
        // resposta (a 0027 matou o único caminho de virar membro de espaço
        // pessoal alheio), mas `e.id === usuarioId` é a pergunta certa, e
        // fica correta mesmo se compartilhamento de espaço pessoal voltar.
        (espacosDoUsuario?.some((e) => e.pessoal && e.id === usuarioId) ?? false)
      : null;

  if (tipoConta !== null && !podeEntrarComEspaco(modo, tipoConta, temEspacoPessoal)) {
    mensagemExpulsao.current = mensagemPortaErrada(modo);
    return <PortaErrada mensagem={mensagemExpulsao.current} />;
  }

  // SENHA — fail-CLOSED: "não confirmei a marca" responde igual a "a marca está
  // lá". É o único mecanismo que cumpre a promessa feita ao admin e não tem
  // backstop no banco (ver o cabeçalho), então no escuro ele fecha.
  //
  // Com UMA exceção, ESTREITA: `/compartilhar`, e só quando a incerteza é
  // TRANSITÓRIA (`erroPerfilAcesso` — a leitura falhou e a próxima pode dar
  // certo). Ver o cabeçalho para o tamanho real do que ela deixa passar.
  //
  // Repare que a exceção NÃO acompanha `perfilNaoConfirmado`: linha ausente sob
  // RLS e enum de `tipo_conta` desconhecido também são "não confirmei", mas não
  // são transitórios — um enum novo no banco isentaria uma classe inteira de
  // contas até o cliente ser atualizado, e `/compartilhar` é um caminho de
  // ESCRITA (achado 3, rodada 3). Esses dois voltam a ser barrados.
  const isentaCompartilhar = erroPerfilAcesso && pathname === paths.compartilhar;
  const precisaTrocarSenha = (perfilNaoConfirmado && !isentaCompartilhar) || marcaProvisoria;
  if (precisaTrocarSenha && pathname !== paths.trocarSenha) {
    return <Navigate to={paths.trocarSenha} replace />;
  }

  // A marca é lida A CADA RENDER, de propósito: a `OnboardingPage` a apaga no
  // primeiro render dela, e é isso que impede o desvio de se repetir para
  // sempre. Memoizar aqui devolveria a pessoa ao onboarding em toda navegação.
  //
  // TRÊS rotas ficam de fora, e as razões são diferentes:
  //   · `/onboarding` — é o destino; incluí-la seria o desvio apontando para si.
  //   · `/compartilhar` — sequestrar um boleto compartilhado para o onboarding
  //     perderia o payload guardado pelo service worker.
  //   · `/trocar-senha` — SEM ISTO OS DOIS PORTÕES SE ENGALFINHAM (achado 1,
  //     rodada 3). Com marca de onboarding fresca E perfil não confirmado, o
  //     gate de senha (acima) manda para `/trocar-senha`, este manda de volta
  //     para `/onboarding`, e aquele manda para cá outra vez: laço infinito,
  //     `document.body` vazio, e — o pior — o "Tentar de novo" da
  //     `TrocarSenhaPage`, que é a ÚNICA saída manual da incerteza, fica
  //     inalcançável porque a tela nunca monta. Medido antes do conserto em
  //     ~1.900 navegações em 6s, sem `pageerror` nenhum para denunciar.
  //     A precedência certa é esta: primeiro a pessoa recupera o acesso, só
  //     depois o produto pede dados de cadastro.
  const caminho =
    pathname === paths.onboarding ||
    pathname === paths.compartilhar ||
    pathname === paths.trocarSenha
      ? null
      : decidirOnboarding(lerMarcaOnboarding());
  if (caminho !== null) {
    return <Navigate to={`${paths.onboarding}?caminho=${caminho}`} replace />;
  }

  return (
    <ProvedorEspacoAtivo>
      <Outlet />
    </ProvedorEspacoAtivo>
  );
}
