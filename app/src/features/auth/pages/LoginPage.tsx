import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useCadastrarComEmail, useEntrarComEmail, useModo, useSessao } from '../../../lib/hooks';
import { marcarOnboarding } from '../../../lib/onboarding';
import { paths, raizDoModo } from '../../../routes/paths';
import { SENHA_MIN_CARACTERES, senhaAtendePolitica, DICA_POLITICA_SENHA } from '../senhaPolitica';
import { mensagemDeErro } from '../erroAuth';

type Modo = 'entrar' | 'cadastrar';

/**
 * Tela de Login/Cadastro (Supabase Auth por e-mail/senha).
 * Alterna entre entrar e criar conta, consome os hooks de `useAuth` e, no sucesso,
 * leva para a aba Gastos. Estilo glass, centralizado e responsivo.
 */
export function LoginPage() {
  const { data: sessao, isLoading: carregandoSessao } = useSessao();
  const navigate = useNavigate();
  const location = useLocation();

  // Modo da PORTA (Task 8/9a: `lib/modo.ts`) — não confundir com `modo`/`setModo`
  // abaixo, que é o alternador local Entrar × Criar conta desta MESMA tela.
  const modoPorta = useModo();
  const destino = raizDoModo(modoPorta);

  const [modo, setModo] = useState<Modo>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const senhaRef = useRef<HTMLInputElement>(null);

  // A porta errada (Task 8, `routes/ProtectedRoute.tsx`): quem chega aqui
  // expulso da porta errada traz a explicação no `state` da navegação, não em
  // query string — some assim que a pessoa navega para outro lugar (o próximo
  // `navigate`/link não carrega este `state` adiante).
  const mensagemPorta = (location.state as { mensagem?: string } | null)?.mensagem ?? null;

  const entrar = useEntrarComEmail();
  const cadastrar = useCadastrarComEmail();
  const enviando = entrar.isPending || cadastrar.isPending;

  // Já autenticado (ou acabou de logar): sai da tela pública de login.
  //
  // EXCETO com `mensagemPorta`: a porta errada (Task 8) navega para cá ANTES
  // de o `signOut` (assíncrono) terminar de limpar a sessão — de propósito,
  // ver o cabeçalho de `PortaErrada` em `ProtectedRoute.tsx`. Sem esta
  // exceção, `sessao` ainda estaria (momentaneamente) preenchida quando esta
  // tela monta, e esta guarda mandaria de volta para `/gastos` NUMA SEGUNDA
  // navegação sem `state`, perdendo a mensagem no caminho.
  if (!carregandoSessao && sessao && !mensagemPorta) return <Navigate to={destino} replace />;

  function trocarModo(proximo: Modo) {
    setModo(proximo);
    setErro(null);
    setAviso(null);
    setErroSenha(null);
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setAviso(null);
    setErroSenha(null);

    if (modo === 'cadastrar' && !senhaAtendePolitica(senha)) {
      setErroSenha(DICA_POLITICA_SENHA);
      senhaRef.current?.focus();
      return;
    }

    const credenciais = { email: email.trim(), senha };

    try {
      if (modo === 'entrar') {
        await entrar.mutateAsync(credenciais);
        // Raiz do MODO da porta, não `/gastos` fixo: uma conta de trabalho não
        // tem espaço pessoal (0026) — mandá-la para `/gastos` encontraria o
        // vazio (Task 9a, item 3).
        navigate(destino, { replace: true });
        return;
      }

      const resultado = await cadastrar.mutateAsync(credenciais);

      // O Supabase esconde usuário existente (proteção anti-enumeração): devolve
      // "sucesso" sem sessão e com identities vazio.
      if (resultado.user && !resultado.session && resultado.user.identities?.length === 0) {
        setErro('Já existe uma conta com este e-mail. Tente entrar.');
        setModo('entrar');
        return;
      }

      // A conta nasceu. A marca leva ao onboarding pós-cadastro (identidade da
      // pessoa): com confirmação de e-mail ativa (o caso de produção) a pessoa
      // é devolvida ao modo "entrar" e só volta depois de clicar no link —
      // possivelmente em outra aba. Estado de React não sobreviveria a isso; o
      // localStorage sobrevive.
      //
      // Sempre 'pessoal' (T9b): o cadastro por este login não oferece mais a
      // escolha "pessoal × criar empresa" — quem chega aqui está criando conta
      // pessoal, ponto. Quem quer abrir empresa vai pela porta de empresa
      // (`LoginEmpresaPage`/`CadastroEmpresaPage`, `volt-empresa.vercel.app`),
      // que tem o próprio fluxo dedicado e não passa por este `marcarOnboarding`.
      marcarOnboarding('pessoal');

      // Se a confirmação de e-mail estiver ativa, não há sessão ainda.
      if (resultado.session) {
        navigate(`${paths.onboarding}?caminho=pessoal`, { replace: true });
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
            <Zap className="h-7 w-7 text-accent" strokeWidth={2} aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">Volt</h1>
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
            ref={senhaRef}
            label="Senha"
            type="password"
            name="senha"
            autoComplete={ehEntrar ? 'current-password' : 'new-password'}
            placeholder="••••••••"
            required
            minLength={ehEntrar ? undefined : SENHA_MIN_CARACTERES}
            value={senha}
            onChange={(e) => {
              setSenha(e.target.value);
              if (erroSenha) setErroSenha(null);
            }}
            hint={ehEntrar ? undefined : DICA_POLITICA_SENHA}
            error={erroSenha ?? undefined}
          />

          {mensagemPorta && (
            <p
              role="alert"
              className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
            >
              {mensagemPorta}
            </p>
          )}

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
