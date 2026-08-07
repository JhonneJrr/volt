import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useNivelMfa, useSessao } from '../lib/hooks';
import { ProvedorEspacoAtivo } from '../lib/espacoAtivo';
import { decidirOnboarding, lerMarcaOnboarding } from '../lib/onboarding';
import { lerConvite } from '../lib/convite';
import { DesafioMfa } from '../features/auth';
import { paths } from './paths';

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
 * É também o GATE DO ONBOARDING (T7). Ele mora aqui, DEPOIS do gate de MFA, e
 * a decisão vem de `decidirOnboarding` — uma marca deixada pelo cadastro, nunca
 * `perfis.cpf is null`. Usuário antigo não tem a marca e não vê nada novo (ver
 * o cabeçalho de `lib/onboarding.ts` para o porquê disso ser inegociável).
 */
export function ProtectedRoute() {
  const { data: sessao, isLoading } = useSessao();
  const { data: nivel, isLoading: carregandoNivel } = useNivelMfa();
  const { pathname } = useLocation();

  if (isLoading) return null;
  if (!sessao) return <Navigate to={paths.login} replace />;

  // Sessão existe: só libera após resolver o nível de MFA (evita flash do app antes do desafio).
  if (carregandoNivel) return null;
  // FAIL-CLOSED: só libera quando o nível foi determinado E não há 2º fator pendente.
  // Se o AAL não pôde ser lido (erro → `nivel` undefined), NÃO libera — mostra o desafio.
  const liberado = nivel != null && !(nivel.currentLevel === 'aal1' && nivel.nextLevel === 'aal2');
  if (!liberado) return <DesafioMfa />;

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

  // GATE DO CONVITE (T8), na mesma forma do gate acima e DEPOIS dele: quem
  // clicou num convite e ainda estava criando a conta termina primeiro de dizer
  // quem é. O token pode ter sido guardado minutos antes, noutra aba, antes do
  // login ou antes da confirmação de e-mail — é justamente por isso que a
  // decisão vem do `localStorage` e não da URL. Aqui só se LÊ: quem consome (e
  // apaga) é a `/convite`, uma vez só. Sem convite pendente, `lerConvite()`
  // devolve `null` e ninguém é desviado — usuário antigo continua sem ver nada
  // novo.
  const conviteEmEspera =
    pathname === paths.convite || pathname === paths.onboarding || pathname === paths.compartilhar
      ? null
      : lerConvite();
  if (conviteEmEspera !== null) {
    return <Navigate to={paths.convite} replace />;
  }

  return (
    <ProvedorEspacoAtivo>
      <Outlet />
    </ProvedorEspacoAtivo>
  );
}
