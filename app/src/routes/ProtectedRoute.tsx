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
    void sair.mutateAsync();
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
 * aqui, DEPOIS do gate de MFA e ANTES do onboarding, NESTA ORDEM — trocar a
 * senha estando na porta errada não pode ser possível:
 *   1. porta errada (`!podeEntrar`) → `signOut` + volta para o login com a
 *      mensagem. MENSAGEM, não segurança: quem protege é o vazio do outro
 *      lado (conta de trabalho não tem espaço pessoal, 0026).
 *   2. senha provisória → `paths.trocarSenha`, sem deixar passar para NENHUMA
 *      outra rota (nem onboarding, nem as abas) enquanto a marca não cair.
 * A checagem de porta vem PRIMEIRO: se ela barrasse depois da de senha, uma
 * conta de trabalho com senha provisória entrando pela porta pessoal
 * trocaria a senha antes de ser expulsa — a ordem existe para isso não
 * acontecer.
 *
 * `usePerfilAcesso` é DEFENSIVO no default (ver `obterPerfilAcesso` em
 * `lib/services/identidade.ts`): uma resposta inesperada cai em
 * `{ tipoConta: 'pessoal', senhaProvisoria: false }`, o mesmo default do
 * banco. Por isso, ao contrário do gate de MFA, este NÃO é fail-closed — e não
 * precisa ser: nenhuma garantia de dado depende dele.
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
  const { data: perfilAcesso, isLoading: carregandoPerfilAcesso } = usePerfilAcesso();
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

  // Porta e senha provisória (Task 8) — NESTA ORDEM. Ver o cabeçalho acima.
  if (carregandoPerfilAcesso) return null;
  if (perfilAcesso && !podeEntrar(modo, perfilAcesso.tipoConta)) {
    mensagemExpulsao.current = mensagemPortaErrada(modo);
    return <PortaErrada mensagem={mensagemExpulsao.current} />;
  }
  if (perfilAcesso?.senhaProvisoria && pathname !== paths.trocarSenha) {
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
