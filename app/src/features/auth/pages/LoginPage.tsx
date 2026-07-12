import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useCadastrarComEmail, useEntrarComEmail, useSessao } from '../../../lib/hooks';
import { paths } from '../../../routes/paths';

type Modo = 'entrar' | 'cadastrar';

/**
 * Traduz os erros do Supabase Auth (em inglês) para mensagens amigáveis em pt-BR.
 * Casa por trechos estáveis da mensagem — o Supabase não expõe códigos de erro
 * consistentes o suficiente para depender só deles.
 */
function mensagemDeErro(erro: unknown, modo: Modo): string {
  const bruta = erro instanceof Error ? erro.message.toLowerCase() : '';

  if (bruta.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (bruta.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (bruta.includes('user already registered') || bruta.includes('already been registered'))
    return 'Já existe uma conta com este e-mail. Tente entrar.';
  if (bruta.includes('password should be at least'))
    return 'A senha precisa ter pelo menos 6 caracteres.';
  if (bruta.includes('unable to validate email') || bruta.includes('invalid email'))
    return 'E-mail inválido.';
  if (bruta.includes('rate limit') || bruta.includes('too many'))
    return 'Muitas tentativas. Aguarde um momento e tente de novo.';
  if (bruta.includes('network') || bruta.includes('fetch'))
    return 'Sem conexão com o servidor. Verifique sua internet.';

  return modo === 'entrar'
    ? 'Não foi possível entrar. Tente novamente.'
    : 'Não foi possível criar a conta. Tente novamente.';
}

/**
 * Tela de Login/Cadastro (Supabase Auth por e-mail/senha).
 * Alterna entre entrar e criar conta, consome os hooks de `useAuth` e, no sucesso,
 * leva para a aba Gastos. Estilo glass, centralizado e responsivo.
 */
export function LoginPage() {
  const { data: sessao, isLoading: carregandoSessao } = useSessao();
  const navigate = useNavigate();

  const [modo, setModo] = useState<Modo>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const entrar = useEntrarComEmail();
  const cadastrar = useCadastrarComEmail();
  const enviando = entrar.isPending || cadastrar.isPending;

  // Já autenticado (ou acabou de logar): sai da tela pública de login.
  if (!carregandoSessao && sessao) return <Navigate to={paths.gastos} replace />;

  function trocarModo(proximo: Modo) {
    setModo(proximo);
    setErro(null);
    setAviso(null);
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setAviso(null);

    const credenciais = { email: email.trim(), senha };

    try {
      if (modo === 'entrar') {
        await entrar.mutateAsync(credenciais);
        navigate(paths.gastos, { replace: true });
        return;
      }

      const resultado = await cadastrar.mutateAsync(credenciais);
      // Se a confirmação de e-mail estiver ativa, não há sessão ainda.
      if (resultado.session) {
        navigate(paths.gastos, { replace: true });
      } else {
        setAviso('Conta criada! Enviamos um link de confirmação para o seu e-mail.');
        setModo('entrar');
      }
    } catch (e) {
      setErro(mensagemDeErro(e, modo));
    }
  }

  const ehEntrar = modo === 'entrar';

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-10">
      {/* Brilhos de fundo — coerentes com o clima glass, sem competir com o card. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full bg-accent/25 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -right-24 h-80 w-80 rounded-full bg-accent/15 blur-[120px]"
      />

      <GlassCard strong padding="lg" className="w-full max-w-sm">
        {/* Branding */}
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-glass border border-border-glass bg-surface shadow-accent-glow">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-7 w-7 text-accent"
              aria-hidden
            >
              <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2" />
              <path d="M3 7h16a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-3a2 2 0 0 1 0-4" />
            </svg>
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">Meus Gastos</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {ehEntrar ? 'Entre para acompanhar suas finanças.' : 'Crie sua conta e comece agora.'}
          </p>
        </div>

        {/* Alternância Entrar / Criar conta */}
        <div
          role="tablist"
          aria-label="Escolha entre entrar ou criar conta"
          className="mb-6 grid grid-cols-2 gap-1 rounded-control border border-border-glass bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={ehEntrar}
            onClick={() => trocarModo('entrar')}
            className={`h-9 rounded-[calc(var(--radius-control)-2px)] text-sm font-medium transition-colors ${
              ehEntrar ? 'bg-accent-strong text-accent-contrast' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!ehEntrar}
            onClick={() => trocarModo('cadastrar')}
            className={`h-9 rounded-[calc(var(--radius-control)-2px)] text-sm font-medium transition-colors ${
              !ehEntrar ? 'bg-accent-strong text-accent-contrast' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Criar conta
          </button>
        </div>

        <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
          <Input
            label="E-mail"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="voce@exemplo.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <Input
            label="Senha"
            type="password"
            name="senha"
            autoComplete={ehEntrar ? 'current-password' : 'new-password'}
            placeholder="••••••••"
            required
            minLength={6}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            hint={ehEntrar ? undefined : 'Pelo menos 6 caracteres.'}
          />

          {erro && (
            <p
              role="alert"
              className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
            >
              {erro}
            </p>
          )}

          {aviso && (
            <p
              role="status"
              className="rounded-control border border-positive/40 bg-positive/10 px-3 py-2 text-sm text-positive"
            >
              {aviso}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Aguarde…' : ehEntrar ? 'Entrar' : 'Criar conta'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-text-secondary">
          {ehEntrar ? 'Ainda não tem conta?' : 'Já tem uma conta?'}{' '}
          <button
            type="button"
            onClick={() => trocarModo(ehEntrar ? 'cadastrar' : 'entrar')}
            className="font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            {ehEntrar ? 'Criar conta' : 'Entrar'}
          </button>
        </p>
      </GlassCard>
    </main>
  );
}
