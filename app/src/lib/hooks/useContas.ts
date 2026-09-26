import { useQuery } from '@tanstack/react-query';
import { atualizarConta, criarConta, listarContas, removerConta } from '../services/contas';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { AtualizarConta, Conta, NovaConta } from '../../types';

/**
 * Lista as contas da Carteira (saldo geral e por conta derivam daqui + transações).
 *
 * A opção `enabled` é ADITIVA (fase Hierarquia, 22/09): sem argumento, o
 * comportamento é o de sempre, letra por letra. Quem a passa é o
 * `useGastosData` com `contas: 'para-escolha'`, que precisa desligar esta
 * consulta sem deixar de chamar o hook (ordem dos hooks do React).
 */
export function useContas(opcoes: { enabled?: boolean } = {}) {
  const { enabled = true } = opcoes;
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: queryKeys.contas.lista(espacoId),
    // `enabled` do chamador ENTRA JUNTO da guarda de espaço, nunca no lugar
    // dela: o espaço nulo continua desligando a consulta dos dois jeitos.
    enabled: espacoId !== null && enabled,
    queryFn: () => listarContas(exigirEspaco(espacoId)),
  });
}

/**
 * O trio de mutações é montado POR ESPAÇO (0024): a `baseKey` carrega o espaço,
 * senão o update otimista escreveria na lista cacheada de outro espaço. A
 * fábrica roda a cada render — barato, e é o preço de o espaço ser um valor de
 * runtime em vez de constante de módulo.
 */
function crudDoEspaco(espacoId: string | null) {
  return criarHooksCrud<Conta, NovaConta, AtualizarConta>(
    {
      baseKey: queryKeys.contas.porEspaco(espacoId),
      criar: (novo) => criarConta(novo, exigirEspaco(espacoId)),
      atualizar: (id, alteracoes) => atualizarConta(id, alteracoes, exigirEspaco(espacoId)),
      remover: (id) => removerConta(id, exigirEspaco(espacoId)),
      montarOtimista: (novo) => ({ ...baseOtimistaEspaco(espacoId ?? ''), ...novo }),
    },
    // Avisos flutuantes (spec 2026-09-01-avisos §3.3). O renderer só existe no
    // lado empresa; no pessoal isto dispara para o vazio, de propósito.
    { avisos: { criar: 'Conta criada', atualizar: 'Conta atualizada', remover: 'Conta removida' } },
  );
}

export function useCriarConta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useCriar();
}

export function useAtualizarConta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useAtualizar();
}

export function useRemoverConta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useRemover();
}
