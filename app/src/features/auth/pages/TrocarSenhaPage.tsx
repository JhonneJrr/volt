import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useModo, usePerfilAcesso, useSair, useTrocarSenha } from '../../../lib/hooks';
import { paths } from '../../../routes/paths';
import { DICA_POLITICA_SENHA, SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../senhaPolitica';

/**
 * Gate da troca obrigatória de senha (Task 8, spec D5). Alcançada pelo redirect
 * do `ProtectedRoute`, e enquanto o gate estiver fechado esta é a ÚNICA tela
 * que o guard deixa passar (ver o cabeçalho de `routes/ProtectedRoute.tsx`).
 * Por isso ela NÃO tem link nenhum para o resto do app: sai daqui quem troca a
 * senha, ou quem clica em "Sair" (que não é atalho — sem sessão, o app inteiro
 * fica atrás do gate de novo).
 *
 * ── DOIS ESTADOS, porque o guard fecha por DUAS razões diferentes ───────────
 * Achados N1 e 3 da rodada de correção 2. Desde a unificação do N2, o gate
 * também fecha quando a leitura de `perfis` NÃO foi confirmada — e aí o
 * produto não sabe se esta pessoa tem senha provisória:
 *
 *   1. marca CONFIRMADA (`senhaProvisoria: true`) → o formulário, com o texto
 *      afirmativo ("Você entrou com a senha provisória"). Aqui a afirmação é
 *      verdadeira.
 *   2. NÃO CONFIRMADA (`tipoConta === null`, ou a leitura falhou) → **nenhum
 *      formulário**. Duas razões, e a segunda é a que importa:
 *      · não se pode afirmar o que não se sabe (achado 3) — o texto do estado
 *        1 seria falso para quem só pegou uma falha de rede;
 *      · trocar a senha NÃO CONSERTA uma leitura de `perfis` que falhou. O
 *        `onSuccess` de `useTrocarSenha` refetcha o perfil; se a leitura
 *        continuar falhando, `isError` persiste, o gate segue fechado e a
 *        pessoa volta para esta mesma tela — tendo trocado a senha À TOA.
 *        Esse era o LAÇO do achado N1. Oferecer o formulário aqui é convidar
 *        para um gesto inútil, então a saída é "Tentar de novo" (refetch) e
 *        "Sair".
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
  const perfil = usePerfilAcesso();

  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Esta tela é a ÚNICA que o guard renderiza sem esperar a leitura de
  // `perfis` terminar (ver o comentário em `ProtectedRoute.tsx` sobre o ciclo
  // de montar/desmontar). Ou seja: a espera é responsabilidade daqui.
  // `isLoading` só é `true` na PRIMEIRA leitura — depois de um erro, um
  // refetch mantém `status: 'error'` e aparece em `isFetching`, não aqui. Sem
  // este estado, a primeira renderização piscaria "não foi possível
  // verificar" antes de a leitura sequer ter tido chance.
  const carregandoPerfil = perfil.isLoading;
  // MESMA regra do guard (`ProtectedRoute.tsx`): `tipoConta === null` é o sinal
  // único de "não confirmei o perfil". Se as duas divergirem, a pessoa vê uma
  // tela que não corresponde ao motivo pelo qual foi trazida até aqui.
  const perfilNaoConfirmado = perfil.isError || (perfil.data?.tipoConta ?? null) === null;
  const raizDoModo = modo === 'empresa' ? paths.empresaPainel : paths.gastos;

  // A OUTRA metade da saída do laço (N1): o guard só sabe mandar PARA cá, nunca
  // de volta. Quem chega aqui e, confirmado o perfil, não precisa trocar nada
  // (a leitura voltou pelo "Tentar de novo", ou a marca já tinha caído) seria
  // deixado numa tela sem propósito. Este efeito devolve a pessoa ao app.
  const jaPodeSair = !perfilNaoConfirmado && perfil.data?.senhaProvisoria === false;
  useEffect(() => {
    if (jaPodeSair) navigate(raizDoModo, { replace: true });
  }, [jaPodeSair, navigate, raizDoModo]);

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
      navigate(raizDoModo, { replace: true });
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
            {perfilNaoConfirmado && !carregandoPerfil ? (
              <ShieldAlert className="h-7 w-7 text-accent" strokeWidth={2} aria-hidden />
            ) : (
              <KeyRound className="h-7 w-7 text-accent" strokeWidth={2} aria-hidden />
            )}
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">
            {carregandoPerfil
              ? 'Verificando sua conta'
              : perfilNaoConfirmado
                ? 'Não foi possível verificar sua conta'
                : 'Crie sua senha'}
          </h1>
          {/* NADA de afirmação sobre senha provisória fora do estado
              CONFIRMADO (achado 3): sem ler `perfis`, o produto não sabe se
              esta pessoa tem a marca. Diz o que É verdade em cada estado. */}
          <p className="mt-1 text-sm text-text-secondary">
            {carregandoPerfil
              ? 'Só um instante.'
              : perfilNaoConfirmado
                ? 'Não conseguimos confirmar os dados da sua conta agora, então o acesso fica bloqueado por precaução. Isso costuma ser instabilidade momentânea.'
                : 'Você entrou com a senha provisória. Troque agora — a partir daqui, só você a conhece.'}
          </p>
        </div>

        {carregandoPerfil ? null : perfilNaoConfirmado ? (
          /* SEM formulário de senha (achado N1): trocar a senha não conserta
             uma leitura de `perfis` que falhou — o refetch do `onSuccess`
             falharia igual, o gate seguiria fechado, e a pessoa teria trocado
             a senha à toa antes de voltar para esta mesma tela. */
          <div className="flex flex-col gap-4">
            {erro && (
              <p
                role="alert"
                className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
              >
                {erro}
              </p>
            )}
            <Button
              type="button"
              fullWidth
              size="lg"
              onClick={() => void perfil.refetch()}
              disabled={perfil.isFetching}
              aria-busy={perfil.isFetching}
            >
              {perfil.isFetching ? 'Verificando…' : 'Tentar de novo'}
            </Button>
          </div>
        ) : (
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
        )}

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
