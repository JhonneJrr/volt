import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { servicoEspacos, servicoIdentidade, servicoVinculo } from '../services';
import { avisar } from '../avisos';
import { useSessao } from './useAuth';
import type { VinculoDoMembro } from '../services/espacos';
import type { MembroDoEspaco, UUID } from '../../types';

/**
 * Gestão do espaço: membros e criação de empresa depois do onboarding.
 *
 * A chave `['espacos', 'meus']` é a mesma que `useEspacos()` (em
 * `lib/espacoAtivoContexto.ts`) usa. Toda mutação que muda a LISTA de espaços
 * faz `refetchQueries` — que ESPERA — e não `invalidateQueries`: o
 * `ProvedorEspacoAtivo` descarta um espaço ativo que não esteja na lista, então
 * chamar `setEspacoId(novo)` antes de a lista chegar faria o app voltar sozinho
 * ao espaço pessoal. É a mesma razão registrada em `useOnboarding.ts`.
 */

/** Base da chave dos membros de um espaço. */
export const CHAVE_MEMBROS = ['espacos', 'membros'] as const;

/** Chave da lista de espaços do usuário — definida por `useEspacos()`. */
const CHAVE_ESPACOS_MEUS = ['espacos', 'meus'] as const;

/**
 * Chave de "onde eu posso gerir pessoas" (Task 10) — COMPARTILHADA de
 * propósito entre `AppShellEmpresa` (decide o item "Hierarquia" da nav) e
 * `RotaHierarquia` (`router.tsx`, a guarda do deep link): os dois chamam
 * `useEspacosOndeGerencio()` e o React Query dedup pela chave garante que os
 * dois leem o MESMO resultado — nunca duas consultas que podem divergir.
 */
export const CHAVE_GERENCIO = ['gerencio'] as const;

/**
 * "Posso gerir pessoas nos espaços X, Y, Z?" — a RPC `espacos_onde_posso`
 * (migration 0032) via `servicoVinculo.espacosOndeGerencio`. Único ponto de
 * verdade sobre o verbo `gerir_pessoas`: nenhum componente reimplementa a
 * regra "dono OU o verbo" — todos leem a lista que o banco devolveu.
 *
 * `enabled: uid !== null` é o mesmo padrão defensivo de `useEspacos()`: sem
 * sessão (rotas `/__preview/empresa*`), a consulta nunca sai e `isLoading`
 * fica `false` para sempre — não trava a nav de preview esperando uma
 * consulta que nunca vai existir.
 */
export function useEspacosOndeGerencio() {
  const { data: sessao } = useSessao();
  const uid = sessao?.user?.id ?? null;

  return useQuery({
    queryKey: [...CHAVE_GERENCIO, uid],
    enabled: uid !== null,
    queryFn: servicoVinculo.espacosOndeGerencio,
  });
}

/**
 * Membros do espaço, pela RPC. `null` (ou espaço pessoal) não consulta nada:
 * espaço pessoal tem exatamente um membro — a própria pessoa — e listar isso
 * seria uma tela informando ao usuário que ele existe.
 */
export function useMembros(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_MEMBROS, espacoId],
    enabled: espacoId !== null,
    queryFn: async (): Promise<MembroDoEspaco[]> => servicoEspacos.membrosDoEspaco(espacoId as UUID),
  });
}

/** Base da chave dos vínculos (cargo_id/setor_id/ativo por membro) de um espaço. */
export const CHAVE_VINCULOS = ['espacos', 'vinculos'] as const;

/**
 * Cargo/setor/situação de CADA membro do espaço (Task 7) — leitura direta de
 * `espaco_membros`, irmã de `useMembros` (que só traz nome/avatar/papel pela
 * RPC). A `PessoasPage` cruza os dois para escrever o cargo real na tabela; a
 * `HierarquiaPage` acha a PRÓPRIA linha (por `usuario_id`) para saber se quem
 * está olhando é dono e, se não for, recortar setores/cargos ao tamanho dele.
 */
export function useVinculos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_VINCULOS, espacoId],
    enabled: espacoId !== null,
    queryFn: async (): Promise<VinculoDoMembro[]> => servicoEspacos.vinculosDoEspaco(espacoId as UUID),
  });
}

/**
 * Troca cargo/setor de um membro que já existe (migration 0035, achado C2).
 * Só o dono consegue — a RPC levanta 42501 para qualquer outro chamador.
 *
 * Invalida as DUAS chaves que dependem de `espaco_membros.cargo_id`/
 * `setor_id`: `CHAVE_MEMBROS` (a RPC `membros_do_espaco`, que a 0035 passou
 * a devolver com `cargo_nome`/`setor_nome`/`escopo`) e `CHAVE_VINCULOS` (a
 * leitura direta que `PessoasPage`/`HierarquiaPage` de fato usam para
 * mostrar cargo/setor na tela, ver `useVinculos` acima).
 */
export function useDefinirCargoDoMembro() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      espacoId,
      usuarioId,
      cargoId,
      setorId,
    }: {
      espacoId: UUID;
      usuarioId: UUID;
      cargoId: UUID | null;
      setorId: UUID | null;
    }): Promise<void> => servicoEspacos.definirCargoDoMembro(espacoId, usuarioId, cargoId, setorId),
    onSuccess: async (_dados, { espacoId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
      ]);
      // spec avisos §3.4
      avisar.sucesso('Cargo alterado');
    },
  });
}

/**
 * Desliga ou religa um membro (migration 0036, Task 8) — só o dono consegue;
 * a RPC recusa tocar a linha do próprio dono (raciocínio completo no
 * cabeçalho de `supabase/migrations/0036_desligar_membro.sql`).
 *
 * Invalida as MESMAS duas chaves que `useDefinirCargoDoMembro`, pelo mesmo
 * motivo: `ativo` aparece tanto na RPC `membros_do_espaco` (`CHAVE_MEMBROS`,
 * desde a 0035) quanto na leitura direta de `espaco_membros`
 * (`CHAVE_VINCULOS`) — e é DESTA última que a `PessoasPage` de fato lê a
 * Situação de cada linha (ver `useVinculos` acima). Invalidar só uma das
 * duas deixaria a tela com o pill/linha desatualizados até o próximo
 * refetch por outro motivo.
 */
export function useDefinirAtivoDoMembro() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      espacoId,
      usuarioId,
      ativo,
    }: {
      espacoId: UUID;
      usuarioId: UUID;
      ativo: boolean;
    }): Promise<void> => servicoEspacos.definirAtivoDoMembro(espacoId, usuarioId, ativo),
    onSuccess: async (_dados, { espacoId, ativo }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
      ]);
      // spec avisos §3.4
      avisar.sucesso(ativo ? 'Pessoa reativada' : 'Pessoa desligada');
    },
  });
}

/**
 * Remove um membro pela RPC `remover_membro_do_espaco` (0039, Task 5) — dono
 * OU quem tem `gerir_pessoas` dentro do próprio alcance (nunca a própria
 * linha, nem a do dono).
 *
 * Invalida as MESMAS duas chaves que `useDefinirCargoDoMembro`/
 * `useDefinirAtivoDoMembro` (ver os comentários delas acima), não só
 * `CHAVE_MEMBROS`: quem sai desaparece de `membros_do_espaco` (a RPC que
 * `useMembros` lê), mas também tinha uma linha em `espaco_membros` — a
 * leitura direta que `useVinculos` mantém em cache. Sem invalidar as duas, um
 * vínculo do membro removido ficaria em cache até o próximo refetch por
 * outro motivo.
 */
export function useRemoverMembro() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ espacoId, usuarioId }: { espacoId: UUID; usuarioId: UUID }): Promise<void> =>
      servicoEspacos.removerMembro(espacoId, usuarioId),
    onSuccess: async (_dados, { espacoId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
      ]);
      // spec avisos §3.4
      avisar.sucesso('Pessoa removida');
    },
  });
}

/**
 * Cria a empresa DEPOIS do onboarding — a entrada de quem já tem conta pessoal.
 *
 * O onboarding não volta sozinho (a marca é consumida no primeiro render dele,
 * de propósito: ver `lib/onboarding.ts`), então sem esta porta quem se cadastrou
 * como pessoa física nunca mais conseguiria abrir uma empresa. Reusa a mesma RPC
 * do onboarding.
 *
 * CPF NÃO é pedido aqui, e isso é decisão, não esquecimento: `criar_espaco_empresa`
 * não o exige, `definir_cpf` tem limite de 5 chamadas por hora, e o app não sabe
 * se a pessoa já informou o dela — insistir gastaria tentativa à toa.
 */
export function useCriarEmpresa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nome, cnpj }: { nome: string; cnpj: string }): Promise<UUID> =>
      servicoIdentidade.criarEspacoEmpresa(nome, cnpj),
    onSuccess: async () => {
      // `CHAVE_GERENCIO` junto (Task 10): quem cria a empresa é DONO dela, e
      // `espacos_onde_posso` (0032) já reflete isso na PRÓXIMA chamada — mas
      // ninguém a refaz sozinha. Sem este refetch, a nav ficaria SEM
      // "Hierarquia" (resposta antiga, `[]`, em cache) até a próxima recarga
      // de página inteira — dono acabado de nascer sem acesso à própria aba.
      await Promise.all([
        queryClient.refetchQueries({ queryKey: CHAVE_ESPACOS_MEUS }),
        queryClient.refetchQueries({ queryKey: CHAVE_GERENCIO }),
      ]);
    },
  });
}
