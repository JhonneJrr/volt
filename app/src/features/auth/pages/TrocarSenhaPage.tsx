import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useModo, useSair, useTrocarSenha } from '../../../lib/hooks';
import { paths } from '../../../routes/paths';
import { DICA_POLITICA_SENHA, SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../senhaPolitica';

/**
 * Gate da troca obrigatória de senha (Task 8, spec D5). Só é alcançada pelo
 * redirect do `ProtectedRoute` quando `perfis.senha_provisoria` é verdadeiro —
 * e enquanto isso for verdade, esta é a ÚNICA tela que o guard deixa passar
 * (ver o cabeçalho de `routes/ProtectedRoute.tsx`). Por isso ela NÃO tem link
 * nenhum para o resto do app: o único jeito de sair daqui é trocar a senha, ou
 * "Sair" e voltar ao login (que não é um atalho — sem sessão, o app inteiro
 * fica atrás do gate de novo).
 *
 * `senhaAtendePolitica` bloqueia ANTES da rede, como em `LoginPage`. No
 * sucesso, chama só `supabase.auth.updateUser({ password })` (pela camada de
 * `lib/`, em `useTrocarSenha`) — NUNCA escreve em `perfis.senha_provisoria`.
 * Quem limpa a marca é o gatilho da migration 0026, reagindo ao hash mudar de
 * verdade; é isso que impede alguém de "marcar como trocada" sem ter trocado.
 */
export function TrocarSenhaPage() {
  const modo = useModo();
  const navigate = useNavigate();
  const trocar = useTrocarSenha();
  const sair = useSair();

  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setErroSenha(null);

    if (!senhaAtendePolitica(senha)) {
      setErroSenha(DICA_POLITICA_SENHA);
      return;
    }

    try {
      await trocar.mutateAsync(senha);
      // Raiz do MODO, não `/gastos` fixo: uma conta de trabalho não tem
      // espaço pessoal (0026) — mandá-la para `/gastos` encontraria o vazio.
      navigate(modo === 'empresa' ? paths.empresaPainel : paths.gastos, { replace: true });
    } catch {
      setErro('Não foi possível trocar a senha agora. Tente de novo.');
    }
  }

  // Achado da revisão (Menor 2, rodada de correção 1): `useSair` lança em
  // erro (sem `onError`) — um `void sair.mutateAsync()` direto no `onClick`
  // vira rejeição não tratada, e a pessoa clica em "Sair" e não vê nada
  // acontecer. Reaproveita o mesmo `erro` do formulário: é a única tela sem
  // saída nenhuma além destes dois botões, então o feedback importa aqui mais
  // do que em qualquer outro "Sair" do app.
  async function aoSair() {
    setErro(null);
    try {
      await sair.mutateAsync();
    } catch {
      setErro('Não foi possível sair agora. Tente de novo.');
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
            <KeyRound className="h-7 w-7 text-accent" strokeWidth={2} aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">Crie sua senha</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Você entrou com a senha provisória. Troque agora — a partir daqui, só você a conhece.
          </p>
        </div>

        <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
          <Input
            label="Nova senha"
            type="password"
            name="senha"
            autoComplete="new-password"
            placeholder="••••••••"
            required
            minLength={SENHA_MIN_CARACTERES}
            value={senha}
            onChange={(e) => {
              setSenha(e.target.value);
              if (erroSenha) setErroSenha(null);
            }}
            hint={DICA_POLITICA_SENHA}
            error={erroSenha ?? undefined}
          />

          {erro && (
            <p
              role="alert"
              className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
            >
              {erro}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" disabled={trocar.isPending} aria-busy={trocar.isPending}>
            {trocar.isPending ? 'Trocando…' : 'Trocar senha'}
          </Button>
        </form>

        <div className="mt-6 flex justify-center">
          {/* Achado da revisão (Menor 3, rodada de correção 1): `text-xs` sem
              padding próprio media bem abaixo de 44px — e este é o ÚNICO outro
              controle da tela (sem link nenhum de escape). `min-h-11` (44px) +
              padding horizontal garantem o alvo tocável; provado por medição
              real (`boundingBox`) em `tests/visual/troca-senha.spec.ts`, não
              só pela classe. */}
          <button
            type="button"
            onClick={() => void aoSair()}
            className="inline-flex min-h-11 items-center justify-center px-4 text-center text-xs text-text-muted underline-offset-2 hover:text-text-secondary hover:underline"
          >
            Sair
          </button>
        </div>
      </GlassCard>
    </main>
  );
}
