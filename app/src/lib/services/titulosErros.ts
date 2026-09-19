/**
 * O tradutor de erro da fase Contas (`12.1`/`12.3`/`12.4`/`12.5`), em módulo
 * PRÓPRIO — SEM `import { supabase }` — de propósito: é PURO, e mora fora de
 * `services/titulos.ts` só para ficar testável no projeto `unit` (Node puro;
 * um módulo que importa `../supabase` explode no import por causa de
 * `import.meta.env`). Molde de `services/suporteErros.ts`.
 *
 * 🔴 `22023`, `55000` e `42501` saem PRONTOS **quando vêm de uma RPC** desta
 * fase (`baixar_titulo`/`estornar_baixa` da `0067`; conciliação, cartão e
 * transferência da `0068`): todo `raise exception` dessas funções é escrito
 * para humano. ⚠️ Isso NÃO vale para CRUD direto em tabela: o `42501` de um
 * `WITH CHECK` de policy é o texto cru do Postgres, em inglês ("new row
 * violates row-level security policy ..."), e o `PGRST116` é do PostgREST.
 * Por isso fornecedores (CRUD) tem tradutor próprio, `fornecedoresErros.ts`.
 *
 * Os que **não** saem prontos nem das RPCs são os do Postgres cru:
 * - `23505` — decidido pelo NOME da constraint: `uq_titulo_baixas_fitid` (0067,
 *   reimportar o mesmo extrato) e `uq_conciliacoes_aberta` (0068, segunda
 *   conciliação aberta na mesma conta, se a corrida passar da guarda da RPC)
 *   têm frases diferentes; outra unicidade cai numa frase neutra;
 * - `23001`/`23503` do `on delete restrict` — 🔴 **os dois códigos**, porque o
 *   PGlite é PG 18.3 e a produção é 17.6.
 *
 * `P0002` e `RETORNO_VAZIO` são de `lib/`, não do banco (ver `ErroDeTitulo`).
 */

/** Código de `ErroDeTitulo` quando uma RPC respondeu sucesso sem o resultado esperado. */
export const RETORNO_VAZIO = 'RETORNO_VAZIO';

/**
 * Erro de domínio levantado em `lib/` sem ir ao banco. Tem `code` como os
 * erros do supabase-js, para `traduzirErroDeTitulo` tratá-lo pelo mesmo
 * caminho. Usos: `P0002` em `estornarUltimaBaixa` (nenhuma ou mais de uma
 * baixa) e `RETORNO_VAZIO` nos mapeadores de `financeiroLinhas.ts`.
 */
export class ErroDeTitulo extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ErroDeTitulo';
    this.code = code;
  }
}

function texto(erro: unknown, campo: string): string {
  return typeof erro === 'object' && erro !== null && campo in erro
    ? String((erro as Record<string, unknown>)[campo] ?? '')
    : '';
}

export function traduzirErroDeTitulo(erro: unknown): string {
  const codigo = texto(erro, 'code');
  const bruta = texto(erro, 'message');

  if (codigo === '23505') {
    //  O PostgREST põe o nome da constraint na `message` (e às vezes em
    //  `details`): é ele que diz QUAL unicidade foi violada.
    const onde = `${bruta} ${texto(erro, 'details')}`;
    if (onde.includes('uq_titulo_baixas_fitid')) return 'Este lancamento do extrato ja foi conciliado antes.';
    if (onde.includes('uq_conciliacoes_aberta')) return 'ja existe uma conciliacao aberta para esta conta';
    return 'Este registro ja existe. Recarregue a pagina e confira.';
  }
  if (codigo === '23001' || codigo === '23503') {
    return 'Este titulo tem baixa registrada e nao pode ser removido.';
  }
  if (codigo === '40001') return 'Alguem mexeu nisto agora ha pouco. Tente de novo.';
  if (codigo === RETORNO_VAZIO) {
    //  NÃO é "tente de novo": a escrita pode ter acontecido (baixa, pagamento).
    return 'O servidor nao devolveu o resultado esperado. Recarregue a pagina e confira antes de repetir.';
  }
  if (['22023', '55000', '42501', 'P0002'].includes(codigo) && bruta.trim() !== '') return bruta;
  if (bruta.trim() !== '') return bruta;
  return 'Nao foi possivel concluir agora. Tente de novo.';
}

/**
 * O erro é a VIOLAÇÃO DO FITID (`uq_titulo_baixas_fitid`, 0067)? — a linha do
 * extrato já virou baixa nesta conta (T22, ruling R4). A tela usa isto para
 * marcar a linha como "já conciliada" em vez de oferecê-la de novo; a frase
 * que a pessoa lê continua sendo a de `traduzirErroDeTitulo`.
 */
export function ehFitidJaConciliado(erro: unknown): boolean {
  if (texto(erro, 'code') !== '23505') return false;
  return `${texto(erro, 'message')} ${texto(erro, 'details')}`.includes('uq_titulo_baixas_fitid');
}
