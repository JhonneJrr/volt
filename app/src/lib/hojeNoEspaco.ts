/**
 * O "HOJE" DO ESPAÇO no cliente — o espelho de `public.hoje_no_espaco(p_espaco)`
 * (0064:313-324), que é revogada de `authenticated` e por isso não pode ser
 * chamada daqui (T21 rodada 3).
 *
 * A função do banco é:
 *
 *     (now() at time zone coalesce(
 *        (select fuso from calendarios_expediente where espaco_id = p_espaco and padrao),
 *        'America/Sao_Paulo'))::date
 *
 * O fuso mora em `calendarios_expediente.fuso` (do calendário PADRÃO do
 * espaço), e essa tabela é legível por quem é do espaço (policy
 * `calendarios_expediente_select`, grant de `select` na 0064). O cliente lê o
 * mesmo fuso e converte o MESMO instante com `Intl.DateTimeFormat(timeZone)`.
 *
 * 🔴 Por que isto existe: o bloco 1 (`posicao_de_caixa`) apura o efetivado até
 * `hoje_no_espaco`, e o extrato cortava em `hojeBrasilISO()` — São Paulo fixo.
 * Num espaço de outro fuso os dois "hoje" divergiam perto da meia-noite, e a
 * mesma conta mostrava dois saldos diferentes sem aviso nenhum.
 *
 * `momento` é o INSTANTE (`now()` do lado do banco); o dia de negócio sai do
 * fuso do espaço, nunca do fuso da máquina. Fuso nulo = o mesmo `coalesce` da
 * função. Fuso que o ICU do navegador não conhece LANÇA (`RangeError`): a tela
 * mostra erro, nunca um dia inventado.
 */
export const FUSO_PADRAO_DO_ESPACO = 'America/Sao_Paulo';

export function hojeNoFuso(fuso: string | null, momento: Date): string {
  // `en-CA` formata como `YYYY-MM-DD` — o mesmo idioma do `::date` do Postgres.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso ?? FUSO_PADRAO_DO_ESPACO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(momento);
}
