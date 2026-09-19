/**
 * O tradutor de erro da fase Contas (`12.1`/`12.3`/`12.4`/`12.5`), em módulo
 * PRÓPRIO — SEM `import { supabase }` — de propósito: é PURO, e mora fora de
 * `services/titulos.ts` só para ficar testável no projeto `unit` (Node puro;
 * um módulo que importa `../supabase` explode no import por causa de
 * `import.meta.env`). Molde de `services/suporteErros.ts`.
 *
 * 🔴 `22023`, `55000` e `42501` da `0067` (baixa/estorno) e da `0068`
 * (conciliação, cartão, transferência) saem PRONTOS do banco: todo
 * `raise exception` dessas migrations é escrito para humano. Os que **não**
 * saem prontos são os do Postgres cru:
 * - `23505` do índice `uq_titulo_baixas_fitid` (0067) — reimportar o mesmo extrato;
 * - `23001`/`23503` do `on delete restrict` — 🔴 **os dois códigos**, porque o
 *   PGlite é PG 18.3 e a produção é 17.6.
 *
 * `P0002` é o código que `estornarUltimaBaixa` (lib, não banco) usa para
 * "nenhuma baixa" / "mais de uma baixa" — a mensagem já é de domínio.
 */
export function traduzirErroDeTitulo(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '23505') return 'Este lancamento do extrato ja foi conciliado antes.';
  if (codigo === '23001' || codigo === '23503') {
    return 'Este titulo tem baixa registrada e nao pode ser removido.';
  }
  if (codigo === '40001') return 'Alguem mexeu nisto agora ha pouco. Tente de novo.';
  if (['22023', '55000', '42501', 'P0002'].includes(codigo) && bruta.trim() !== '') return bruta;
  if (bruta.trim() !== '') return bruta;
  return 'Nao foi possivel concluir agora. Tente de novo.';
}
