import { useQuery } from '@tanstack/react-query';
import { lerFusoDoEspaco, listarBaixasDaConta, listarMovimentosDiretosDaConta, saldoEfetivadoDaConta } from '../services/extrato';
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

/**
 * `saldo_efetivado_da_conta(conta, ate)` — o saldo anterior e o saldo final do
 * extrato (T21 rodada 2), do BANCO. Mesma chave-mãe (`CHAVE_TITULOS`): baixa,
 * estorno e CRUD de lançamento já a invalidam.
 */
export function useSaldoEfetivadoDaConta(contaId: UUID | null, ate: string) {
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'extrato', 'saldo', contaId, ate],
    queryFn: () => saldoEfetivadoDaConta(contaId as UUID, ate),
    enabled: contaId !== null,
  });
}

/**
 * O fuso do espaço (T21 rodada 3): com ele o extrato corta no MESMO dia que
 * `hoje_no_espaco` usa no bloco 1. Muda raramente (configuração do Suporte).
 */
export function useFusoDoEspaco() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: ['calendarios', 'fuso-padrao', espacoId],
    queryFn: () => lerFusoDoEspaco(espacoId as UUID),
    enabled: espacoId !== null,
  });
}
