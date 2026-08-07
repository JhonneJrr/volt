import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { servicoIdentidade } from '../services';
import { dadosParaEnvio } from '../onboarding';
import type { CaminhoCadastro, CamposOnboarding } from '../onboarding';
import { useSessao } from './useAuth';
import type { UUID } from '../../types';

export interface ConcluirOnboardingInput {
  caminho: CaminhoCadastro;
  campos: CamposOnboarding;
}

export interface ResultadoOnboarding {
  /** Espaço criado/entrado. `null` no caminho Pessoal (segue no espaço pessoal). */
  espacoId: UUID | null;
}

/**
 * Conclui o onboarding: grava o nome, o CPF e — quando o caminho pede — cria a
 * empresa ou consome o convite.
 *
 * ── A ORDEM importa, e não é arbitrária ─────────────────────────────────────
 * 1. `nome` primeiro: é um update comum, o mais barato de refazer.
 * 2. `definir_cpf` ANTES do convite. `aceitar_convite` é de USO ÚNICO: se o CPF
 *    falhasse depois dele (colisão, rate limit), o convite já teria sido
 *    queimado e a pessoa ficaria sem como entrar — precisaria de um convite
 *    novo do dono. Falhar antes não custa nada.
 * 3. A operação de espaço por último, pelo mesmo motivo do lado da empresa.
 *
 * ── Por que `cpfGravado` é um ref ───────────────────────────────────────────
 * `definir_cpf` tem rate limit de 5 chamadas por hora. Se a criação da empresa
 * falhar (CNPJ colidido, por exemplo) e a pessoa corrigir e tentar de novo, uma
 * nova chamada ao CPF gastaria uma tentativa por nada — cinco correções de CNPJ
 * e o cadastro trava por uma hora. Lembrar o CPF já aceito evita isso, e o ref
 * guarda o valor NORMALIZADO para uma troca real de CPF ainda ir ao servidor.
 */
export function useConcluirOnboarding() {
  const queryClient = useQueryClient();
  const { data: sessao } = useSessao();
  const usuarioId = (sessao?.user?.id ?? null) as UUID | null;
  const cpfGravado = useRef<string | null>(null);

  return useMutation({
    mutationFn: async ({ caminho, campos }: ConcluirOnboardingInput): Promise<ResultadoOnboarding> => {
      const envio = dadosParaEnvio(caminho, campos);

      if (envio.nome !== null && usuarioId !== null) {
        await servicoIdentidade.salvarNome(usuarioId, envio.nome);
      }

      if (envio.cpf !== null && cpfGravado.current !== envio.cpf) {
        await servicoIdentidade.definirCpf(envio.cpf, envio.dataNascimento);
        cpfGravado.current = envio.cpf;
      }

      if (caminho === 'criar-empresa' && envio.empresa !== null) {
        const espacoId = await servicoIdentidade.criarEspacoEmpresa(envio.empresa, envio.cnpj);
        return { espacoId };
      }

      if (caminho === 'entrar-empresa' && envio.codigo !== null) {
        const espacoId = await servicoIdentidade.aceitarConvite(envio.codigo);
        return { espacoId };
      }

      return { espacoId: null };
    },
    onSuccess: async () => {
      // A lista de espaços mudou (empresa nova ou entrada por convite). O
      // `ProvedorEspacoAtivo` DESCARTA um espaço ativo que não esteja na lista,
      // então o refetch tem de terminar ANTES de a tela chamar `setEspacoId` —
      // por isso `refetchQueries` (que espera) e não `invalidateQueries`.
      await queryClient.refetchQueries({ queryKey: ['espacos', 'meus'] });
    },
  });
}
