import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarFaturaDeCartao, listarFaturasDeCartao } from '../services/faturasDeCartao';
import { cicloDoCartao } from '../services/cartao';
import {
  escolherFechamento,
  escolherUltimoFechamento,
  escolherVencimento,
  primeiroDiaDoMesAnterior,
  primeiroDiaDoMesSeguinte,
} from '../cicloAberto';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_FATURAS_DE_CARTAO, CHAVE_FINANCEIRO } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

export { CHAVE_FATURAS_DE_CARTAO } from './invalidacaoFinanceira';

/**
 * A fatura do cartão (`12.5`, `0068` bloco 7) — o bloco 6 da tela de Contas.
 * Pagar mora em `useTransferencias.ts` (`usePagarFaturaDeCartao`).
 */
export function useFaturasDeCartao() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FATURAS_DE_CARTAO, espacoId],
    queryFn: () => listarFaturasDeCartao(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/**
 * Gera a fatura do ciclo. Não mexe em `transacoes`; invalida as faturas e as
 * agregações (a projeção de caixa lê a fatura emitida e não paga).
 */
export function useGerarFaturaDeCartao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contaId: UUID; referencia: DataISO }) =>
      gerarFaturaDeCartao(p.contaId, p.referencia),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_FATURAS_DE_CARTAO] });
      void qc.invalidateQueries({ queryKey: [...CHAVE_FINANCEIRO] });
      avisar.sucesso('Fatura do cartão gerada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * O dia de um ciclo, perguntado ao BANCO (`ciclo_do_cartao`, `immutable`):
 * a mesma pergunta tem sempre a mesma resposta, então o cache não envelhece.
 */
function useDiaDoCiclo(dia: number | null, referencia: DataISO | null) {
  return useQuery({
    queryKey: ['ciclo-do-cartao', dia, referencia],
    queryFn: () => cicloDoCartao(dia as number, referencia as DataISO),
    enabled: dia !== null && referencia !== null,
    staleTime: Infinity,
  });
}

/**
 * O CICLO ABERTO de um cartão — "Fecha DD/MM · Vence DD/MM" do bloco 6 quando
 * ainda não há fatura emitida para pagar (T22, ruling R1). Cada data vem de
 * `ciclo_do_cartao`, no banco; `lib/cicloAberto.ts` só escolhe o mês, com a
 * regra de `gerar_fatura_de_cartao` (paridade em PGlite).
 *
 * `hoje` é o hoje DO ESPAÇO (`useHojeDoEspaco`), nunca `new Date()`. Cartão
 * sem os dois dias configurados devolve `semCiclo: true` — estado legítimo,
 * não erro (as colunas nascem nulas, 0068).
 */
export function useCicloAbertoDoCartao(
  cartao: { dia_fechamento: number | null; dia_vencimento: number | null } | null,
  hoje: DataISO | null,
) {
  const diaFech = cartao?.dia_fechamento ?? null;
  const diaVenc = cartao?.dia_vencimento ?? null;
  const semCiclo = cartao !== null && (diaFech === null || diaVenc === null);
  const ativo = !semCiclo && hoje !== null;

  const fechNoMes = useDiaDoCiclo(ativo ? diaFech : null, hoje);
  const fechNoSeguinte = useDiaDoCiclo(ativo ? diaFech : null, hoje === null ? null : primeiroDiaDoMesSeguinte(hoje));
  const fechamento =
    hoje !== null && fechNoMes.data !== undefined && fechNoSeguinte.data !== undefined
      ? escolherFechamento(hoje, fechNoMes.data, fechNoSeguinte.data)
      : null;

  const vencNoMes = useDiaDoCiclo(ativo ? diaVenc : null, fechamento);
  const vencNoSeguinte = useDiaDoCiclo(
    ativo ? diaVenc : null,
    fechamento === null ? null : primeiroDiaDoMesSeguinte(fechamento),
  );
  const vencimento =
    fechamento !== null && vencNoMes.data !== undefined && vencNoSeguinte.data !== undefined
      ? escolherVencimento(fechamento, vencNoMes.data, vencNoSeguinte.data)
      : null;

  //  C1 (rodada 1): o ÚLTIMO CICLO FECHADO — a referência de `gerar_fatura_de_cartao`.
  const fechNoAnterior = useDiaDoCiclo(ativo ? diaFech : null, hoje === null ? null : primeiroDiaDoMesAnterior(hoje));
  const ultimoFechamento =
    hoje !== null && fechNoMes.data !== undefined && fechNoAnterior.data !== undefined
      ? escolherUltimoFechamento(hoje, fechNoMes.data, fechNoAnterior.data)
      : null;

  //  Rodada 2: o fechamento ANTERIOR ao último — a janela do último ciclo é
  //  `(anteriorDoUltimo, ultimoFechamento]`, e é contra ela que a tela confere
  //  sobreposição com fatura emitida num dia de fechamento antigo.
  const anteriorDoUltimoQ = useDiaDoCiclo(
    ativo ? diaFech : null,
    ultimoFechamento === null ? null : primeiroDiaDoMesAnterior(ultimoFechamento),
  );
  const anteriorDoUltimo = anteriorDoUltimoQ.data ?? null;

  const consultas = [fechNoMes, fechNoSeguinte, vencNoMes, vencNoSeguinte, fechNoAnterior, anteriorDoUltimoQ];
  return {
    semCiclo,
    fechamento,
    vencimento,
    ultimoFechamento,
    anteriorDoUltimo,
    isError: consultas.some((q) => q.isError),
    isPending:
      !semCiclo &&
      (fechamento === null || vencimento === null || ultimoFechamento === null) &&
      !consultas.some((q) => q.isError),
  };
}
