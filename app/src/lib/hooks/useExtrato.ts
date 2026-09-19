import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hojeNoFuso } from '../hojeNoEspaco';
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

/**
 * O "HOJE" DO ESPAÇO, pronto para a tela (T22, ruling R3): o fuso do
 * calendário padrão (`useFusoDoEspaco`) aplicado ao INSTANTE da montagem por
 * `hojeNoFuso` — a mesma receita do extrato (T21 rodada 3), num lugar só.
 *
 * É a data de NEGÓCIO dos diálogos (padrão da baixa, da transferência, do
 * pagamento de fatura) e o TETO da baixa. 🔴 Nunca `new Date()` formatado: o
 * instante vem do relógio, o DIA vem do fuso do espaço. Fuso que o ICU do
 * navegador não conhece vira `isError`, nunca um dia inventado.
 *
 * RODADA 1 (M7): a página aberta de um dia para o outro NÃO usa ontem. O
 * instante é reconferido quando a janela volta ao foco (ou a aba volta a ficar
 * visível) e a cada minuto; ele só é trocado quando o DIA do espaço mudou —
 * sem re-render a cada minuto à toa.
 */
export function useHojeDoEspaco(): { hoje: string | null; isPending: boolean; isError: boolean } {
  const fuso = useFusoDoEspaco();
  const [instante, setInstante] = useState(() => new Date());
  const fusoPronto = fuso.isSuccess ? fuso.data : undefined;
  useEffect(() => {
    if (fusoPronto === undefined) return;
    const conferir = () => {
      const agora = new Date();
      setInstante((antes) => {
        try {
          return hojeNoFuso(fusoPronto, antes) === hojeNoFuso(fusoPronto, agora) ? antes : agora;
        } catch {
          return antes;
        }
      });
    };
    window.addEventListener('focus', conferir);
    document.addEventListener('visibilitychange', conferir);
    const relogio = window.setInterval(conferir, 60_000);
    return () => {
      window.removeEventListener('focus', conferir);
      document.removeEventListener('visibilitychange', conferir);
      window.clearInterval(relogio);
    };
  }, [fusoPronto]);
  return useMemo(() => {
    if (fuso.isError) return { hoje: null, isPending: false, isError: true };
    if (!fuso.isSuccess) return { hoje: null, isPending: true, isError: false };
    try {
      return { hoje: hojeNoFuso(fuso.data, instante), isPending: false, isError: false };
    } catch {
      return { hoje: null, isPending: false, isError: true };
    }
  }, [fuso.isError, fuso.isSuccess, fuso.data, instante]);
}
