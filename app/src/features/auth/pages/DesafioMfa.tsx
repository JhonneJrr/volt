import { useState } from 'react';
import type { FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useFatoresMfa, useSair, useVerificarMfa } from '../../../lib/hooks';

/**
 * Tela de desafio do 2º fator (MFA/TOTP). Exibida pelo `ProtectedRoute` quando a
 * sessão está em AAL1 mas o usuário tem um fator verificado (AAL2 exigido). Ao
 * confirmar o código do app autenticador, a sessão sobe para AAL2 e o gate libera
 * o app. Fora da casca de navegação, no mesmo clima glass do Login.
 */
export function DesafioMfa() {
  const { data: fatores, isLoading: carregandoFatores, isError: erroFatores, refetch } = useFatoresMfa();
  const verificar = useVerificarMfa();
  const sair = useSair();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ajuda, setAjuda] = useState(false);

  const fator = fatores?.[0];

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    if (!fator) return;
    try {
      await verificar.mutateAsync({ factorId: fator.id, code: codigo });
      // Sucesso: o onSuccess do hook invalida o AAL → o gate re-renderiza e libera.
    } catch {
      setErro('Código inválido ou expirado. Tente o código atual do seu app autenticador.');
      setCodigo('');
    }
  }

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
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-glass border border-border-glass bg-surface shadow-accent-glow">
            <ShieldCheck className="h-7 w-7 text-accent" strokeWidth={2} aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">Verificação em duas etapas</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Digite o código de 6 dígitos do seu app autenticador (Google Authenticator, Authy…).
          </p>
        </div>

        {erroFatores ? (
          <div className="flex flex-col gap-3 text-center">
            <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
              Não foi possível carregar seu fator de segurança. Verifique a conexão.
            </p>
            <Button variant="secondary" fullWidth onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={aoEnviar}>
            <Input
              label="Código de verificação"
              type="text"
              name="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              /* autoFocus intencional: tela de passo único, aberta por ação do próprio usuário — não é autofocus de carregamento de página. */
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              maxLength={6}
              placeholder="000000"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />

            {erro && (
              <p
                role="alert"
                className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
              >
                {erro}
              </p>
            )}

            <Button
              type="submit"
              fullWidth
              size="lg"
              disabled={codigo.length !== 6 || !fator || carregandoFatores || verificar.isPending}
            >
              {verificar.isPending ? 'Verificando…' : carregandoFatores ? 'Carregando…' : 'Verificar'}
            </Button>
          </form>
        )}

        <div className="mt-6 text-center text-sm text-text-secondary">
          <button
            type="button"
            onClick={() => setAjuda((v) => !v)}
            className="font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            Perdi o acesso ao autenticador
          </button>
          {ajuda ? (
            <p className="mt-3 rounded-control border border-border-glass bg-surface px-3 py-2 text-left text-xs text-text-secondary">
              Para recuperar o acesso, remova o fator de 2FA no painel do Supabase
              (Authentication → Users → sua conta) ou por SQL. Depois entre só com a senha e ative o
              2FA de novo em Ajustes.
            </p>
          ) : null}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => void sair.mutateAsync()}
              className="text-xs text-text-muted underline-offset-2 hover:text-text-secondary hover:underline"
            >
              Sair e voltar ao login
            </button>
          </div>
        </div>
      </GlassCard>
    </main>
  );
}
