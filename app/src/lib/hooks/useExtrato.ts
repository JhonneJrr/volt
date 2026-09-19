import { useQuery } from '@tanstack/react-query';
import { listarBaixasDaConta, listarMovimentosDiretosDaConta } from '../services/extrato';
import { CHAVE_TITULOS } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { UUID } from '../../types';

/**
 * As duas pernas do extrato da conta (T21 rodada 1, `12.4`). Sob
 * `CHAVE_TITULOS` de propósito: `invalidarDepoisDeBaixa` e o caminho inverso
 * (`CHAVES_DERIVADAS_DE_TRANSACOES`) já revalidam `['titulos']` — baixar,
 * estornar ou mexer num lançamento refaz o extrato sem lista nova de chaves.
 */
export function useExtratoDaConta(contaId: UUID | null, janela: { dataInicio: string; dataFim: string }) {
  const { espacoId } = useEspacoAtivo();
  const habilitado = espacoId !== null && contaId !== null;
  const baixas = useQuery({
    queryKey: [...CHAVE_TITULOS, 'extrato', 'baixas', espacoId, contaId, janela.dataInicio, janela.dataFim],
    queryFn: () => listarBaixasDaConta(espacoId as UUID, contaId as UUID, janela),
    enabled: habilitado,
  });
  const diretos = useQuery({
    queryKey: [...CHAVE_TITULOS, 'extrato', 'diretos', espacoId, contaId, janela.dataInicio, janela.dataFim],
    queryFn: () => listarMovimentosDiretosDaConta(espacoId as UUID, contaId as UUID, janela),
    enabled: habilitado,
  });
  return { baixas, diretos };
}
