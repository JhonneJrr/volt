import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useModo, useNivelMfa, usePerfilAcesso, useSair, useSessao } from '../lib/hooks';
import { ProvedorEspacoAtivo } from '../lib/espacoAtivo';
import { decidirOnboarding, lerMarcaOnboarding } from '../lib/onboarding';
import { mensagemPortaErrada, podeEntrar } from '../lib/modo';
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
 *     espaço pessoal, 0026), e expulsar no escuro afirmaria algo FALSO sobre a
 *     conta da pessoa (achado I2).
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
 * abaixo). No gate de SENHA ela fica de fora de UM ramo só:
 *   · marca CONFIRMADA (`senhaProvisoria: true`) → redireciona `/compartilhar`
 *     como qualquer outra rota, e o payload que o service worker guardou se
 *     perde. Deliberado: a senha provisória é sempre de uma conta ACABADA de
 *     provisionar (`registrar_provisionamento_funcionario`, 0029) e o Share
 *     Target exige um PWA já instalado e registrado — coincidir os dois no
 *     mesmo instante é desprezível. Não vale a exceção extra que o onboarding
 *     precisou (ali o custo de perder o payload é diário, não raríssimo).
 *   · NÃO CONFIRMADO → NÃO redireciona `/compartilhar`, porque ali o custo é
 *     certo (um boleto real, já capturado, descartado para sempre) contra um
 *     palpite sobre uma conta que provavelmente nem tem senha provisória.
 *
 * ⚠️ O QUE ESSA EXCEÇÃO DEIXA PASSAR — dito com precisão, porque "adiamento de
 * uma navegação" subestima o caso (achado 4, rodada 2): entre o adiamento cabe
 * uma ESCRITA. `CompartilharPage` chama `criar.mutate(...)` e GRAVA uma
 * transação. Ou seja, alguém com senha provisória cuja leitura de `perfis`
 * falhe consegue lançar um gasto antes de trocar a senha. E não há rede
 * embaixo: **nenhuma policy usa `senha_provisoria`** — a 0026 só cria a coluna
 * e o gatilho que a limpa, e nada no banco consulta essa marca para autorizar
 * coisa alguma. Neste caminho o CLIENTE é a única barreira, e aqui ela está
 * deliberadamente aberta. Trocar isto por fail-closed total é uma linha
 * (remover `&& pathname !== paths.compartilhar`); o que se paga é o boleto
 * descartado. Fixado por teste em `visual/troca-senha.spec.ts`
 * ("/compartilhar"), nos dois ramos.
 *
 * É também o GATE DO ONBOARDING (T7). Ele mora aqui, DEPOIS do gate de MFA, e
 * a decisão vem de `decidirOnboarding` — uma marca deixada pelo cadastro, nunca
 * `perfis.cpf is null`. Usuário antigo não tem a marca e não vê nada novo (ver
 * o cabeçalho de `lib/onboarding.ts` para o porquê disso ser inegociável).
 */
export function ProtectedRoute() {
  const { data: sessao, isLoading } = useSessao();
  const { data: nivel, isLoading: carregandoNivel } = useNivelMfa();
  const modo = useModo();
  const {
    data: perfilAcesso,
    isLoading: carregandoPerfilAcesso,
    isError: erroPerfilAcesso,
  } = usePerfilAcesso();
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
  const tipoConta = erroPerfilAcesso ? null : (perfilAcesso?.tipoConta ?? null);
  const perfilNaoConfirmado = tipoConta === null;

  // PORTA — fail-OPEN: sem saber o tipo da conta, não expulsa em porta nenhuma.
  // Correto porque a porta é só MENSAGEM (quem protege é o banco), e expulsar
  // no escuro afirmaria algo falso sobre a conta da pessoa (achado I2).
  if (tipoConta !== null && !podeEntrar(modo, tipoConta)) {
    mensagemExpulsao.current = mensagemPortaErrada(modo);
    return <PortaErrada mensagem={mensagemExpulsao.current} />;
  }

  // SENHA — fail-CLOSED: "não confirmei a marca" responde igual a "a marca está
  // lá". É o único mecanismo que cumpre a promessa feita ao admin e não tem
  // backstop no banco (ver o cabeçalho), então no escuro ele fecha.
  //
  // Com UMA exceção, e SÓ no ramo do NÃO-CONFIRMADO: `/compartilhar`. Com a
  // marca CONFIRMADA o custo é um payload que quase nunca existe; no escuro o
  // custo é certo (um boleto real, já capturado pelo service worker, e esta é
  // a única passagem que o consome) contra um palpite sobre uma conta que
  // provavelmente nem tem senha provisória. Ver o cabeçalho para o que essa
  // exceção deixa passar — inclusive uma ESCRITA.
  const precisaTrocarSenha =
    (perfilNaoConfirmado && pathname !== paths.compartilhar) ||
    perfilAcesso?.senhaProvisoria === true;
  if (precisaTrocarSenha && pathname !== paths.trocarSenha) {
    return <Navigate to={paths.trocarSenha} replace />;
  }

  // A marca é lida A CADA RENDER, de propósito: a `OnboardingPage` a apaga no
  // primeiro render dela, e é isso que impede o desvio de se repetir para
  // sempre. Memoizar aqui devolveria a pessoa ao onboarding em toda navegação.
  // `/compartilhar` fica de fora: sequestrar um boleto compartilhado para o
  // onboarding perderia o payload guardado pelo service worker.
  const caminho =
    pathname === paths.onboarding || pathname === paths.compartilhar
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
