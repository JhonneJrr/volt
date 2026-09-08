/**
 * As funcoes puras da fase Vendas (setor 5 do mapa, microprocessos `5.1`
 * pedido de venda, `5.3` desconto sob alcada e `5.4` parcelamento).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato. Molde:
 * `lib/comercial.ts`.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19` e `lib/comercial.ts:65-74`.
 * Float diverge do `numeric` exato do Postgres com dado comum (0,07 + 0,07 + 0,07).
 */

/**
 * ATENCAO: ESTA ORDEM E CONTRATO. Ela espelha, valor a valor, o enum
 * `public.status_pedido` da migration 0054.
 */
export const STATUS_PEDIDO = ['rascunho', 'aprovado', 'cancelado'] as const;

export type StatusPedido = (typeof STATUS_PEDIDO)[number];

/**
 * `Record<StatusPedido, string>` e a prova de EXAUSTIVIDADE: acrescentar um
 * valor ao enum sem dar rotulo a ele vira erro de compilacao aqui, e nao um
 * `undefined` na tela -- mesmo molde de `comercial.ts:31-37`.
 */
const ROTULOS: Record<StatusPedido, string> = {
  rascunho: 'Rascunho',
  aprovado: 'Aprovado',
  cancelado: 'Cancelado',
};

/** Rotulo em portugues para a tela. Uma fonte so. */
export function rotuloDoStatus(status: StatusPedido): string {
  return ROTULOS[status];
}

/** So o rascunho aceita edicao -- aprovado e cancelado sao imutaveis (gatilho do banco). */
export function pedidoEditavel(status: StatusPedido): boolean {
  return status === 'rascunho';
}

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

/**
 * A soma dos itens, em centavos. Cada item vira centavos ANTES de somar
 * (quantidade x valor_unitario, ambos em reais), para o resto de ponto
 * flutuante de um item nunca contaminar a soma dos outros.
 */
export function subtotalCent(
  itens: readonly { quantidade: number; valor_unitario: number }[],
): number {
  let total = 0;
  for (const item of itens) total += cent(item.quantidade * item.valor_unitario);
  return total;
}

/**
 * O total apos o desconto percentual, em centavos. O desconto e arredondado
 * UMA VEZ (sobre o subtotal inteiro) -- nunca item a item, o que arredondaria
 * mais de uma vez e divergiria do que o banco recalcula na aprovacao.
 */
export function totalCent(subtotalCent: number, descontoPct: number): number {
  const desconto = Number.isFinite(descontoPct)
    ? Math.round((subtotalCent * descontoPct) / 100)
    : 0;
  return subtotalCent - desconto;
}

/** `AAAA-MM-DD` + N dias, em UTC -- sem depender do fuso do navegador. */
function somarDias(dataBase: string, dias: number): string {
  const data = new Date(`${dataBase}T00:00:00.000Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

/**
 * O rateio de `totalCent` entre as parcelas de `dias` (dias corridos a partir
 * de `dataBase`). Invariante: a SOMA das parcelas e EXATAMENTE `totalCent`, e
 * o resto da divisao inteira vai na PRIMEIRA parcela -- quem paga a entrada
 * absorve o centavo, e e a que o usuario confere primeiro.
 *
 * `dataBase` e SEMPRE explicito -- nunca `new Date()` por dentro. No banco e
 * o `current_date` da aprovacao; na previa da tela e o hoje do navegador,
 * rotulado "se aprovar hoje".
 *
 * `dias` entra ORDENADO de forma crescente antes do rateio -- a parcela 1 e
 * sempre o vencimento mais proximo, mesmo padrao da guarda 8a de
 * `aprovar_pedido` (que tambem ordena).
 */
export function ratearParcelas(
  totalCent: number,
  dias: readonly number[],
  dataBase: string,
): { numero: number; dias: number; vencimento: string; valorCent: number }[] {
  const ordenados = [...dias].sort((a, b) => a - b);
  const n = ordenados.length;
  if (n === 0) return [];

  const base = Math.floor(totalCent / n);
  const resto = totalCent - base * n;

  return ordenados.map((dia, indice) => ({
    numero: indice + 1,
    dias: dia,
    vencimento: somarDias(dataBase, dia),
    valorCent: indice === 0 ? base + resto : base,
  }));
}

/**
 * `'30/60'` -> `[30, 60]`; texto vazio -> `[0]` (uma parcela, a vista). `null`
 * quando o texto nao descreve uma condicao valida: numero nao-inteiro,
 * negativo, maior que 3650 (dez anos -- o mesmo teto do `check` da 0054), dia
 * repetido, ou mais de 12 parcelas. Espelha os quatro `check` de
 * `pedidos.condicao_dias` (cardinalidade 1-12, `0 <= all`, `3650 >= all`, sem
 * repeticao) para a tela recusar ANTES de submeter -- o banco recusa de novo
 * na aprovacao (guarda 8a, `22023`), mas o formulario nao deve oferecer o que
 * o servidor vai rejeitar.
 */
export function interpretarCondicao(texto: string): number[] | null {
  const limpo = texto.trim();
  if (limpo === '') return [0];

  const partes = limpo.split('/').map((p) => p.trim());
  if (partes.length === 0 || partes.length > 12) return null;

  const dias: number[] = [];
  for (const parte of partes) {
    if (!/^\d+$/.test(parte)) return null;
    const dia = Number(parte);
    if (!Number.isInteger(dia) || dia < 0 || dia > 3650) return null;
    dias.push(dia);
  }

  if (new Set(dias).size !== dias.length) return null;

  return dias;
}

/* =========================================================================
 * As OITO puras da fase Vendas 2 (`5.2` conferencia da politica, `5.5`
 * cadastro definitivo, `5.6` apuracao de comissao, `5.7` handoff). Mesma
 * doutrina do topo do arquivo: nada de React, nada de Supabase.
 * ========================================================================= */

/**
 * Uma linha do retorno tabular da RPC `comissoes_do_espaco` (`5.6`). Os
 * valores de dinheiro e percentual vem do banco em REAIS (nao em centavos --
 * a RPC devolve `numeric`), e `liberado` NUNCA e nulo (o `coalesce` do banco
 * garante `0` com base zero ou nenhuma parcela recebida).
 */
export interface LinhaDeComissao {
  pedido_id: string;
  numero: number;
  cliente: string;
  beneficiario_id: string | null;
  base: number;
  percentual: number;
  valor: number;
  liberado: number;
  acima_da_politica: boolean;
  cancelada_em: string | null;
}

/**
 * `true` quando o desconto do pedido PASSA do teto configurado. `10 > 10` e
 * `false` -- "ate o teto" inclui o proprio teto (D2, §5.3). `tetoPct` nulo
 * significa "ninguem configurou" e NUNCA e "acima": sem teto nao ha o que
 * comparar.
 */
export function acimaDaPolitica(descontoPct: number, tetoPct: number | null): boolean {
  if (tetoPct === null) return false;
  return descontoPct > tetoPct;
}

/**
 * Soma `valor` (devido) e `liberado` das linhas de comissao, em CENTAVOS
 * inteiros -- descartando as que tem `cancelada_em` preenchido. A regra do
 * rateio em si NAO mora aqui (vive no banco, §6.6); esta funcao so agrega o
 * que a RPC ja devolveu pronto.
 */
export function somarComissoes(
  linhas: readonly LinhaDeComissao[],
): { devidoCent: number; liberadoCent: number } {
  let devidoCent = 0;
  let liberadoCent = 0;
  for (const linha of linhas) {
    if (linha.cancelada_em !== null) continue;
    devidoCent += Math.round(linha.valor * 100);
    liberadoCent += Math.round(linha.liberado * 100);
  }
  return { devidoCent, liberadoCent };
}

/**
 * O nome do beneficiario, ou `'beneficiário removido'` quando o id e nulo
 * (sem beneficiario apurado) ou nao casa com nenhum membro atual (a conta foi
 * apagada -- `fk_comissao_beneficiario` poe `null`... mas o texto fixo cobre
 * os dois casos com a mesma frase, molde `nomeDoMembro` de `PedidosDoEspaco.tsx:138-141`).
 */
export function rotuloDoBeneficiario(
  id: string | null,
  membros: readonly { usuario_id: string; nome: string }[],
): string {
  if (id === null) return 'beneficiário removido';
  return membros.find((m) => m.usuario_id === id)?.nome ?? 'beneficiário removido';
}

/**
 * Converte o texto de um campo de percentual em numero, ou `null`. `null` E
 * O ESTADO "NAO CONFIGURADO" -- diferente de `0`, que significa "nenhum
 * desconto e permitido" (§4.2). Por isso `''`/`'  '` viram `null`, mas `'0'`
 * vira `0`: `Number('')` sozinho seria `0` e apagaria essa distincao.
 * A virgula do teclado brasileiro vira ponto ANTES da conversao -- sem isso
 * `Number('12,5')` e `NaN`.
 */
export function percentualDoCampo(texto: string): number | null {
  const limpo = texto.trim().replace(',', '.');
  if (limpo === '') return null;
  const numero = Number(limpo);
  return Number.isNaN(numero) ? null : numero;
}

/**
 * Os tres estados do documento do cliente (§9.5), pela marca
 * `clientes.tem_documento` cruzada com a linha efetivamente lida de
 * `cliente_documentos` (que a RLS pode ter recortado). A quarta combinacao
 * (`temDocumento = false` com `linha` presente) e IMPOSSIVEL pelo gatilho do
 * banco -- se aparecer e defeito, e o lado conservador vence: `'sem-acesso'`,
 * nunca afirmar ausencia do que talvez exista.
 */
export function estadoDoDocumento(
  temDocumento: boolean,
  linha: unknown | null,
): 'sem-cadastro' | 'visivel' | 'sem-acesso' {
  if (!temDocumento) return linha === null ? 'sem-cadastro' : 'sem-acesso';
  return linha === null ? 'sem-acesso' : 'visivel';
}

export type ModoDoCampoDeDocumento = 'sem-registro' | 'edicao' | 'leitura' | 'cega' | 'oculto';

/**
 * O modo do campo de documento do cliente (§8.7), metade decidida por
 * `estadoDoDocumento` (a metade de cima) e metade por quem esta olhando
 * (`podeEditarCliente`). Fica ao lado de `estadoDoDocumento` de proposito:
 * separar as duas poria a regua do mesmo campo em dois arquivos.
 *
 * As sete linhas da tabela, literal -- so a linha `cega` e comportamento
 * novo, as outras seis descrevem o que a tela ja faz. A pura NAO decide o
 * botao "Remover documento" (isso e `ehDono && docEstado === 'visivel'`,
 * dois poderes diferentes).
 */
export function modoDoCampoDeDocumento(
  docEstado: 'sem-cadastro' | 'visivel' | 'sem-acesso' | null,
  podeEditarCliente: boolean,
): ModoDoCampoDeDocumento {
  if (docEstado === null) return 'sem-registro';
  if (docEstado === 'sem-acesso') return podeEditarCliente ? 'cega' : 'oculto';
  return podeEditarCliente ? 'edicao' : 'leitura';
}

/**
 * O cadastro do cliente esta completo (§9.4.1) quando tem documento E
 * municipio preenchido -- os dois campos que `10.4` (fatura) e `11.4`
 * (NFS-e) vao exigir. Funcao pura para a lista e o dialogo nao duplicarem a
 * regra.
 */
export function cadastroEstaCompleto(cliente: {
  tem_documento?: boolean;
  municipio?: string | null;
}): boolean {
  return cliente.tem_documento === true && Boolean(cliente.municipio);
}

/** Tira mascara do CEP (so os digitos). Vazio (apos trim) vira `null`. */
export function normalizarCep(texto: string): string | null {
  const digitos = texto.replace(/\D/g, '');
  return digitos === '' ? null : digitos;
}

/**
 * `true` quando o vinculo pode disparar o handoff (`abrir_projeto_do_pedido`,
 * `5.7`) sobre o pedido dado. DUAS pernas de alcada -- dono OU
 * `aprovar_desconto` -- e a MESMA perna de setor de `podeAgirSobrePedido`
 * (`PedidosDoEspaco.tsx:152-160`).
 *
 * NAO E `podeAgirSobrePedido`, e a diferenca e proposital: aquele tem uma
 * TERCEIRA perna (desconto zero + autoria propria) que serve para
 * aprovar/cancelar, mas a RPC do handoff NAO a tem (§7.4) -- copia-la aqui
 * faria o botao aparecer para o vendedor comum no proprio pedido com 0% de
 * desconto, e o clique voltaria `42501`. So exige STATUS aprovado: rascunho e
 * cancelado ficam de fora.
 */
export function podeAbrirProjeto(
  vinculo: { papel: string; permissoes?: readonly string[] | null; escopo: string; setorId: string | null } | null,
  pedido: { status: string; setor_id: string | null },
): boolean {
  if (vinculo === null) return false;
  if (pedido.status !== 'aprovado') return false;
  const temAlcada =
    vinculo.papel === 'dono' || vinculo.permissoes?.includes('aprovar_desconto') === true;
  if (!temAlcada) return false;
  return vinculo.escopo === 'tudo' || pedido.setor_id === vinculo.setorId;
}
