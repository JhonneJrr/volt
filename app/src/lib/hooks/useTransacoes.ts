import { useQuery } from '@tanstack/react-query';
import { atualizarTransacao, criarTransacao, listarTransacoes, removerTransacao } from '../services/transacoes';
import type { FiltroTransacoes } from '../services/transacoes';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { CHAVES_DERIVADAS_DE_TRANSACOES } from './invalidacaoFinanceira';
import type { AtualizarTransacao, NovaTransacao, Transacao } from '../../types';

/**
 * Lista transações com filtros (categoria/período na aba Gastos; conta/tipo na Carteira).
 * O sync em tempo real é registrado uma vez no `AppLayout`, não aqui.
 *
 * `opcoes.enabled` (Task 2, Volt Empresa): aditivo — ausente (o padrão de
 * sempre) mantém `enabled: espacoId !== null`, idêntico a antes desta task.
 * Existe para `ListaDeLancamentos.tsx` poder DESLIGAR esta busca quando quem
 * a monta já tem os itens em mãos (`itensPreCarregados`), sem violar a regra
 * dos Hooks (o hook continua sendo chamado sempre, só a query fica inerte).
 */
export function useTransacoes(filtro: FiltroTransacoes = {}, opcoes: { enabled?: boolean } = {}) {
  const { espacoId } = useEspacoAtivo();
  const { enabled = true } = opcoes;
  return useQuery({
    queryKey: queryKeys.transacoes.lista(espacoId, filtro),
    enabled: enabled && espacoId !== null,
    queryFn: () => listarTransacoes(exigirEspaco(espacoId), filtro),
  });
}

/** Ver o comentário equivalente em `useContas.ts`. */
function crudDoEspaco(espacoId: string | null, usuarioId: string | null) {
  return criarHooksCrud<Transacao, NovaTransacao, AtualizarTransacao>(
    {
      baseKey: queryKeys.transacoes.porEspaco(espacoId),
      //  T16 rodada 1: a view `titulos_em_aberto` e as agregações leem esta
      // tabela -- criar/alterar/remover um lançamento as deixa velhas.
      chavesDerivadas: CHAVES_DERIVADAS_DE_TRANSACOES,
      criar: (novo) => criarTransacao(novo, exigirEspaco(espacoId)),
      atualizar: (id, alteracoes) => atualizarTransacao(id, alteracoes, exigirEspaco(espacoId)),
      remover: (id) => removerTransacao(id, exigirEspaco(espacoId)),
      // `criado_por` não está em `CamposEspacoOtimistas` (é específico de
      // `transacoes`): o valor otimista é o uid da sessão, que é EXATAMENTE o que
      // o `default auth.uid()` vai gravar. Com o placeholder `null` de antes, uma
      // lista filtrada por autor esconderia a própria linha recém-criada até o
      // `onSettled` revalidar.
      //
      // `setor_id` também não está em `CamposEspacoOtimistas` (0031, só
      // `transacoes` tem a coluna): o valor otimista é `null` porque quem
      // preenche de verdade é o GATILHO `preencher_setor_da_transacao`
      // (0031:124-143), que só roda no banco — o cliente não conhece o
      // `setor_id` do próprio vínculo aqui. Uma lista filtrada por setor pode não
      // enxergar a linha otimista até o `onSettled` revalidar; é a mesma
      // imprecisão transitória que já existe para outros campos calculados.
      //
      // `transferencia_id` segue a mesma lista e o valor otimista é `null` por
      // um motivo mais forte: lançamento criado por este hook NUNCA é perna de
      // transferência — as duas pernas nascem juntas dentro de
      // `transferir_entre_contas` (0068, bloco 8), e o cliente não tem porta
      // para escrever a coluna. `null` aqui não é chute, é o valor certo.
      montarOtimista: (novo) => ({
        ...baseOtimistaEspaco(espacoId ?? ''),
        criado_por: usuarioId,
        setor_id: null,
        transferencia_id: null,
        ...novo,
      }),
    },
    // Avisos flutuantes (spec 2026-09-01-avisos §3.3).
    { avisos: { criar: 'Lançamento salvo', atualizar: 'Lançamento atualizado', remover: 'Lançamento removido' } },
  );
}

export function useCriarTransacao() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  return crudDoEspaco(espacoId, usuarioId).useCriar();
}

export function useAtualizarTransacao() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  return crudDoEspaco(espacoId, usuarioId).useAtualizar();
}

export function useRemoverTransacao() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  return crudDoEspaco(espacoId, usuarioId).useRemover();
}
