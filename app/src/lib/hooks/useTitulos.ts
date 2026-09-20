import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  baixarTitulo,
  buscarTituloEmAberto,
  estornarUltimaBaixa,
  listarBaixas,
  listarSaldosDeTitulos,
  listarTitulosEmAberto,
  traduzirErroDeTitulo,
} from '../services/titulos';
import { CHAVE_TITULOS, invalidarDepoisDeBaixa } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { BaixaInput, TipoTransacao, UUID } from '../../types';

export { CHAVE_TITULOS } from './invalidacaoFinanceira';

/**
 * Títulos e baixas (`12.1`/`12.3`). **SEM `onMutate` em nenhuma mutação**:
 * mostrar "recebido" e reverter depois que o banco recusou por alçada seria
 * mentir sobre autorização — molde de `useContratos.ts`/`useSuporte.ts`. Todo
 * erro passa por `traduzirErroDeTitulo`.
 *
 * 🔴 Baixar invalida MAIS do que a própria lista: o gatilho da `0067` reescreve
 * `transacoes.efetivada`, e esse dado tem leitores fora desta fase (Painel,
 * faturas, pedidos) — a lista está em `invalidacaoFinanceira.ts`.
 */
export function useTitulosEmAberto(tipo: TipoTransacao) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'em-aberto', espacoId, tipo],
    queryFn: () => listarTitulosEmAberto(espacoId as UUID, tipo),
    enabled: espacoId !== null,
  });
}

/**
 * O SALDO DAS LINHAS VISÍVEIS, pela view (C da rodada 2). Quem desenha uma
 * célula editável de `transacoes.valor` — Lançamentos, hoje — precisa saber
 * quanto já foi baixado de cada linha antes de OFERECER a edição.
 *
 * Sob `CHAVE_TITULOS`: baixar, estornar e o CRUD de lançamento já revalidam
 * `['titulos']`, então o veredito acompanha a baixa sem lista nova de chaves.
 * A chave carrega os ids ordenados — trocar de mês refaz a leitura, e reordenar
 * a mesma lista não refaz.
 *
 * 🔴 Devolve `undefined` (não um mapa vazio) enquanto carrega ou quando falha:
 * "não sei" é diferente de "não tem baixa", e quem lê fecha a célula nos dois.
 */
export function useSaldosDeTitulos(ids: readonly string[]) {
  const { espacoId } = useEspacoAtivo();
  const chave = [...new Set(ids)].sort();
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'saldos', espacoId, chave.join('|')],
    queryFn: () => listarSaldosDeTitulos(espacoId as UUID, chave as UUID[]),
    enabled: espacoId !== null && chave.length > 0,
  });
}

export function useBaixas(transacaoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'baixas', transacaoId],
    queryFn: () => listarBaixas(transacaoId as UUID),
    enabled: transacaoId !== null,
  });
}

export function useBaixarTitulo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: BaixaInput) => baixarTitulo(e),
    onSuccess: (r) => {
      invalidarDepoisDeBaixa(qc);
      avisar.sucesso(r.efetivada ? 'Título liquidado' : 'Baixa parcial registrada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

//  T22 rodada 3: `useEstornarBaixa` (estorno pelo id da BAIXA) saiu — nenhuma
//  tela tinha o id da baixa, e o único estorno oferecido é o de
//  `useDesconferirTitulo` abaixo, pelo id do título. O serviço `estornarBaixa`
//  continua em `services/titulos.ts`, porque `estornarUltimaBaixa` o usa.

/**
 * Desmarcar o checkbox da lista (dívida 24, spec §6.3): estorna a baixa do
 * título a partir do id do **título**, que é o único id que a tela tem.
 *
 * 🔴 `estornar_baixa` recebe `p_baixa`, e chamá-la com o id do título dá
 * `22023`. Quem resolve é `estornarUltimaBaixa`, em `lib/`, num lugar só.
 * Título com mais de uma baixa recusa com `P0002` e mensagem de gente.
 */
export function useDesconferirTitulo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (transacaoId: UUID) => estornarUltimaBaixa(transacaoId),
    onSuccess: () => {
      invalidarDepoisDeBaixa(qc);
      avisar.sucesso('Baixa estornada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * UM título pela linha dele na view (T22 rodada 2) — o deep link `?baixa=<id>`.
 * Busca o título ESPECÍFICO, nunca procura na lista de em aberto, que pode ter
 * parado no teto de 1.000 linhas do PostgREST e daria "não está em aberto"
 * para um título que está. `null` = não existe (ou a RLS não mostra).
 */
export function useTituloEmAberto(id: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'um', id],
    queryFn: () => buscarTituloEmAberto(id as UUID),
    enabled: id !== null,
  });
}
