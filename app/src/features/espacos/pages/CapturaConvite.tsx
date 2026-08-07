import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { guardarConvite } from '../../../lib/convite';
import { paths } from '../../../routes/paths';

/**
 * `/convite/:token` — a rota que o link do WhatsApp abre.
 *
 * Ela faz UMA coisa: guarda o token no `localStorage` e sai de cena. Nenhuma
 * chamada ao banco acontece aqui.
 *
 * ── Por que ela é PÚBLICA, se o plano diz "dentro do ProtectedRoute" ────────
 * Porque o convite chega para quem, em geral, ainda NÃO tem sessão. Dentro do
 * `ProtectedRoute`, a primeira coisa que aconteceria seria um `Navigate` para o
 * `/login` — e a URL, junto com o token, evaporaria antes de qualquer código
 * nosso rodar. O que o plano protege é o CONSUMO (que exige `auth.uid()` e não
 * pode acontecer antes do gate de MFA), e esse continua protegido: quem chama
 * `aceitar_convite` é `/convite`, dentro do `ProtectedRoute`. Aqui só se escreve
 * uma string no navegador de quem clicou.
 *
 * Depois de guardar, manda para `/convite`. Sem sessão, o próprio
 * `ProtectedRoute` desvia para o login — e o token, que agora mora no
 * `localStorage`, sobrevive ao login, ao cadastro e ao redirect da confirmação
 * de e-mail (que devolve a pessoa para a raiz do app, em outra aba).
 */
export function CapturaConvite() {
  const { token } = useParams();
  const [guardado, setGuardado] = useState(false);

  // Guardar ANTES de navegar. O efeito rodar duas vezes (StrictMode) é
  // inofensivo: escrever a mesma chave duas vezes dá no mesmo.
  useEffect(() => {
    if (token !== undefined && token !== '') guardarConvite(token);
    setGuardado(true);
  }, [token]);

  if (!guardado) return null;
  return <Navigate to={paths.convite} replace />;
}
