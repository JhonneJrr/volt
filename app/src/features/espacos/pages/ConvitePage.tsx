import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { useAceitarConvite } from '../../../lib/hooks';
import { useEspacoAtivo, useEspacos } from '../../../lib/espacoAtivoContexto';
import { consumirConvite } from '../../../lib/convite';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { paths } from '../../../routes/paths';
import type { UUID } from '../../../types';

type Estado =
  | { tipo: 'consumindo' }
  | { tipo: 'ok'; espacoId: UUID }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'sem-token' };

/**
 * `/convite` — onde o convite VIRA acesso.
 *
 * Rota protegida (dentro do `ProtectedRoute`, atrás do gate de MFA): a RPC
 * `aceitar_convite` exige `auth.uid()`. Quem chega sem sessão é desviado para o
 * login pelo próprio guard, e volta para cá sozinho depois de entrar — o gate de
 * convite do `ProtectedRoute` reencontra o token guardado.
 *
 * ── USO ÚNICO sob StrictMode ────────────────────────────────────────────────
 * `aceitar_convite` só funciona uma vez; a segunda chamada devolve "Convite
 * inválido ou expirado". Em desenvolvimento o React monta, desmonta e remonta
 * cada componente, disparando os efeitos DUAS vezes — chamar a RPC direto no
 * efeito faria todo convite parecer queimado no primeiro uso.
 *
 * Duas travas, e a segunda é a que realmente segura:
 * 1. `iniciado` (ref): protege contra o efeito duplo da MESMA instância.
 * 2. `consumirConvite()`: LÊ E APAGA a chave do `localStorage` antes de chamar
 *    qualquer coisa. Qualquer segunda passagem — outra instância, remount de
 *    rota, duas abas — encontra `null` e não chama nada.
 * O token continua vivo em memória (`tokenRef`) só para o botão "Tentar de
 * novo": se a falha foi de REDE, a RPC nunca rodou e o convite continua válido
 * no banco — seria cruel exigir um código novo por causa de um sinal fraco.
 *
 * ── Estética ────────────────────────────────────────────────────────────────
 * Mesma casca de Login e Onboarding (canvas com blobs, uma boia de vidro): é a
 * tela seguinte ao link do WhatsApp e precisa parecer o mesmo produto. Fora do
 * `AppShell`, logo fora da Maré. Nada anima.
 */
export function ConvitePage() {
  const navigate = useNavigate();
  const aceitar = useAceitarConvite();
  const { setEspacoId } = useEspacoAtivo();
  const { data: espacos } = useEspacos();

  const [estado, setEstado] = useState<Estado>({ tipo: 'consumindo' });
  const iniciado = useRef(false);
  const tokenRef = useRef<string | null>(null);
  // A mutação e o `setEspacoId` mudam de identidade entre renders; os refs
  // mantêm `consumir` — e portanto o efeito — com dependências estáveis (mesmo
  // recurso do `onCloseRef` em `gastos/components/Dialog.tsx`).
  const aceitarRef = useRef(aceitar);
  aceitarRef.current = aceitar;
  const setEspacoRef = useRef(setEspacoId);
  setEspacoRef.current = setEspacoId;

  const consumir = useCallback((token: string) => {
    setEstado({ tipo: 'consumindo' });
    aceitarRef.current
      .mutateAsync(token)
      .then((espacoId) => {
        // A lista de espaços já foi refeita pelo hook (ele ESPERA o refetch),
        // então o provider não descarta o espaço novo.
        setEspacoRef.current(espacoId);
        setEstado({ tipo: 'ok', espacoId });
      })
      .catch((e: unknown) => setEstado({ tipo: 'erro', mensagem: mensagemDoBanco(e) }));
  }, []);

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;

    const token = consumirConvite();
    tokenRef.current = token;
    if (token === null) {
      setEstado({ tipo: 'sem-token' });
      return;
    }
    consumir(token);
  }, [consumir]);

  const nomeDoEspaco =
    estado.tipo === 'ok'
      ? (espacos?.find((e) => e.id === estado.espacoId)?.nome ?? 'sua nova empresa')
      : null;

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full bg-accent/25 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -right-24 h-80 w-80 rounded-full bg-accent/15 blur-[120px]"
      />

      <GlassCard strong padding="lg" className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-glass border border-border-glass bg-surface shadow-accent-glow">
            <Zap className="h-6 w-6 text-accent" strokeWidth={2} aria-hidden />
          </span>

          {estado.tipo === 'consumindo' && (
            <>
              <h1 className="mt-4 text-2xl font-semibold text-text-primary">Entrando…</h1>
              <p role="status" className="mt-1 text-sm text-text-secondary">
                Conferindo seu convite.
              </p>
            </>
          )}

          {estado.tipo === 'ok' && (
            <>
              <h1 className="mt-4 text-2xl font-semibold text-text-primary">Você entrou</h1>
              <p className="mt-1 text-sm text-text-secondary">
                Agora você tem acesso ao caixa de <strong className="text-text-primary">{nomeDoEspaco}</strong>.
                Seu dinheiro pessoal continua separado, no espaço Pessoal.
              </p>
            </>
          )}

          {estado.tipo === 'erro' && (
            <>
              <h1 className="mt-4 text-2xl font-semibold text-text-primary">Não deu para entrar</h1>
              <p
                role="alert"
                className="mt-3 w-full rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
              >
                {estado.mensagem}
              </p>
              <p className="mt-3 text-sm text-text-secondary">
                Cada convite serve para uma pessoa e vale 7 dias. Peça um código novo a quem te
                convidou.
              </p>
            </>
          )}

          {estado.tipo === 'sem-token' && (
            <>
              <h1 className="mt-4 text-2xl font-semibold text-text-primary">Nenhum convite aqui</h1>
              <p className="mt-1 text-sm text-text-secondary">
                O link do convite não trouxe nenhum código — ou ele já foi usado neste aparelho.
                Peça o link de novo a quem te convidou.
              </p>
            </>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {estado.tipo === 'ok' && (
            <Button fullWidth size="lg" onClick={() => navigate(paths.gastos, { replace: true })}>
              Ver o caixa da empresa
            </Button>
          )}

          {estado.tipo === 'erro' && tokenRef.current !== null && (
            <Button
              fullWidth
              size="lg"
              disabled={aceitar.isPending}
              aria-busy={aceitar.isPending}
              onClick={() => consumir(tokenRef.current as string)}
            >
              Tentar de novo
            </Button>
          )}

          {estado.tipo !== 'ok' && (
            <Button
              variant="ghost"
              fullWidth
              onClick={() => navigate(paths.gastos, { replace: true })}
              disabled={estado.tipo === 'consumindo'}
            >
              Ir para o app
            </Button>
          )}
        </div>
      </GlassCard>
    </main>
  );
}
