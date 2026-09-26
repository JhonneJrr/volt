/**
 * A decisao pura de qual estado mostrar numa secao ligada a `useQuery`, para
 * `SecaoFechamentosDeHoras` (periodos a fechar) e `SecaoPacoteDeHoras`
 * (consumo de horas). Sem `import { supabase }` de proposito -- nenhuma rede,
 * nenhum estado -- so pra ficar testavel em isolamento (`--project=unit`,
 * molde de `suporteErros.ts`).
 *
 * ── Por que isto existe: o achado da rerevisao (onda-de-conserto-do-fecho, A7) ──
 * `periodos_a_fechar` e `consumo_de_horas` foram postas atras de `ver_suporte`.
 * A guarda de COERENCIA liga `gerir_contratos => ver_contratos`, nunca
 * `=> ver_suporte` -- um cargo com `gerir_contratos` e SEM `ver_suporte` e
 * LEGAL, e a RPC responde `42501`. Sem esta prioridade, `isError` com lista
 * vazia caia no MESMO ramo de "nao ha nada pendente"/"sem pacote": a tela
 * mentia dado por ausencia de permissao, o periodo nunca fechava e a hora
 * excedente nunca era faturada.
 *
 * A ordem importa e e o que este teste prova: `erro` VENCE `vazio` mesmo
 * quando a lista esta vazia (o caso do achado), e `carregando` vence os dois
 * (nunca pisca "erro" no primeiro render, antes da resposta chegar).
 */
export type EstadoDaCargaDeHoras = 'carregando' | 'erro' | 'vazio' | 'dados';

export function estadoDaCargaDeHoras(isLoading: boolean, isError: boolean, temDados: boolean): EstadoDaCargaDeHoras {
  if (isLoading) return 'carregando';
  if (isError) return 'erro';
  if (!temDados) return 'vazio';
  return 'dados';
}
