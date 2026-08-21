import { useEffect, useRef, useState } from 'react';
import { useSessao } from './useAuth';
import { lerDadosPendentes } from '../cadastroEmpresa';
import { servicoIdentidade } from '../services';
import { mensagemDoBanco } from '../onboarding';
import type { UUID } from '../../types';

export type EstadoCadastroPendente = 'ocioso' | 'concluindo' | 'concluido' | 'sem-dados' | 'falhou';

/**
 * Conclui sozinho, no PRIMEIRO LOGIN, o cadastro de empresa que a Recepção
 * começou antes da confirmação de e-mail.
 *
 * Antes disto o app repetia os cinco campos que a pessoa já tinha digitado —
 * o dono testou e apontou a redundância em 2026-08-21. Os dados vieram presos à
 * conta pelo `user_metadata` do `signUp` (ver `lib/cadastroEmpresa.ts`).
 *
 * ── A trava de execução única não é zelo, é necessidade ─────────────────────
 * `criar_espaco_empresa` NÃO é idempotente: duas chamadas criam dois espaços,
 * e a segunda ainda consome o teto de contas da 0029. Em React, um efeito pode
 * rodar duas vezes (StrictMode em dev) e o componente pode re-renderizar no
 * meio da chamada. O `ref` fecha antes do `await`, e não depois — fechar depois
 * deixa exatamente a janela que se quer evitar.
 *
 * ── Falha FECHADO ───────────────────────────────────────────────────────────
 * Sem metadado, com metadado incompleto, ou se qualquer RPC recusar, este hook
 * NÃO insiste: devolve `sem-dados`/`falhou` e quem chama mostra o formulário
 * manual. Uma tentativa em laço bateria no teto de contas e deixaria a pessoa
 * sem nada e sem explicação.
 */
export function useCadastroPendente(
  habilitado: boolean,
  aoConcluir: () => void,
): { estado: EstadoCadastroPendente; erro: string | null } {
  const { data: sessao } = useSessao();
  const [estado, setEstado] = useState<EstadoCadastroPendente>('ocioso');
  const [erro, setErro] = useState<string | null>(null);
  const jaTentou = useRef(false);

  // `aoConcluir` numa ref: quem chama passa uma arrow nova a cada render, e
  // tê-la nas dependências reexecutaria o efeito — que é justamente o que a
  // trava existe para impedir.
  const aoConcluirRef = useRef(aoConcluir);
  aoConcluirRef.current = aoConcluir;

  const usuarioId = sessao?.user?.id ?? null;
  const metadata = sessao?.user?.user_metadata ?? null;

  useEffect(() => {
    if (!habilitado || usuarioId === null || jaTentou.current) return;

    const dados = lerDadosPendentes(metadata);
    if (dados === null) {
      jaTentou.current = true;
      setEstado('sem-dados');
      return;
    }

    // Fecha ANTES do await — ver o cabeçalho.
    jaTentou.current = true;
    setEstado('concluindo');

    void servicoIdentidade.concluirCadastroEmpresa(usuarioId as UUID, dados).then(
      () => {
        setEstado('concluido');
        aoConcluirRef.current();
      },
      (e: unknown) => {
        setErro(mensagemDoBanco(e));
        setEstado('falhou');
      },
    );
  }, [habilitado, usuarioId, metadata]);

  return { estado, erro };
}
