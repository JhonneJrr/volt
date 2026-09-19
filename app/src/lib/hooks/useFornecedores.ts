import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { atualizarFornecedor, criarFornecedor, listarFornecedores } from '../services/fornecedores';
import { traduzirErroDeFornecedor } from '../services/fornecedoresErros';
import { CHAVE_FORNECEDORES } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { FornecedorInput, UUID } from '../../types';

export { CHAVE_FORNECEDORES } from './invalidacaoFinanceira';

/** Fornecedores (`12.3`, `0068`) — a contraparte do contas a pagar. */
export function useFornecedores() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FORNECEDORES, espacoId],
    queryFn: () => listarFornecedores(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useSalvarFornecedor() {
  const qc = useQueryClient();
  const { espacoId } = useEspacoAtivo();
  return useMutation({
    mutationFn: (p: { id?: UUID; dados: FornecedorInput }) =>
      p.id === undefined
        ? criarFornecedor(espacoId as UUID, p.dados)
        : atualizarFornecedor(p.id, p.dados),
    onSuccess: (_r, p) => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_FORNECEDORES] });
      avisar.sucesso(p.id === undefined ? 'Fornecedor cadastrado' : 'Fornecedor atualizado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeFornecedor(erro)),
  });
}
