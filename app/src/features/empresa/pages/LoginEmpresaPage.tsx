import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button, Input } from '../../../components/ui';
import { useEntrarComEmail, useModo, useSessao } from '../../../lib/hooks';
import { paths, raizDoModo } from '../../../routes/paths';
import { mensagemDeErro } from '../../auth/erroAuth';
import { PainelRecepcao } from '../components/PainelRecepcao';

/**
 * Login da Recepção (T9b, direção "Recepção" / spec D12) — a cara da porta de
 * empresa. `volt-empresa.vercel.app` mostrava o login PESSOAL até esta task;
 * esta é a tela que corrige isso.
 *
 * A tela do mockup, não uma interpretação dela:
 * `docs/superpowers/mockups/2026-08-15-empresa/recepcao-clara-desktop.html`.
 *
 * ── "Esqueci minha senha" NÃO está aqui, e é deliberado ─────────────────────
 * O mockup mostra o link, mas não existe hoje NENHUM mecanismo de
 * autoatendimento de troca de senha nesta base — nem o `LoginPage` pessoal
 * tem um. Prometer um clique que não leva a lugar nenhum é exatamente o
 * defeito que este projeto já pagou caro para aprender a evitar (9 casos numa
 * fase só, ver `docs/.../texto-que-promete-o-que-nao-existe`). Construir um
 * fluxo de recuperação de senha de verdade é trabalho de outra task — aqui o
 * caminho para quem esqueceu a senha é o mesmo que o painel já promete no
 * rodapé: falar com o administrador. Ver o relatório da T9b para os detalhes.
 */
export function LoginEmpresaPage() {
  const { data: sessao, isLoading: carregandoSessao } = useSessao();
  const navigate = useNavigate();
  const modo = useModo();
  const destino = raizDoModo(modo);

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const entrar = useEntrarComEmail();

  if (!carregandoSessao && sessao) return <Navigate to={destino} replace />;

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);

    try {
      await entrar.mutateAsync({ email: email.trim(), senha });
      navigate(destino, { replace: true });
    } catch (e) {
      setErro(mensagemDeErro(e, 'entrar'));
    }
  }

  return (
    <main
      data-recepcao
      className="relative flex min-h-dvh items-center justify-center bg-canvas px-4 py-10"
    >
      <div
        data-recepcao-cartao
        className="flex w-full max-w-[860px] flex-col overflow-hidden rounded-[10px] border border-border-glass bg-surface-strong shadow-glass-lg lg:flex-row"
      >
        <PainelRecepcao variante="login" />

        <div className="flex flex-1 flex-col justify-center gap-6 p-7 sm:p-9">
          <div>
            <h1 className="text-[19px] font-bold tracking-[-0.01em] text-text-primary">Entrar</h1>
            <p className="mt-1 text-sm text-text-secondary">
              Use o e-mail que a sua empresa cadastrou.
            </p>
          </div>

          <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
            <Input
              label="E-mail"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              placeholder="voce@suaempresa.com.br"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Input
              label="Senha"
              type="password"
              name="senha"
              autoComplete="current-password"
              placeholder="••••••••"
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />

            {erro && (
              <p
                role="alert"
                className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
              >
                {erro}
              </p>
            )}

            <Button type="submit" fullWidth size="lg" disabled={entrar.isPending} aria-busy={entrar.isPending}>
              {entrar.isPending ? 'Aguarde…' : 'Entrar'}
            </Button>
          </form>

          <div className="flex justify-center">
            <Link
              to={paths.cadastroEmpresa}
              className="flex min-h-11 items-center px-2 text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              Cadastrar minha empresa
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
