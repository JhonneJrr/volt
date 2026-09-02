import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input } from '../../../components/ui';
import { DICA_POLITICA_SENHA, SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../senhaPolitica';

/**
 * O formulário de "nova senha" — UM lugar para a política (fase Perfil,
 * 02/09/2026). Nasceu de dentro de `TrocarSenhaPage` (o gate da senha
 * provisória) e agora serve também o cartão "Senha" de `/empresa/perfil`.
 * `senhaAtendePolitica` barra ANTES da rede; quem grava é quem chama
 * (`useTrocarSenha`, via `aoTrocar`). Nunca escreve em `perfis` — quem limpa
 * a marca de senha provisória é o gatilho da 0026, reagindo ao hash mudar.
 */
export function FormularioNovaSenha({
  aoTrocar,
  aoConcluir,
  rotuloBotao = 'Trocar senha',
}: {
  aoTrocar: (senha: string) => Promise<void>;
  aoConcluir: () => void;
  rotuloBotao?: string;
}) {
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setErroSenha(null);

    if (!senhaAtendePolitica(senha)) {
      setErroSenha(DICA_POLITICA_SENHA);
      return;
    }

    setEnviando(true);
    try {
      await aoTrocar(senha);
      setSenha('');
      aoConcluir();
    } catch {
      setErro('Não foi possível trocar a senha agora. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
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

      <Button type="submit" fullWidth size="lg" disabled={enviando} aria-busy={enviando}>
        {enviando ? 'Trocando…' : rotuloBotao}
      </Button>
    </form>
  );
}
